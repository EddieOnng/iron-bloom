import type { APIRoute } from 'astro';
import { envOf, newId, getActiveProduct } from '../../../lib/db';
import { buildQuote, validateCoupon } from '../../../lib/pricing';
import { lookupCoupon } from '../../../lib/db';
import { createOrder } from '../../../lib/paypal';
import type { Product } from '../../../lib/types';

export const prerender = false;

// 安全红线：只接收商品标识与数量，价格在服务端从 D1 重新计算。
export const POST: APIRoute = async (ctx) => {
  const env = envOf(ctx);
  const db = env.DB;
  try {
    const body: any = await ctx.request.json().catch(() => ({}));
    const quote = await buildQuote(db, {
      lines: body?.lines ?? [],
      couponCode: body?.couponCode ?? null,
    });

    if (!quote.lines.length) {
      return json({ ok: false, error: 'CART EMPTY' }, 400);
    }

    // 逐行二次校验库存：报价阶段未扣减，这里必须对真实库存负责
    for (const line of quote.lines) {
      const product = await getActiveProduct(db, line.productId);
      if (!product || product.stock < line.quantity) {
        return json({ ok: false, error: 'OUT OF STOCK', sku: product?.sku ?? line.productId }, 409);
      }
    }

    // 再次确认优惠券仍然有效（服务端权威）
    let couponId: string | null = null;
    let discount = quote.discount;
    if (quote.couponCode && !quote.couponError) {
      const coupon = await lookupCoupon(db, quote.couponCode);
      const check = validateCoupon(coupon, quote.subtotal);
      if (check.error) return json({ ok: false, error: 'INVALID COUPON' }, 409);
      couponId = coupon?.id ?? null;
      discount = check.discount;
    }

    const shipping = quote.shipping;
    const total = Math.max(0, quote.subtotal - discount + shipping);

    const email = typeof body?.email === 'string' ? body.email.trim().slice(0, 200) : '';
    const localOrderId = newId('ord');
    const paypalOrderId = await createOrder(env, total, localOrderId);

    // 落库 pending 订单 + 明细快照（价格来自 D1，不取前端）
    const batch: D1PreparedStatement[] = [
      db.prepare(
        `INSERT INTO orders
          (id, paypal_order_id, email, status, currency, subtotal, discount, shipping, total, coupon_code, coupon_id, created_at)
         VALUES (?, ?, ?, 'pending', 'USD', ?, ?, ?, ?, ?, ?, strftime('%s','now'))`
      ).bind(localOrderId, paypalOrderId, email, quote.subtotal, discount, shipping, total, quote.couponCode, couponId),
    ];

    for (const line of quote.lines) {
      const p = await getActiveProduct(db, line.productId) as Product;
      batch.push(
        db.prepare(
          `INSERT INTO order_items
            (id, order_id, product_id, name, sku, variant, quantity, unit_price, image)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(newId('itm'), localOrderId, p.id, p.name, p.sku, line.variant, line.quantity, p.price, line.image)
      );
    }
    await db.batch(batch);

    return json({ ok: true, orderId: paypalOrderId, localOrderId });
  } catch (err) {
    return json({ ok: false, error: 'ORDER_CREATE_FAILED' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
