/** 金额展示：分 → 元，保留两位小数并加千分位。计算与存储一律用分。 */
export function formatCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const yuan = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fen = (abs % 100).toString().padStart(2, '0');
  return (negative ? '-' : '') + yuan + '.' + fen;
}

export function formatBps(bps: number): string {
  return (bps / 100).toFixed(2) + '%';
}
