// 服务端报价引擎 —— 唯一权威的价格计算入口。
// 前端只传 { productId, variant, quantity, couponCode }，价格/库存/折扣一律在这里从 D1 重算。

import { calcShipping, nowSeconds } from './money';
import { getActiveProduct, lookupCoupon } from './db';
import type { CartLineInput, Coupon, Product, QuoteResult } from './types';

export const COUPON_ERRORS = {
  INVALID: 'INVALID CODE',
  DISABLED: 'CODE NOT ACTIVE',
  EXPIRED: 'CODE EXPIRED',
  USED_UP: 'CODE FULLY REDEEMED',
  MIN_ORDER: 'ORDER BELOW MINIMUM',
} as const;

export interface ValidatedCoupon {
  coupon: Coupon | null;
  discount: number;
  error: string | null;
}

// 校验优惠券：过期 / 禁用 / 用尽 / 门槛，全部在服务端完成
export function validateCoupon(coupon: Coupon | null, subtotal: number): ValidatedCoupon {
  if (!coupon) return { coupon: null, discount: 0, error: null };
  const now = nowSeconds();

  if (!coupon.enabled) return { coupon, discount: 0, error: COUPON_ERRORS.DISABLED };
  if (coupon.expires_at !== null && coupon.expires_at < now) {
    return { coupon, discount: 0, error: COUPON_ERRORS.EXPIRED };
  }
  if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
    return { coupon, discount: 0, error: COUPON_ERRORS.USED_UP };
  }
  if (subtotal < coupon.min_order) {
    return { coupon, discount: 0, error: COUPON_ERRORS.MIN_ORDER };
  }

  const discount =
    coupon.type === 'percent'
      ? Math.floor((subtotal * coupon.value) / 100)
      : Math.min(coupon.value, subtotal);

  return { coupon, discount: Math.max(0, discount), error: null };
}

// 规范化购物车输入：数量限制 1..10，防止负数/超大数攻击
export function sanitizeLines(input: unknown): CartLineInput[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 20).flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const obj = raw as Record<string, unknown>;
    if (typeof obj.productId !== 'string' || !obj.productId) return [];
    const quantity = Math.min(10, Math.max(1, Math.floor(Number(obj.quantity) || 1)));
    const variant = typeof obj.variant === 'string' && obj.variant ? obj.variant : null;
    return [{ productId: obj.productId, variant, quantity }];
  });
}

export interface QuoteInput {
  lines: CartLineInput[];
  couponCode?: string | null;
}

// 生成报价：查库取真实单价与库存，逐行计算，再套用优惠券与运费
export async function buildQuote(db: D1Database, input: QuoteInput): Promise<QuoteResult> {
  const lines = sanitizeLines(input.lines);
  const products = new Map<string, Product>();

  await Promise.all(
    lines.map(async (line) => {
      if (products.has(line.productId)) return;
      const product = await getActiveProduct(db, line.productId);
      if (product) products.set(line.productId, product);
    })
  );

  const resolved = lines.flatMap((line) => {
    const product = products.get(line.productId);
    if (!product) return []; // 下架或不存在的商品直接忽略，不信任前端
    return [
      {
        productId: product.id,
        name: product.name,
        variant: line.variant,
        unitPrice: product.price,
        quantity: line.quantity,
        lineTotal: product.price * line.quantity,
        image: safeFirstImage(product.images),
      },
    ];
  });

  const subtotal = resolved.reduce((sum, l) => sum + l.lineTotal, 0);
  const code = input.couponCode?.trim().toUpperCase() || null;
  const coupon = code ? await lookupCoupon(db, code) : null;
  const { discount, error } = validateCoupon(coupon, subtotal);
  const shipping = calcShipping(subtotal - discount);

  return {
    lines: resolved,
    subtotal,
    discount,
    couponCode: code,
    couponError: error,
    shipping,
    total: Math.max(0, subtotal - discount + shipping),
  };
}

function safeFirstImage(imagesJson: string): string | null {
  try {
    const arr = JSON.parse(imagesJson);
    return Array.isArray(arr) && typeof arr[0] === 'string' ? arr[0] : null;
  } catch {
    return null;
  }
}
