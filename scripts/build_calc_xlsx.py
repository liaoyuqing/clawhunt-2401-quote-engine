"""把 docs/checks/calc-table.json 渲染成 Excel 核算表 docs/checks/calc-table.xlsx。

只做排版，不做任何算术：所有数值都来自 JSON（JSON 由独立参考实现算出，
再由 TypeScript 引擎的测试逐字段比对）。因此表里出现的每个数字都能追溯到一
个被测试覆盖的断言。
"""
from __future__ import annotations

import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parent.parent
JSON_PATH = ROOT / 'docs' / 'checks' / 'calc-table.json'
XLSX_PATH = ROOT / 'docs' / 'checks' / 'calc-table.xlsx'

PAYMENT_LABEL = {'monthly': '月付', 'quarterly': '季付', 'semiannual': '半年付', 'annual': '年付'}

HEADERS = [
    ('用例', 8), ('场景', 46), ('工位数', 8), ('租期月', 8), ('付款', 8),
    ('手工 bps', 9), ('额外免租', 9), ('标准月租', 13), ('租期 bps', 9),
    ('付款 bps', 9), ('数量 bps', 9), ('规则月租', 13), ('成交月租', 13),
    ('免租天数', 9), ('租期天数', 9), ('日租', 11), ('合同总额', 15),
    ('首年金额', 15), ('押金', 13), ('让利率 bps', 10), ('低于底价', 9)
]


def main() -> None:
    data = json.loads(JSON_PATH.read_text(encoding='utf-8'))
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = '核算表'

    sheet.append([header for header, _ in HEADERS])
    for index, (_, width) in enumerate(HEADERS, start=1):
        sheet.column_dimensions[get_column_letter(index)].width = width
    header_fill = PatternFill('solid', fgColor='E8F0FE')
    for cell in sheet[1]:
        cell.font = Font(bold=True)
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal='center', vertical='center')

    for case in data['cases']:
        item = case['input']
        expected = case['expect']
        sheet.append([
            case['id'],
            case['title'],
            sum(line['quantity'] for line in item['lines']),
            item['termMonths'],
            PAYMENT_LABEL[item['paymentCycle']],
            item['manualDiscountBps'],
            item['extraFreeDays'],
            expected['standardMonthlyCents'],
            expected['discount']['termBps'],
            expected['discount']['paymentBps'],
            expected['discount']['quantityBps'],
            expected['ruleMonthlyCents'],
            expected['dealMonthlyCents'],
            expected['freeDays']['effectiveFreeDays'],
            expected['freeDays']['leaseDays'],
            expected['dailyRentCents'],
            expected['contractTotalCents'],
            expected['firstYearAmountCents'],
            expected['depositCents'],
            expected['concessionBps'],
            '是' if expected['belowFloor'] else '否',
        ])

    for row in sheet.iter_rows(min_row=2, min_col=8, max_col=19):
        for cell in row:
            cell.number_format = '#,##0'

    sheet.freeze_panes = 'C2'
    XLSX_PATH.parent.mkdir(parents=True, exist_ok=True)
    workbook.save(XLSX_PATH)
    print('写出 ' + str(XLSX_PATH.relative_to(ROOT)) + '，用例数 ' + str(len(data['cases'])))


if __name__ == '__main__':
    main()
