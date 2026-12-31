import { describe, expect, it } from 'vitest';
import { SPECS } from '../shared/control';
import { ELSEWHERE, findSettings, groupBy, NOTES, pageOf, PAGES, PLACES, usable } from '../shared/settings';
import { DEFAULT_SETTINGS as S } from '../shared/types';

const top = (q: string, s = S) => findSettings(q, s)[0]?.id, all = (q: string, s = S) => findSettings(q, s).map((p) => p.id);

describe('the list of settings', () => {
  it('has a place for every setting, exactly once', () => {
    expect([...PLACES.flatMap((p) => p.key ?? []), ...ELSEWHERE].sort()).toEqual(Object.keys(SPECS).sort());
  });
  it('gives every place its own address and a name in both languages', () => {
    expect(new Set(PLACES.map((p) => p.id)).size).toBe(PLACES.length);
    for (const p of PLACES) { expect(p.en, p.id).toBeTruthy(); expect(p.fa, p.id).toBeTruthy(); }
  });
  it('has no two settings with the same name, and no note that ends in a full stop', () => {
    const names = PLACES.map((p) => p.en); expect(new Set(names).size).toBe(names.length);
    for (const [k, n] of Object.entries(NOTES)) expect(n.endsWith('.'), k).toBe(false);
  });
  it('keeps old addresses working', () => {
    for (const id of ['look', 'assistant', 'interfaces', 'live', 'models', 'tools', 'notifications', 'usage', 'keys', 'data']) expect(pageOf(id)?.id).toBe(id);
    expect(pageOf('prompts')?.id).toBe('writing');
    expect(pageOf('nothing')).toBeUndefined(); expect(pageOf()).toBeUndefined();
  });
  it('keeps the groups of the menu together', () => { expect(groupBy(PAGES, (p) => p.area).map(([a]) => a)).toEqual(['You', 'Chats', 'Connections', 'App']); });
});

describe('finding a setting', () => {
  it('knows the name, the options and other words for it', () => {
    expect(top('theme')).toBe('theme'); expect(top('dark mode')).toBe('theme'); expect(top('color')).toBe('accent'); expect(top('font size')).toBe('textSize');
    expect(top('enter key')).toBe('sendKey'); expect(top('api key')).toBe('endpoints'); expect(top('backup')).toBe('export'); expect(all('autocomplete')).toEqual(expect.arrayContaining(['complete', 'predict']));
  });
  it('works in Persian, with Arabic letters and with or without half-spaces', () => {
    expect(top('پوسته')).toBe('theme'); expect(top('اندازه متن')).toBe('textSize'); expect(all('شب')).toContain('theme');
    expect(top('یادداشت‌های ذخیره‌شده')).toBe('notes'); expect(top('یادداشت های ذخیره شده')).toBe('notes'); expect(top('صداي فارسي')).toBe('voiceFa');
  });
  it('needs every word, ignores case and marks, and never fails on odd input', () => {
    expect(all('theme banana')).toEqual([]); expect(top('  THEME! ')).toBe('theme'); expect(all('')).toEqual([]); expect(all('  ()[*\\ ')).toEqual([]);
  });
  it('leaves out what has no effect now', () => {
    expect(all('learn from chats')).toContain('memoryAuto'); expect(all('learn from chats', { ...S, memory: false })).not.toContain('memoryAuto');
    expect(usable('compactAt', { ...S, compact: false })).toBe(false); expect(usable('theme', S)).toBe(true);
  });
});
