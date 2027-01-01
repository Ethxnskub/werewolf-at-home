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

/**
 * The moderator's and spectator's screens are separate files. Asking for them
 * from the page itself saves waiting until the main script has arrived and run.
 */
function routeFilesUpFront() {
  const SCREENS = { host: '/src/host/HostApp.tsx', watch: '/src/player/SpectatorApp.tsx' };
  return {
    name: 'route-files-up-front',
    enforce: 'post',
    transformIndexHtml(html, { bundle }) {
      if (!bundle) return html;
      const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
      const files = Object.fromEntries(
        Object.entries(SCREENS).map(([route, source]) => {
          const screen = chunks.find((chunk) => chunk.facadeModuleId?.endsWith(source));
          const shared = (screen?.imports ?? []).filter((name) => !bundle[name]?.isEntry);
          return [route, screen ? [screen.fileName, ...shared].map((name) => `/${name}`) : []];
        })
      );
      const script = `<script>(${JSON.stringify(files)}[location.pathname.split('/')[1]]||[]).forEach(function(f){var l=document.createElement('link');l.rel='modulepreload';l.crossOrigin='';l.href=f;document.head.appendChild(l)})</script>`;
      return html.replace('</head>', `  ${script}\n  </head>`);
    }
  };
}

export default defineConfig({
  plugins: [react(), stylesAfterLoadingScreen(), routeFilesUpFront()],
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
