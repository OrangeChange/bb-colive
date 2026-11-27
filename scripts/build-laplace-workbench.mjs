import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
await build({
  configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  plugins: [{
    name: 'isolated-laplace-workbench', enforce: 'pre',
    transform(code, id) {
      const path = id.replaceAll('\\', '/');
      if (path.endsWith('/src/main.tsx')) return `import './diagnostics/laplaceWorkbenchBootstrap';\n${code}`;
    },
    transformIndexHtml: html => html.replace('%UI_OBS_TITLE%', 'BB CoLive OBS'),
  }, react(), tailwindcss()],
  define: { __DANMU_BUILD_ID__: JSON.stringify('laplace-isolated-workbench') },
  build: { outDir: 'dist-laplace-workbench', emptyOutDir: false, rollupOptions: { input: { main: 'index.html', obs: 'obs.html' } } },
});
