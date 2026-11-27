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
      if (path.endsWith('/src/compat/blivechat/register.tsx')) {
        const expression = 'blivechatThemeRuntime.resolve(context)';
        if (!code.includes(expression)) throw Error('找不到 BLC 原版列表渲染注册');
        return `import { resolveIsolatedBlivechatMain } from '../../diagnostics/blcWorkbenchRenderer';\n${code.replace(expression, 'resolveIsolatedBlivechatMain(context)')}`;
      }
      if (path.endsWith('/src/compat/openlive/register.tsx')) {
        const expression = 'openLiveThemeRuntime.resolve(context)';
        if (!code.includes(expression)) throw Error('找不到 BLC 开放版列表渲染注册');
        return `import { resolveIsolatedOpenLiveMain } from '../../diagnostics/blcWorkbenchRenderer';\n${code.replace(expression, 'resolveIsolatedOpenLiveMain(context)')}`;
      }
      if (path.endsWith('/src/compat/laplace/register.tsx')) {
        const expression = 'laplaceThemeRuntime.resolve(context),';
        if (!code.includes(expression)) throw Error('找不到主列表渲染注册');
        return `import { resolveIsolatedLaplaceMain } from '../../diagnostics/laplaceWorkbenchRenderer';\n${code.replace(expression, 'resolveIsolatedLaplaceMain(context),')}`;
      }
      if (path.endsWith('/src/main.tsx')) return `import './diagnostics/laplaceWorkbenchBootstrap';\n${code}`;
    },
    transformIndexHtml: html => html.replace('%UI_OBS_TITLE%', 'BB CoLive OBS'),
  }, react(), tailwindcss()],
  define: { __DANMU_BUILD_ID__: JSON.stringify('laplace-isolated-workbench') },
  build: { outDir: 'dist-laplace-workbench', emptyOutDir: false, rollupOptions: { input: { main: 'index.html', obs: 'obs.html' } } },
});
