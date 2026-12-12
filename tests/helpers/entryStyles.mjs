import { readFile } from "node:fs/promises";

export async function entryStylesheets() {
  const html = await readFile("dist/index.html", "utf8");
  const files = [...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="\/assets\/([^"]+\.css)"/g)].map(match => match[1]);
  if (!files.length) throw new Error("主窗口构建缺少样式表");
  return files;
}

export async function readEntryCss() {
  const files = await entryStylesheets();
  return (await Promise.all(files.map(file => readFile("dist/assets/" + file, "utf8")))).join("\n");
}
