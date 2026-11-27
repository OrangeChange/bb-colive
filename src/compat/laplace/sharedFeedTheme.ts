import { compileSharedFeedCss } from './sharedFeedCss.ts';
import safeParse from 'postcss-safe-parser';
import valueParser from 'postcss-value-parser';

const isFontImport = (value: string) => /fonts\.googleapis\.com|fontsapi\.zeoseven\.com|shed-fonts/.test(value);

function absoluteResources(css: string, baseUrl: string): string {
  const root = safeParse(css);
  root.walkDecls(declaration => {
    const value = valueParser(declaration.value);
    value.walk(node => {
      if (node.type !== 'function' || node.value.toLowerCase() !== 'url') return;
      const url = node.nodes[0];
      if (url && (url.type === 'word' || url.type === 'string') && url.value && !/^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(url.value)) url.value = new URL(url.value, baseUrl).href;
    });
    declaration.value = value.toString();
  });
  return root.toString();
}

/** 导入在原位置展开，保留层、条件和相对资源地址。 */
export async function expandSharedFeedImports(css: string, load: (url: string) => Promise<string>, baseUrl: string): Promise<string> {
  const fetched = new Map<string, Promise<string>>();
  async function expand(source: string, base: string, ancestors: ReadonlySet<string>): Promise<string> {
    const root = safeParse(source), imports: import('postcss').AtRule[] = [];
    root.walkAtRules('import', rule => { imports.push(rule); });
    for (const rule of imports) {
      const parsed = valueParser(rule.params), nodes = parsed.nodes.filter(node => node.type !== 'space' && node.type !== 'comment');
      const first = nodes.shift();
      const raw = first?.type === 'string' ? first.value : first?.type === 'function' && first.value === 'url' ? first.nodes[0]?.value : undefined;
      if (!raw || isFontImport(raw)) continue;
      const url = new URL(raw, base).href;
      if (ancestors.has(url)) { rule.remove(); continue; }
      let pending = fetched.get(url);
      if (!pending) { pending = load(url); fetched.set(url, pending); }
      const contents = await pending;
      let imported = await expand(absoluteResources(contents, url), url, new Set([...ancestors, url]));
      const conditions: string[] = [];
      for (const node of nodes) {
        if (node.type === 'function' && node.value === 'layer') imported = `@layer ${valueParser.stringify(node.nodes)}{${imported}}`;
        else if (node.type === 'word' && node.value === 'layer') imported = `@layer{${imported}}`;
        else if (node.type === 'function' && node.value === 'supports') imported = `@supports (${valueParser.stringify(node.nodes)}){${imported}}`;
        else conditions.push(valueParser.stringify([node]));
      }
      if (conditions.length) imported = `@media ${conditions.join(' ')}{${imported}}`;
      rule.replaceWith(...safeParse(imported).nodes);
    }
    return root.toString();
  }
  return expand(css, baseUrl, new Set());
}

/** 一个主题实例只编译一次；五区共享 CSS 和字体声明。 */
export function prepareSharedFeedTheme(css: string) {
  const compiled = compileSharedFeedCss(css, { extractDocumentFonts: true });
  const fontImports = compiled.imports.filter(isFontImport);
  return {
    ...compiled,
    fontCss: [...fontImports, compiled.fontCss].join('\n'),
    remoteImports: compiled.imports.filter(rule => !fontImports.includes(rule)),
  };
}
export type SharedFeedTheme = ReturnType<typeof prepareSharedFeedTheme>;
