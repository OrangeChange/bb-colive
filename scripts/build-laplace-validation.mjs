import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const positioning = process.argv.includes('--positioning');
const resources = process.argv.includes('--resources');
const rootOutput = resources ? 'dist-laplace-resources' : positioning ? 'dist-laplace-positioning' : 'dist-laplace-webview';
const options = {
  configFile: false,
  plugins: [react(), tailwindcss()],
  define: { __DANMU_BUILD_ID__: JSON.stringify('laplace-validation') },
  build: {
    outDir: rootOutput,
    emptyOutDir: false,
    rollupOptions: { input: { main: 'laplace-feed.html' } },
  },
};
await build(options);
if (positioning || resources) {
  const topOutput = resources ? '.superpowers/webview2-laplace/baseline-resources' : '.superpowers/webview2-laplace/top-frontend';
  const original = resources ? 'useLayoutEffect(() => sharedRender?.retainStyleSheets(), [sharedRender]);' : 'top: 0, left: 0, width: "100%", transform: `translateY(${virtualRow.start}px)`';
  const replacement = resources ? '' : 'top: hasFeedBoundary ? virtualRow.start : 0, left: 0, width: "100%", transform: hasFeedBoundary ? undefined : `translateY(${virtualRow.start}px)`';
  let replaced = false;
  await build({ ...options, publicDir: false, plugins: [{
    name: 'shared-feed-comparison', enforce: 'pre',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith(resources ? '/src/diagnostics/LaplaceFeedValidation.tsx' : '/src/components/EventList.tsx')) return;
      if (!code.includes(original)) throw Error('找不到共享列表的对照表达式');
      replaced = true;
      return code.replace(original, replacement);
    },
  }, react(), tailwindcss()], build: { ...options.build, outDir: topOutput } });
  if (!replaced) throw Error('共享列表对照构建未应用');
  await cp(`${topOutput}/assets`, `${rootOutput}/assets`, { recursive: true });
  await writeFile(`${rootOutput}/${resources ? 'laplace-feed-baseline.html' : 'laplace-feed-top.html'}`, await readFile(`${topOutput}/laplace-feed.html`));
  await mkdir(rootOutput, { recursive: true });
  await writeFile(`${rootOutput}/laplace-shell.html`, '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><title>LAPLACE 验收</title></head><body></body></html>');
}
