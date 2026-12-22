import type { APIRoute } from 'astro';
import { envOf } from '../../../lib/db';
import { captureOrder } from '../../../lib/paypal';

export const prerender = false;

// 捕获 PayPal 授权。真正的 paid / 扣库存 / 券计数由验签后的 webhook 完成，
// 这里只做捕获与金额核对，绝不信任前端也能把订单标记为 paid。
export const POST: APIRoute = async (ctx) => {
  const env = envOf(ctx);
  const db = env.DB;
  try {
    const body: any = await ctx.request.json().catch(() => ({}));
    const paypalOrderId = typeof body?.orderId === 'string' ? body.orderId : '';
    if (!paypalOrderId) return json({ ok: false, error: 'MISSING ORDER ID' }, 400);

    const order = await db
      .prepare('SELECT * FROM orders WHERE paypal_order_id = ?')
      .bind(paypalOrderId)
      .first<any>();
    if (!order) return json({ ok: false, error: 'ORDER NOT FOUND' }, 404);

    const capture = await captureOrder(env, paypalOrderId);
    const purchase = capture?.purchase_units?.[0]?.payments?.captures?.[0];
    const status = purchase?.status;
    if (status !== 'COMPLETED') {
      return json({ ok: false, error: 'CAPTURE ' + (status || 'FAILED') }, 402);
    }

    // 金额核对：PayPal 捕获金额必须等于服务端落库金额（美分）
    const paidAmount = Math.round(Number(purchase?.amount?.value || 0) * 100);
    if (paidAmount !== order.total) {
      return json({ ok: false, error: 'AMOUNT MISMATCH' }, 409);
    }

    // 回写 PayPal 交易号与 payer 信息（不在这里改 status，等 webhook）
    const payerEmail = capture?.payer?.email_address ?? '';
    await db
      .prepare(
        `UPDATE orders SET paypal_capture_id = ?, paypal_transaction_id = ?, email = COALESCE(NULLIF(email,''), ?)
         WHERE id = ?`
      )
      .bind(purchase?.id ?? null, purchase?.id ?? null, payerEmail, order.id)
      .run();

    return json({ ok: true, localOrderId: order.id });
  } catch (err) {
    return json({ ok: false, error: 'CAPTURE_FAILED' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
