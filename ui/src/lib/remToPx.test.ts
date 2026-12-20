import { describe, expect, it } from 'vitest';
import { remToPx } from './remToPx';

describe('remToPx', () => {
  it('rewrites every rem length at 16px a rem', () => {
    expect(remToPx('3.75rem')).toBe('60px');
    expect(remToPx('.58rem')).toBe('9.28px');
    expect(remToPx('0.25rem 1rem')).toBe('4px 16px');
    expect(remToPx('-0.5rem')).toBe('-8px');
    expect(remToPx('calc(var(--spacing) * 2) 2REM')).toBe('calc(var(--spacing) * 2) 32px');
    expect(remToPx('calc(3.9rem * var(--ui-scale, 1))')).toBe('calc(62.4px * var(--ui-scale, 1))');
  });

  it('leaves everything that is not a rem length alone', () => {
    expect(remToPx('12px')).toBe('12px');
    expect(remToPx('var(--foo-2rem)')).toBe('var(--foo-2rem)');
    expect(remToPx('1.5em')).toBe('1.5em');
    expect(remToPx('"2rem"')).toBe('"2rem"');
    expect(remToPx(`'a 1rem' 1rem`)).toBe(`'a 1rem' 16px`);
    expect(remToPx('transform 150ms')).toBe('transform 150ms');
  });
});

/**
 * The build rewrites rems in stylesheets only (`remToPx.ts`). A rem written
 * into an inline style from script — a `style:` value, a `style.x = …`, a
 * length kept in a TS constant — reaches the page untouched, and WebKit leaves
 * it out of the rack's and the chrome's CSS zoom. So outside a `<style>` block,
 * a comment or a Tailwind arbitrary value (`[.6rem]`, which is CSS), a length
 * in the source is written in px.
 */
const sources = import.meta.glob<string>(['/src/**/*.svelte', '/src/**/*.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const COMMENT = /^\s*(\/\/|\*|\/\*|<!--)/;
const REM = /(?<![\w.-])(?:\d+\.?\d*|\.\d+)rem\b/;

function inlineRems(file: string, source: string): string[] {
  const found: string[] = [];
  let inStyle = false;
  let inComment = false;
  source.split('\n').forEach((line, index) => {
    if (/^<style\b/.test(line)) inStyle = true;
    if (/^<\/style>/.test(line)) inStyle = false;
    const opensComment = /(\/\*\*?|<!--)/.test(line) && !/(\*\/|-->)/.test(line);
    const closesComment = /(\*\/|-->)/.test(line);
    const skip = inStyle || inComment || COMMENT.test(line);
    if (inComment && closesComment) inComment = false;
    else if (!inComment && opensComment && COMMENT.test(line)) inComment = true;
    if (skip) return;
    // Tailwind arbitrary values are CSS, rewritten like the rest of it.
    const code = line.replace(/\[[^\]]*\]/g, '').replace(/\/\/.*$/, '');
    if (REM.test(code)) found.push(`${file}:${index + 1}: ${line.trim()}`);
  });
  return found;
}

describe('inline styles', () => {
  it('are written in px, never rem', () => {
    const offenders = Object.entries(sources)
      .filter(([file]) => !file.endsWith('.test.ts') && !file.endsWith('/remToPx.ts'))
      .flatMap(([file, source]) => inlineRems(file, source));
    expect(offenders).toEqual([]);
  });
});
