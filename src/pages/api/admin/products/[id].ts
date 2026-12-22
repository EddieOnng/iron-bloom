import type { APIRoute } from 'astro';
import { envOf, nowSeconds } from '../../../../lib/db';

export const prerender = false;

export const PUT: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const id = ctx.params.id;
  try {
    const b: any = await ctx.request.json().catch(() => ({}));
    const existing = await db.prepare('SELECT id FROM products WHERE id = ?').bind(id).first<any>();
    if (!existing) return json({ ok: false, error: 'NOT FOUND' }, 404);

    const price = Math.max(0, Math.round(Number(b.price) || 0));
    const compare = b.compare_at_price === null || b.compare_at_price === '' ? null : Math.round(Number(b.compare_at_price));
    const images = Array.isArray(b.images) ? JSON.stringify(b.images.filter((x: unknown) => typeof x === 'string')) : '[]';
    const variants = Array.isArray(b.variants) ? JSON.stringify(b.variants) : '[]';
    const category = ['bags', 'liquid-metal', 'accessories'].includes(b.category) ? b.category : 'accessories';
    const status = ['active', 'draft', 'archived'].includes(b.status) ? b.status : 'draft';

    await db.prepare(
      `UPDATE products SET
        slug = ?, name = ?, category = ?, tagline = ?, description = ?, price = ?, compare_at_price = ?,
        sku = ?, stock = ?, status = ?, images = ?, variants = ?, featured = ?, weight_g = ?,
        dimensions = ?, material_care = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'),
      String(b.name || '').trim(), category, b.tagline || null, b.description || '', price, compare,
      String(b.sku || '').trim(), Math.max(0, Math.round(Number(b.stock) || 0)), status,
      images, variants, b.featured ? 1 : 0,
      b.weight_g === '' || b.weight_g == null ? null : Math.round(Number(b.weight_g)),
      b.dimensions || null, b.material_care || null, nowSeconds(), id
    ).run();

    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'UPDATE FAILED' }, 500);
  }
};

export const DELETE: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const id = ctx.params.id;
  await db.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
  return json({ ok: true });
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
