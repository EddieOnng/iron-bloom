import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // 全站 SSR：博客定时发布需要请求时实时查库，不能用静态预渲染
  output: 'server',
  adapter: cloudflare(),
  vite: {
    // Tailwind v4 官方 Vite 插件（不要再装 @astrojs/tailwind，会冲突）
    plugins: [tailwindcss()],
  },
});
