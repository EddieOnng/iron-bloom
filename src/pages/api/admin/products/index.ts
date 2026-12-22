import type { APIRoute } from 'astro';
import { envOf, newId, nowSeconds } from '../../../../lib/db';
import type { Product } from '../../../../lib/types';

export const prerender = false;
// 该路由由 Cloudflare Access 保护（/api/admin/*），业务代码不含任何鉴权逻辑。

export const GET: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const { results } = await db.prepare('SELECT * FROM products ORDER BY created_at DESC').all<Product>();
  return json({ ok: true, products: results ?? [] });
};

export const POST: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  try {
    const b: any = await ctx.request.json().catch(() => ({}));
    const name = String(b.name || '').trim();
    const slug = String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!name || !slug) return json({ ok: false, error: 'NAME AND SLUG REQUIRED' }, 400);

    const price = Math.max(0, Math.round(Number(b.price) || 0));
    const compare = b.compare_at_price === null || b.compare_at_price === '' ? null : Math.round(Number(b.compare_at_price));
    const images = Array.isArray(b.images) ? JSON.stringify(b.images.filter((x: unknown) => typeof x === 'string')) : '[]';
    const variants = Array.isArray(b.variants) ? JSON.stringify(b.variants) : '[]';
    const category = ['bags', 'liquid-metal', 'accessories'].includes(b.category) ? b.category : 'accessories';
    const status = ['active', 'draft', 'archived'].includes(b.status) ? b.status : 'draft';

    const id = newId('prd');
    await db.prepare(
      `INSERT INTO products
        (id, slug, name, category, tagline, description, price, compare_at_price, sku, stock, status, images, variants, featured, weight_g, dimensions, material_care, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id, slug, name, category, b.tagline || null, b.description || '', price, compare,
      String(b.sku || '').trim() || id, Math.max(0, Math.round(Number(b.stock) || 0)), status,
      images, variants, b.featured ? 1 : 0,
      b.weight_g === '' || b.weight_g == null ? null : Math.round(Number(b.weight_g)),
      b.dimensions || null, b.material_care || null, nowSeconds(), nowSeconds()
    ).run();

    return json({ ok: true, id });
  } catch (err) {
    return json({ ok: false, error: 'CREATE FAILED' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
