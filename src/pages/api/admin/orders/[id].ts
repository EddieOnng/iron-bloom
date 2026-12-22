import type { APIRoute } from 'astro';
import { envOf } from '../../../../lib/db';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const id = ctx.params.id;
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<any>();
  if (!order) {
    return new Response(JSON.stringify({ ok: false, error: 'NOT FOUND' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  }
  const { results } = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(id).all<any>();
  return new Response(JSON.stringify({ ok: true, order, items: results ?? [] }), {
    status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
