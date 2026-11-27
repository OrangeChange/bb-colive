import safeParse from 'postcss-safe-parser';
import valueParser from 'postcss-value-parser';
import selectorParser from 'postcss-selector-parser';
import type { Rule, Node as PostcssNode } from 'postcss';

export interface SharedFeedPositionRule { token: string; a: number; b: number; fromEnd: boolean; only: boolean }
const eventClass = (value: string) => value === 'event' || /^event(?:--|-type--)/.test(value);
const slotContent = ':where(.event-row-slot-content) > :where(.compatible-event-interaction-host)';

function targetsEvent(nodes: readonly selectorParser.Node[], parent?: Rule): boolean {
  const last = nodes.slice(nodes.map(node => node.type).lastIndexOf('combinator') + 1);
  if (last.some(node => node.type === 'class' && eventClass(node.value))) return true;
  if (!last.some(node => node.type === 'nesting')) return false;
  for (let ancestor: PostcssNode | undefined = parent?.parent; ancestor; ancestor = ancestor.parent) {
    if (ancestor.type === 'rule') {
      const parentRule = ancestor as Rule;
      const parsed = selectorParser().astSync(parentRule.selector);
      return parsed.nodes.some(selector => targetsEvent(selector.nodes, parentRule));
    }
  }
  return false;
}

function positionRule(name: string, expression: string): Omit<SharedFeedPositionRule, 'token'> | null {
  const value = expression.replace(/\s/g, '').toLowerCase();
  const fromEnd = /last/.test(name), only = name === ':only-child' || name === ':only-of-type';
  if (/^:(?:first|last|only)-(?:child|of-type)$/.test(name)) return { a: 0, b: 1, fromEnd, only };
  if (!/^:nth-(?:last-)?(?:child|of-type)$/.test(name)) return null;
  if (value === 'odd' || value === 'even') return { a: 2, b: value === 'odd' ? 1 : 0, fromEnd, only };
  if (/^[+-]?\d+$/.test(value)) return { a: 0, b: Number(value), fromEnd, only };
  const match = value.match(/^([+-]?\d*)n([+-]\d+)?$/);
  return match ? { a: match[1] === '-' ? -1 : Number(match[1].replace('+', '') || 1), b: Number(match[2] || 0), fromEnd, only } : null;
}

export function sharedFeedPositionTokens(rules: readonly SharedFeedPositionRule[], index: number, count: number): string | undefined {
  return rules.filter(rule => {
    const position = rule.fromEnd ? count - index : index + 1;
    if (rule.only && count !== 1) return false;
    return rule.a === 0 ? position === rule.b : (position - rule.b) / rule.a >= 0 && Number.isInteger((position - rule.b) / rule.a);
  }).map(rule => rule.token).join(' ') || undefined;
}

function adaptSelector(selector: string, rule: Rule, positions: SharedFeedPositionRule[]): string {
  const parsed = selectorParser().astSync(selector);
  parsed.walkTags(node => {
    if (node.value === 'html') node.replaceWith(selectorParser.pseudo({ value: ':host' }));
    else if (node.value === 'body') node.replaceWith(selectorParser.className({ value: 'laplace-body' }));
  });
  parsed.walkPseudos(node => {
    if (node.value === ':root') { node.value = ':host'; return; }
    if (!node.parent || node.parent.type !== 'selector') return;
    const siblings = node.parent.nodes;
    const i = siblings.indexOf(node);
    const start = siblings.slice(0, i).map(item => item.type).lastIndexOf('combinator') + 1;
    let end = siblings.findIndex((item, n) => n > i && item.type === 'combinator');
    if (end < 0) end = siblings.length;
    if (!targetsEvent(siblings.slice(start, end), rule)) return;
    const match = positionRule(node.value, node.nodes?.map(item => item.toString()).join(',') || '');
    if (!match) return;
    let existing = positions.find(item => item.a === match.a && item.b === match.b && item.fromEnd === match.fromEnd && item.only === match.only);
    if (!existing) { existing = { ...match, token: `p${positions.length}` }; positions.push(existing); }
    node.replaceWith(selectorParser.attribute({ attribute: 'data-laplace-position', operator: '~=', value: existing.token, quoteMark: '"', raws: {} }));
  });
  for (const branch of [...parsed.nodes]) {
    const end = branch.nodes.findIndex(node => node.type === 'combinator');
    const first = branch.nodes.slice(0, end < 0 ? branch.nodes.length : end);
    const host = first.find(node => node.type === 'pseudo' && node.value === ':host');
    const qualifiers = first.filter(node => node !== host);
    if (host && qualifiers.length) {
      const replacement = selectorParser().astSync(`:host(${qualifiers.map(node => node.toString()).join('')})`).first!.first!;
      host.replaceWith(replacement); qualifiers.forEach(node => node.remove());
    } else if (!host && first.some(node => node.type === 'attribute' && ['data-theme', 'data-show-timestamp'].includes(node.attribute))) {
      const duplicate = branch.clone();
      const qualifierCount = first.length;
      for (let n = 0; n < qualifierCount; n++) duplicate.nodes[0].remove();
      duplicate.prepend(selectorParser().astSync(`:host(${first.map(node => node.toString()).join('')})`).first!.first!);
      parsed.append(duplicate);
    }
  }
  for (const branch of [...parsed.nodes]) {
    const groups: selectorParser.Node[][] = [[]], joins: string[] = [];
    for (const node of branch.nodes) {
      if (node.type === 'combinator') { joins.push(node.value); groups.push([]); }
      else groups[groups.length - 1].push(node);
    }
    const texts = groups.map(nodes => nodes.map(node => node.toString()).join(''));
    for (let index = 0; index < joins.length; index++) {
      if (!['+', '~'].includes(joins[index].trim()) || !targetsEvent(groups[index], rule) || !targetsEvent(groups[index + 1], rule)) continue;
      texts[index] = `:where(.event-row-slot):has(> ${slotContent} > ${texts[index]})`;
      if (index + 1 === joins.length || !['+', '~'].includes(joins[index + 1].trim())) texts[index + 1] = `:where(.event-row-slot) > ${slotContent} > ${texts[index + 1]}`;
    }
    branch.replaceWith(selectorParser().astSync(texts.map((text, index) => text + (joins[index] || '')).join('')).first!);
  }
  return parsed.toString().replace(/(\.event-list)\s*>\s*(\.event(?=[\s.:#\[>,+~]|$))/g,
    `$1 :where(.event-row-slot) > ${slotContent} > $2`);
}

/** 将文档级主题声明应用到当前分区，主题存储内容保持原样。 */
export function compileSharedFeedCss(source: string, options: { extractDocumentFonts?: boolean } = {}) {
  const root = safeParse(source);
  const positions: SharedFeedPositionRule[] = [];
  const fontRules = new Set<string>(), imports: string[] = [];
  if (options.extractDocumentFonts) {
    root.walkAtRules('font-face', rule => { fontRules.add(rule.toString()); rule.remove(); });
    root.walkAtRules('property', rule => { fontRules.add(rule.toString()); rule.remove(); });
    root.walkAtRules('import', rule => { imports.push(`${rule.toString().replace(/;$/, '')};`); rule.remove(); });
  }
  root.walkRules(rule => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    rule.selector = adaptSelector(rule.selector, rule, positions);
  });
  root.walkDecls(declaration => {
    if (/^(src|content)$/.test(declaration.prop)) return;
    const value = valueParser(declaration.value);
    value.walk(node => {
      if (node.type !== 'word') return;
      const match = node.value.match(/^(-?(?:\d*\.)?\d+)(rem|d?vh|d?vw)$/);
      if (!match) return;
      const unit = match[2] === 'rem' ? 'rem' : match[2].endsWith('vh') ? 'vh' : 'vw';
      node.value = `calc(${match[1]} * var(--laplace-${unit}))`;
    });
    declaration.value = value.toString();
  });
  root.walkAtRules('media', rule => {
    if (!/\b(?:min-|max-)?(?:width|height)\s*[:<>=]/.test(rule.params)) return;
    if (/prefers-|hover|pointer|print|screen|resolution|orientation/.test(rule.params)) return;
    rule.name = 'container';
    rule.params = `laplace-viewport ${rule.params.replace(/([\d.]+)rem/g, (_, number) => `${Number(number) * 16}px`)}`;
  });
  return { css: root.toString(), positions, fontCss: [...fontRules].join('\n'), imports };
}

export const sharedFeedCss = (source: string): string => compileSharedFeedCss(source).css;
