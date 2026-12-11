import type {Plugin} from 'postcss';
/** 根容器与窗口等宽，让宽度断点仅更新依赖它的界面。 */
export const windowWidthQueries: Plugin = {
 postcssPlugin: 'window-width-queries',
 OnceExit(root) {
  root.walkAtRules('media', rule => {
   if (/^\(\s*(?:min-width|max-width|width)\b[^)]*\)$/i.test(rule.params)) {
    rule.name = 'container';
    rule.params = `app-window ${rule.params}`;
   }
  });
 },
};
