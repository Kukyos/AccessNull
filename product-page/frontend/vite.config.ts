import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Vercel sets this while building. Link previews need a full address; without one they are left out.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'preview-image',
    transformIndexHtml: () => host ? [
      { tag: 'meta', attrs: { property: 'og:url', content: `https://${host}/` } },
      { tag: 'meta', attrs: { property: 'og:image', content: `https://${host}/preview.png` } },
      { tag: 'meta', attrs: { property: 'og:image:alt', content: 'The browser you talk to. Nova leans on the headline.' } },
      { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
    ] : [],
  }],
});
