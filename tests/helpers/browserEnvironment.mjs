// 每个测试文件由 Node 在独立进程中执行。只给组件测试提供浏览器环境。
export function installBrowserAPIs(view) {
  view.matchMedia ??= media => Object.assign(new EventTarget(), { media, matches: false });
  view.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const values = new Map();
globalThis.window ??= Object.assign(new EventTarget(), {
  location: new URL("https://bb.invalid/"),
  localStorage: {
    getItem: key => values.get(String(key)) ?? null,
    setItem: (key, value) => values.set(String(key), String(value)),
    removeItem: key => values.delete(String(key)),
    clear: () => values.clear(),
  },
});
installBrowserAPIs(window);
globalThis.ResizeObserver ??= window.ResizeObserver;
