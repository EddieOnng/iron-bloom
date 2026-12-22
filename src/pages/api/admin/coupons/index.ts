import type { APIRoute } from 'astro';
import { envOf, newId, nowSeconds } from '../../../../lib/db';
import type { Coupon } from '../../../../lib/types';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const { results } = await db.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all<Coupon>();
  return json({ ok: true, coupons: results ?? [] });
};

export const POST: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  try {
    const b: any = await ctx.request.json().catch(() => ({}));
    const code = String(b.code || '').trim().toUpperCase();
    if (!code) return json({ ok: false, error: 'CODE REQUIRED' }, 400);

    const type = b.type === 'fixed' ? 'fixed' : 'percent';
    const value = Math.max(0, Math.round(Number(b.value) || 0));
    await db.prepare(
      `INSERT INTO coupons (id, code, type, value, min_order, max_uses, used_count, expires_at, enabled, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
    ).bind(
      newId('cpn'), code, type, value,
      Math.max(0, Math.round(Number(b.min_order) || 0)),
      b.max_uses === '' || b.max_uses == null ? null : Math.max(0, Math.round(Number(b.max_uses))),
      b.expires_at ? Math.floor(new Date(b.expires_at).getTime() / 1000) : null,
      b.enabled ? 1 : 0, nowSeconds()
    ).run();
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'CREATE FAILED' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
