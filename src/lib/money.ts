// 金额与运费规则 —— 所有金额以美分整数参与运算，仅在展示层格式化。

export const FREE_SHIPPING_THRESHOLD = 7900; // $79.00
export const STANDARD_SHIPPING = 990; // $9.90

export function formatMoney(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function calcShipping(afterDiscount: number): number {
  return afterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}
