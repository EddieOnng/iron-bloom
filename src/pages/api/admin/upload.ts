import type { APIRoute } from 'astro';
import { envOf, newId } from '../../../lib/db';

export const prerender = false;

const ALLOWED: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
};

// R2 图片上传：表单字段 file，可选 folder（products / journal）。
// 未配置 R2 时后台可直接填外链 URL，此接口只是增强。
export const POST: APIRoute = async (ctx) => {
  const env = envOf(ctx);
  try {
    const form = await ctx.request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) {
      return json({ ok: false, error: 'NO FILE' }, 400);
    }
    const ext = ALLOWED[file.type];
    if (!ext) return json({ ok: false, error: 'UNSUPPORTED TYPE' }, 400);
    if (file.size > 8 * 1024 * 1024) return json({ ok: false, error: 'FILE TOO LARGE' }, 400);

    const folder = String(form.get('folder') || 'products').replace(/[^a-z0-9-]/g, '') || 'products';
    const key = `${folder}/${newId('img')}.${ext}`;
    const bytes = await file.arrayBuffer();

    await env.IMAGES.put(key, bytes, {
      httpMetadata: { contentType: file.type },
      customMetadata: { uploadedAt: String(Math.floor(Date.now() / 1000)) },
    });

    // 若配置了 R2 公开域名则优先用之；否则返回相对 key，由部署方绑定自定义域后拼接。
    const publicBase = (env as any).R2_PUBLIC_BASE || '';
    const url = publicBase ? `${publicBase.replace(/\/$/, '')}/${key}` : `/images/${key}`;
    return json({ ok: true, url, key });
  } catch {
    return json({ ok: false, error: 'UPLOAD FAILED' }, 500);
  }
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}
