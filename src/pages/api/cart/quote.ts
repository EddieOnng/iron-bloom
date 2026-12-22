import type { APIRoute } from 'astro';
import { envOf } from '../../../lib/db';
import { buildQuote } from '../../../lib/pricing';

export const prerender = false;

export const POST: APIRoute = async (ctx) => {
  try {
    const body: any = await ctx.request.json().catch(() => ({}));
    const quote = await buildQuote(envOf(ctx).DB, {
      lines: body?.lines ?? [],
      couponCode: body?.couponCode ?? null,
    });
    return new Response(JSON.stringify(quote), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'QUOTE_FAILED' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
