import type { APIRoute } from 'astro';
import { envOf, nowSeconds } from '../../../../lib/db';

export const prerender = false;

export const PUT: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const id = ctx.params.id;
  try {
    const b: any = await ctx.request.json().catch(() => ({}));
    const status = b.status === 'published' ? 'published' : 'draft';
    const publishedAt = b.published_at
      ? Math.floor(new Date(b.published_at).getTime() / 1000)
      : status === 'published' ? nowSeconds() : null;

    await db.prepare(
      `UPDATE posts SET slug = ?, title = ?, excerpt = ?, content = ?, cover_image = ?, status = ?, published_at = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-'),
      String(b.title || '').trim(), b.excerpt || '', b.content || '', b.cover_image || null,
      status, publishedAt, nowSeconds(), id
    ).run();
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'UPDATE FAILED' }, 500);
  }
};

export const DELETE: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  await db.prepare('DELETE FROM posts WHERE id = ?').bind(ctx.params.id).run();
  return json({ ok: true });
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
