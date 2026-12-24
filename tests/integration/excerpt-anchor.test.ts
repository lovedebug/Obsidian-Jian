// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  captureTextQuoteFromDom,
  clearReadingViewHighlight,
  highlightTextQuoteInDom,
  parseTextQuote,
  resolveTextQuoteInDom,
} from '../../apps/obsidian-plugin/src/services/excerpt-anchor';

// Polyfill Obsidian's cross-window Node.prototype.instanceOf in jsdom.
if (typeof Node !== 'undefined' && !('instanceOf' in Node.prototype)) {
  Object.defineProperty(Node.prototype, 'instanceOf', {
    value<T>(this: Node, type: new (...args: unknown[]) => T): boolean {
      return this instanceof type;
    },
    configurable: true,
  });
}

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mountProse(html: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'markdown-preview-view';
  el.innerHTML = html;
  document.body.append(el);
  return el;
}

describe('Reading View TextQuoteSelector anchor engine', () => {
  it('captures and resolves cross-paragraph Chinese and inline markup', () => {
    const el = mountProse(
      '<div class="metadata-container">title: hidden</div>' +
        '<p>前文 <strong>先发新模型</strong>，展示 Demo。</p>' +
        '<p>尤其当我们忙着消化，<mark>安全报告</mark>又刷屏了。 后文</p>',
    );

    const strong = el.querySelector('strong')!;
    const mark = el.querySelector('mark')!;
    const range = document.createRange();
    range.setStart(strong.firstChild!, 0);
    range.setEnd(mark.firstChild!, mark.firstChild!.textContent!.length);

    const quote = captureTextQuoteFromDom(el, range)!;
    expect(quote.type).toBe('TextQuoteSelector');
    expect(quote.exact).toBe('先发新模型，展示 Demo。 尤其当我们忙着消化，安全报告');
    expect(quote.prefix).toBe('前文 ');
    expect(quote.suffix).toContain('又刷屏了。');

    const resolved = resolveTextQuoteInDom(el, quote);
    expect(resolved).toBeDefined();
    expect(resolved?.toString().replace(/\s+/g, '')).toBe(
      '先发新模型，展示Demo。尤其当我们忙着消化，安全报告',
    );
  });

  it('disambiguates repeated words using prefix and suffix context', () => {
    const el = mountProse('<p>Alpha <b>target</b> one.</p><p>Beta <b>target</b> two.</p>');
    const secondB = el.querySelectorAll('b')[1];
    const range = document.createRange();
    range.selectNodeContents(secondB);

    const quote = captureTextQuoteFromDom(el, range)!;
    const resolved = resolveTextQuoteInDom(el, quote);
    expect(resolved?.startContainer).toBe(secondB.firstChild);

    expect(
      resolveTextQuoteInDom(el, { type: 'TextQuoteSelector', exact: 'target' }),
    ).toBeUndefined();
  });

  it('validates JSON payloads strictly', () => {
    expect(parseTextQuote('{"type":"TextQuoteSelector","exact":"hello"}')).toEqual({
      type: 'TextQuoteSelector',
      exact: 'hello',
    });
    expect(parseTextQuote('{"type":"Other","exact":"hello"}')).toBeUndefined();
    expect(parseTextQuote('{"type":"TextQuoteSelector","exact":"   "}')).toBeUndefined();
    expect(parseTextQuote('not-json')).toBeUndefined();
  });

  it('highlights using CSS Custom Highlight API and scrolls smoothly', () => {
    const el = mountProse('<p>Before <span>target phrase</span> after</p>');
    const span = el.querySelector('span')!;
    const range = document.createRange();
    range.selectNodeContents(span);
    const quote = captureTextQuoteFromDom(el, range)!;

    const highlights = new Map<string, unknown>();
    vi.stubGlobal('CSS', { highlights });
    vi.stubGlobal(
      'Highlight',
      class MockHighlight {
        constructor(public r: Range) {}
      },
    );
    Object.assign(Range.prototype, {
      getBoundingClientRect: () => ({ top: 260, height: 24 }),
    });
    el.getBoundingClientRect = () => ({ top: 60 }) as DOMRect;
    Object.defineProperties(el, {
      clientHeight: { value: 400 },
      scrollTop: { value: 0, writable: true },
    });
    el.scrollTo = vi.fn();

    const ok = highlightTextQuoteInDom(el, el, quote);
    expect(ok).toBe(true);
    expect(highlights.has('jian-excerpt-target')).toBe(true);
    expect(el.scrollTo).toHaveBeenCalledOnce();

    clearReadingViewHighlight(document);
    expect(highlights.has('jian-excerpt-target')).toBe(false);
  });
});
