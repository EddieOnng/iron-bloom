import type { APIRoute } from 'astro';
import { envOf } from '../../../../lib/db';

export const prerender = false;

export const PUT: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const id = ctx.params.id;
  try {
    const b: any = await ctx.request.json().catch(() => ({}));
    const type = b.type === 'fixed' ? 'fixed' : 'percent';
    await db.prepare(
      `UPDATE coupons SET code = ?, type = ?, value = ?, min_order = ?, max_uses = ?, expires_at = ?, enabled = ?
       WHERE id = ?`
    ).bind(
      String(b.code || '').trim().toUpperCase(), type,
      Math.max(0, Math.round(Number(b.value) || 0)),
      Math.max(0, Math.round(Number(b.min_order) || 0)),
      b.max_uses === '' || b.max_uses == null ? null : Math.max(0, Math.round(Number(b.max_uses))),
      b.expires_at ? Math.floor(new Date(b.expires_at).getTime() / 1000) : null,
      b.enabled ? 1 : 0, id
    ).run();
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'UPDATE FAILED' }, 500);
  }
};

export const DELETE: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  await db.prepare('DELETE FROM coupons WHERE id = ?').bind(ctx.params.id).run();
  return json({ ok: true });
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
