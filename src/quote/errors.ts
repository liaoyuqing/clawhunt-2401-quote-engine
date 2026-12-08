export type QuoteErrorCode = 'invalid_rule_set' | 'invalid_input' | 'unknown_product' | 'unsupported_payment_cycle';

/** 报价计算的可预期失败：不合法的规则表或输入，一律抛出本类型，不返回半成品结果。 */
export class QuoteInputError extends Error {
  readonly code: QuoteErrorCode;
  readonly path: string;

  constructor(code: QuoteErrorCode, path: string, message: string) {
    super(path + ': ' + message);
    this.name = 'QuoteInputError';
    this.code = code;
    this.path = path;
  }
}
