import { registerHooks } from "node:module";
import { extname } from "node:path";

// Node 直接运行 TypeScript 时不补扩展名。只为源码中的相对导入补查同名 .ts。
const source = new URL("../../src/", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (error.code !== "ERR_MODULE_NOT_FOUND" || !context.parentURL?.startsWith(source)
          || !/^\.{1,2}\//.test(specifier) || extname(specifier)) throw error;
      return nextResolve(specifier + ".ts", context);
    }
  },
});
