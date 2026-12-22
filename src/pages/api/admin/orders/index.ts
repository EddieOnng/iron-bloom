import type { APIRoute } from 'astro';
import { envOf } from '../../../../lib/db';
import type { Order } from '../../../../lib/types';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const status = ctx.url.searchParams.get('status');
  const sql = status && ['pending', 'paid', 'failed'].includes(status)
    ? 'SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC'
    : 'SELECT * FROM orders ORDER BY created_at DESC';
  const stmt = status && ['pending', 'paid', 'failed'].includes(status)
    ? db.prepare(sql).bind(status)
    : db.prepare(sql);
  const { results } = await stmt.all<Order>();
  return new Response(JSON.stringify({ ok: true, orders: results ?? [] }), {
    status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
};
