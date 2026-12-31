import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Stylesheets hold back everything after them. Placing ours below the loading
 * screen lets that screen paint at once on a slow connection.
 */
function stylesAfterLoadingScreen() {
  return {
    name: 'styles-after-loading-screen',
    enforce: 'post',
    transformIndexHtml(html) {
      const links = html.match(/<link rel="stylesheet"[^>]*>/g) ?? [];
      const bare = links.reduce((out, link) => out.replace(link, ''), html);
      return bare.replace('<div id="root">', `${links.join('')}<div id="root">`);
    }
  };
}

export default defineConfig({
  plugins: [react(), stylesAfterLoadingScreen()],
  server: {
    host: true,
    allowedHosts: true,
    port: 3000,
    strictPort: true
  },
  build: {
    outDir: 'dist/client',
    emptyOutDir: true
  }
});
