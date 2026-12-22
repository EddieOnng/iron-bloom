import type { APIRoute } from 'astro';
import { envOf } from '../../../lib/db';

export const prerender = false;

// 只把公开可暴露的 client id 交给前端 SDK；secret 永不外泄。
export const GET: APIRoute = (ctx) => {
  const env = envOf(ctx);
  return new Response(
    JSON.stringify({ ok: true, clientId: env.PAYPAL_CLIENT_ID || null, env: env.PAYPAL_ENV || 'sandbox' }),
    { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
  );
};
