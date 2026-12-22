// D1 访问薄封装 + 从请求上下文读取 Env。

import type { APIContext } from 'astro';
import type { Coupon, Post, Product } from './types';

export function envOf(ctx: APIContext): Env {
  return ctx.locals.runtime.env;
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function parseImages(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function parseVariants(raw: string | null | undefined): { name: string; options: string[] }[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export async function getActiveProduct(db: D1Database, id: string): Promise<Product | null> {
  return (
    (await db
      .prepare('SELECT * FROM products WHERE id = ? AND status = ?')
      .bind(id, 'active')
      .first<Product>()) ?? null
  );
}

export async function getProductBySlug(db: D1Database, slug: string): Promise<Product | null> {
  return (
    (await db
      .prepare('SELECT * FROM products WHERE slug = ? AND status = ?')
      .bind(slug, 'active')
      .first<Product>()) ?? null
  );
}

// 前台文章的唯一发布规则：已发布 且 发布时间不晚于当前（定时发布无需重新构建）
export const PUBLISHED_WHERE = "status = 'published' AND published_at IS NOT NULL AND published_at <= ?";

export async function getPublishedPosts(db: D1Database, limit = 12): Promise<Post[]> {
  const { results } = await db
    .prepare(`SELECT * FROM posts WHERE ${PUBLISHED_WHERE} ORDER BY published_at DESC LIMIT ?`)
    .bind(nowSeconds(), limit)
    .all<Post>();
  return results ?? [];
}

export async function getPublishedPostBySlug(db: D1Database, slug: string): Promise<Post | null> {
  return (
    (await db
      .prepare(`SELECT * FROM posts WHERE slug = ? AND ${PUBLISHED_WHERE}`)
      .bind(slug, nowSeconds())
      .first<Post>()) ?? null
  );
}

export async function lookupCoupon(db: D1Database, code: string): Promise<Coupon | null> {
  return (
    (await db
      .prepare('SELECT * FROM coupons WHERE code = ?')
      .bind(code.trim().toUpperCase())
      .first<Coupon>()) ?? null
  );
}

export function newId(prefix: string): string {
  const rand = crypto.getRandomValues(new Uint8Array(8));
  const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}
