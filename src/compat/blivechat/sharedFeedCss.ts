import selectorParser from 'postcss-selector-parser';
import safeParse from 'postcss-safe-parser';
import { compileSharedFeedCss } from '../laplace/sharedFeedCss.ts';

const tags = ['yt-live-chat-text-message-renderer', 'yt-live-chat-paid-message-renderer', 'yt-live-chat-membership-item-renderer'];

/** 以来源事件根节点适配公共虚拟行，内部作者、正文与徽章选择器保持原样。 */
export function compileBlcSharedFeedCss(source: string) {
  const input = safeParse(source);
  input.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    const selector = selectorParser().astSync(rule.selector);
    const scrollContainer = selector.nodes.some(branch => {
      const lastJoin=branch.nodes.map(node=>node.type).lastIndexOf('combinator');
      return branch.nodes.slice(lastJoin+1).some(node=>node.type==='id' && node.value==='item-scroller');
    });
    if(scrollContainer) rule.walkDecls(/^(overflow|overflow-y|scrollbar-width)$/, declaration => {
      const vertical=declaration.value.trim().split(/\s+/).slice(-1)[0];
      declaration.cloneAfter({
        prop:declaration.prop==='scrollbar-width'?'--blc-source-bar-width':'--blc-source-scrollbar-width',
        value:declaration.prop==='scrollbar-width'?vertical:['hidden','clip','visible'].includes(vertical)?'none':'var(--blc-source-bar-width,thin)',
      });
    });
    selector.walkTags(node => {
      const index = tags.indexOf(node.value);
      if (index >= 0) node.replaceWith(selectorParser.className({ value: `event--blc-${index}` }));
    });
    selector.walkUniversals(node => {
      const combinator = node.prev(), parent = combinator?.prev();
      if (combinator?.type === 'combinator' && combinator.value.trim() === '>' && parent?.type === 'id' && ['items', 'chat-items'].includes(parent.value)) node.replaceWith(selectorParser.className({ value: 'event--blc-all' }));
    });
    rule.selector = selector.toString();
  });
  const compiled = compileSharedFeedCss(input.toString(), { extractDocumentFonts: true });
  const output = safeParse(compiled.css);
  output.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    const selector = selectorParser().astSync(rule.selector);
    selector.walkClasses(node => {
      const match = node.value.match(/^event--blc-(\d)$/);
      if (match) node.replaceWith(selectorParser.tag({ value: tags[Number(match[1])] }));
      else if (node.value === 'event--blc-all') node.replaceWith(selectorParser.universal({ value: '*' }));
      else if (node.value === 'laplace-body') node.value = 'blc-body';
    });
    selector.walkAttributes(node => { if (node.attribute === 'data-laplace-position') node.attribute = 'data-blc-position'; });
    selector.walkCombinators(node => {
      if (node.value.trim() !== '>') return;
      const previous = node.prev();
      if (previous?.type === 'id' && ['items', 'chat-items'].includes(previous.value)) node.value = ' :where(.event-row-slot) > :where(.event-row-slot-content) > :where(.compatible-event-interaction-host) > ';
    });
    rule.selector = selector.toString();
  });
  return { ...compiled, css: output.toString().split(':where(.compatible-event-interaction-host) >').join(':where(.compatible-event-interaction-host) > :where(.blc-source-slot) >').split('--laplace-').join('--blc-').split('laplace-viewport').join('blc-viewport') };
}
