import type { APIRoute } from 'astro';
import { envOf } from '../../../lib/db';
import { readWebhookHeaders, verifyWebhook } from '../../../lib/paypal';

export const prerender = false;

// PayPal Webhook 终点。
// 严格顺序：读原始 body -> 验签 -> 只处理 PAYMENT.CAPTURE.COMPLETED
// -> 幂等插入 event_id -> 单批原子事务：订单置 paid + 扣库存 + 券计数 +1。
export const POST: APIRoute = async (ctx) => {
  const env = envOf(ctx);
  const db = env.DB;

  // 必须用原始文本做签名校验，不能先 JSON.parse 再 stringify
  const rawBody = await ctx.request.text();
  const headers = readWebhookHeaders(ctx.request.headers);
  if (!headers) {
    return new Response('MISSING SIGNATURE HEADERS', { status: 400 });
  }

  const valid = await verifyWebhook(env, headers, rawBody);
  if (!valid) {
    return new Response('INVALID SIGNATURE', { status: 400 });
  }

  let event: any;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response('BAD JSON', { status: 400 });
  }

  const eventId = event?.id as string | undefined;
  if (!eventId) return new Response('MISSING EVENT ID', { status: 400 });

  // 只关心捕获完成事件，其余事件直接确认收货（200）避免 PayPal 重试
  if (event?.event_type !== 'PAYMENT.CAPTURE.COMPLETED') {
    return new Response('IGNORED', { status: 200 });
  }

  const resource = event?.resource ?? {};
  const paypalOrderId =
    resource?.supplementary_data?.related_ids?.order_id ??
    resource?.custom_id ??
    null;
  const captureId = resource?.id ?? null;

  // 幂等：先插入事件账本。主键冲突说明已处理过，直接返回 200，绝不重复扣库存。
  try {
    await db
      .prepare('INSERT INTO webhook_events (event_id, type, resource_id) VALUES (?, ?, ?)')
      .bind(eventId, event.event_type, captureId)
      .run();
  } catch {
    return new Response('DUPLICATE', { status: 200 });
  }

  // 定位订单：优先用 PayPal order id，退化用 capture id
  let order: any = null;
  if (paypalOrderId) {
    order = await db.prepare('SELECT * FROM orders WHERE paypal_order_id = ?').bind(paypalOrderId).first<any>();
  }
  if (!order && captureId) {
    order = await db.prepare('SELECT * FROM orders WHERE paypal_capture_id = ? OR paypal_transaction_id = ?')
      .bind(captureId, captureId).first<any>();
  }
  if (!order) {
    return new Response('ORDER NOT FOUND', { status: 200 });
  }

  // 已付款则不再处理（防御性幂等，即便账本被清理）
  if (order.status === 'paid') {
    return new Response('ALREADY PAID', { status: 200 });
  }

  const items = await db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .bind(order.id)
    .all<any>();

  const batch: D1PreparedStatement[] = [];

  // 1) 订单置 paid
  batch.push(
    db.prepare(
      `UPDATE orders SET status = 'paid', paid_at = strftime('%s','now'),
         paypal_capture_id = COALESCE(paypal_capture_id, ?),
         paypal_transaction_id = COALESCE(paypal_transaction_id, ?)
       WHERE id = ? AND status = 'pending'`
    ).bind(captureId, captureId, order.id)
  );

  // 2) 扣减库存（带 stock >= quantity 守卫，防止并发超卖）
  for (const item of items.results ?? []) {
    batch.push(
      db.prepare(
        'UPDATE products SET stock = stock - ?, updated_at = strftime(\'%s\',\'now\') WHERE id = ? AND stock >= ?'
      ).bind(item.quantity, item.product_id, item.quantity)
    );
  }

  // 3) 优惠券已使用次数 +1
  if (order.coupon_id) {
    batch.push(
      db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ?').bind(order.coupon_id)
    );
  }

  // 单批原子提交：任一失败则整批回滚
  await db.batch(batch);

  return new Response('OK', { status: 200 });
};
