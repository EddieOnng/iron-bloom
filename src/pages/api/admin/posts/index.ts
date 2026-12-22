import type { APIRoute } from 'astro';
import { envOf, newId, nowSeconds } from '../../../../lib/db';
import type { Post } from '../../../../lib/types';

export const prerender = false;

export const GET: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  const { results } = await db.prepare('SELECT * FROM posts ORDER BY COALESCE(published_at, created_at) DESC').all<Post>();
  return json({ ok: true, posts: results ?? [] });
};

export const POST: APIRoute = async (ctx) => {
  const db = envOf(ctx).DB;
  try {
    const b: any = await ctx.request.json().catch(() => ({}));
    const title = String(b.title || '').trim();
    const slug = String(b.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!title || !slug) return json({ ok: false, error: 'TITLE AND SLUG REQUIRED' }, 400);

    const status = b.status === 'published' ? 'published' : 'draft';
    const publishedAt = b.published_at
      ? Math.floor(new Date(b.published_at).getTime() / 1000)
      : status === 'published' ? nowSeconds() : null;

    await db.prepare(
      `INSERT INTO posts (id, slug, title, excerpt, content, cover_image, status, published_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      newId('pst'), slug, title, b.excerpt || '', b.content || '', b.cover_image || null,
      status, publishedAt, nowSeconds(), nowSeconds()
    ).run();
    return json({ ok: true });
  } catch {
    return json({ ok: false, error: 'CREATE FAILED' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
