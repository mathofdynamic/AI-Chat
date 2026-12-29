import { createParser } from '@openuidev/react-lang';
import { describe, expect, it } from 'vitest';
import { baseGroups, library, ownExamples, ownNames } from '../src/genui/library';
import { sample, samples } from '../src/genui/samples';
import { sampleFa, samplesFa } from '../src/genui/samples.fa';
import { isRtl } from '../src/genui/kit';
import { readable, segments } from '../src/lib/segments';
import { signInFrom } from '../server/claude-sign-in';

const parser = createParser(library.toJSONSchema(), library.root);
describe('components', () => {
  it('has at least 35 ready-made components, each with a sample', () => {
    expect(ownNames.length).toBeGreaterThanOrEqual(35);
    expect(new Set(ownNames).size).toBe(ownNames.length);
    expect(Object.keys(samples).sort()).toEqual([...ownNames].sort());
    const base = baseGroups.flatMap((g) => g.components);
    expect(ownNames.filter((n) => base.includes(n))).toEqual([]);
  });
  it.each(ownNames)('%s sample is valid', (n) => {
    const r = parser.parse(sample(n));
    expect(r.meta.errors).toEqual([]);
    expect(r.meta.unresolved).toEqual([]);
  });
  it('every component has a Persian sample too', () => expect(Object.keys(samplesFa).sort()).toEqual(Object.keys(samples).sort()));
  it.each(ownNames)('%s Persian sample is valid and reads right to left', (n) => {
    const r = parser.parse(sampleFa(n));
    expect(r.meta.errors).toEqual([]);
    expect(isRtl(sampleFa(n))).toBe(true);
    expect(isRtl(sample(n))).toBe(false);
  });
  it('prompt examples are valid', () => { for (const e of ownExamples) expect(parser.parse(e.slice(e.indexOf('root ='))).meta.errors).toEqual([]); });
  it('any component can be switched off', () => { for (const n of ownNames) expect(library.extend({ components: { remove: [n] } }).components[n]).toBeUndefined(); });
});
describe('segments', () => {
  const f = '```';
  it('splits text and blocks', () => {
    const s = segments(`Hi\n\n${f}openui-lang\nroot = Col([])\n${f}\nBye\n${f}react title="Orbit"\nexport default 1\n${f}`, false);
    expect(s.map((x) => x.type)).toEqual(['text', 'ui', 'text', 'react']);
    expect(s[3]).toMatchObject({ title: 'Orbit', open: false, index: 1 });
  });
  it('keeps an unfinished block open and hides half a fence', () => {
    expect(segments(`A\n${f}openui-lang\nroot = Col([a])\n\`\``, true)[1]).toMatchObject({ type: 'ui', open: true, code: 'root = Col([a])' });
  });
  it('leaves normal code alone, also when it shows a block inside', () => {
    expect(segments(`${f}ts\nlet a = 1\n${f}`, false)).toHaveLength(1);
    expect(segments(`${f}${'`'}md\n${f}react\nx\n${f}\n${f}${'`'}`, false).map((x) => x.type)).toEqual(['text']);
  });
  it('copies interfaces as words', () => { expect(readable(`${f}openui-lang\nroot = Col([Title("Hello there", "lg")])\n${f}`)).toBe('Hello there'); });
});
describe('Claude sign-in', () => {
  it('takes only the sign-in from the settings file', () => {
    expect(signInFrom(JSON.stringify({ hooks: {}, env: { ANTHROPIC_AUTH_TOKEN: 'a', ANTHROPIC_BASE_URL: 'https://b.test', MCP_TIMEOUT: '5', DISABLE_TELEMETRY: '1', ANTHROPIC_API_KEY: '' } }))).toEqual({ ANTHROPIC_AUTH_TOKEN: 'a', ANTHROPIC_BASE_URL: 'https://b.test' });
    expect(signInFrom('not json')).toEqual({});
    expect(signInFrom('{}')).toEqual({});
  });
});
