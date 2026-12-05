import assert from "node:assert/strict";
import { build } from "esbuild";
import { createServer } from "vite";
import { chromium } from "playwright";
import { readFile, readdir } from "node:fs/promises";
const bundle = await build({
  entryPoints: ["src/main.tsx"],
  external: ["./App"],
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  loader: {
    ".css": "empty",
    ".png": "dataurl",
    ".webp": "dataurl",
    ".svg": "dataurl",
    ".woff2": "dataurl",
    ".ico": "dataurl",
  },
  define: {
    "process.env.NODE_ENV": '"development"',
    __DANMU_BUILD_ID__: '"startup-recovery"',
  },
  plugins: [
    {
      name: "startup-failure",
      setup(b) {
        b.onLoad({ filter: /i18n[\\/]runtime\.ts$/ }, async (args) => ({
          contents: (await readFile(args.path, "utf8")).replace(
            "export async function initializeUiLanguage(): Promise<void> {",
            `export async function initializeUiLanguage(): Promise<void> { sessionStorage.setItem('startup-attempts', String(Number(sessionStorage.getItem('startup-attempts') ?? 0) + 1)); throw new Error('startup fixture');`,
          ),
          loader: "ts",
        }));
      },
    },
  ],
  logLevel: "silent",
});
const files = await readdir("dist/assets");
const css = (
  await Promise.all(
    files
      .filter((x) => /^register-.*\.css$/.test(x))
      .map((x) => readFile("dist/assets/" + x, "utf8")),
  )
).join("\n");
const server = await createServer({
  configFile: false,
  appType: "custom",
  server: { port: 14873, strictPort: true, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: "error",
});
server.middlewares.use((q, r) => {
  if (q.url === "/fixture.js") {
    r.setHeader("Content-Type", "text/javascript");
    r.end(bundle.outputFiles[0].text);
  } else {
    r.setHeader("Content-Type", "text/html");
    r.end(
      "<!doctype html><style>" +
        css +
        '</style><div id="root"></div><script src="/fixture.js"></script>',
    );
  }
});
await server.listen();
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const p = await browser.newPage();
  await p.goto("http://localhost:14873/");
  await p.getByText("启动未完成，请重试。", { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() => sessionStorage.getItem("startup-attempts")),
    "1",
  );
  await p.getByRole("button", { name: "重试", exact: true }).click();
  await p.waitForFunction(
    () => sessionStorage.getItem("startup-attempts") === "2",
  );
  await p.getByText("启动未完成，请重试。", { exact: true }).waitFor();
  console.log("启动失败显示操作入口，重试完整重新初始化");
} finally {
  await browser.close();
  await server.close();
}
