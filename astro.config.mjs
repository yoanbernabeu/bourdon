import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: process.env.SITE ?? 'https://bourdon.yoandev.co',   // the public address: every link and preview image depends on it
  vite: { plugins: [tailwindcss()], worker: { format: 'es' } },
  devToolbar: { enabled: false },
});
