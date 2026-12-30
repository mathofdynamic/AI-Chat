import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../shared/types';

// The database opens on import, so its folder is chosen first. The real one is never touched.
const dir = mkdtempSync(join(tmpdir(), 'aichat-memory-'));
process.env.AICHAT_DATA = dir;
const { memories, messages, threads } = await import('../server/db');
const { applyMemory, keepMemory, looksSecret, memoryPrompt, undoMemory } = await import('../server/memory');
const { shortened } = await import('../server/files');
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => { memories.clear(); });
const texts = () => memories.list().map((m) => m.text), id = (i = 0) => memories.list()[i]!.id.slice(0, 6);

describe('memory', () => {
  it('is on by default, and so is learning from chats', () => { expect(DEFAULT_SETTINGS).toMatchObject({ memory: true, memoryAuto: true }); });
  it('saves, changes and forgets', () => {
    expect(applyMemory('{"add":"Lives in Tehran"}\n{"add":"Vegetarian"}', null).map((n) => n.did)).toEqual(['saved', 'saved']);
    const [n] = applyMemory(`{"change":"${id()}","to":"Lives in Berlin since May 2026"}`, null);
    expect(n).toMatchObject({ did: 'changed', before: 'Lives in Tehran' });
    expect(applyMemory(`{"forget":"[${id(1)}]"}`, null)[0]).toMatchObject({ did: 'forgot', text: 'Vegetarian' });
    expect(texts()).toEqual(['Lives in Berlin since May 2026']);
  });
  it('skips what it knows, what is broken and what is secret', () => {
    memories.add('Vegetarian, cooks at home');
    expect(applyMemory('{"add":"vegetarian; cooks at home."}\nnonsense\n{"add":""}\n{"add":"password is hunter2"}\n{"add":"Card 4111 1111 1111 1111"}\n{"forget":"zzzzzz"}\n{"add":"رمز عبور: ۱۲۳۴"}', null)).toEqual([]);
    expect(texts()).toHaveLength(1);
    for (const s of ['Works at Siemens since 2019', 'Phone is a Pixel 9', 'شمارهٔ کفش ۴۲ است', 'Learning Rust, 30 minutes a day']) expect(looksSecret(s), s).toBe(false);
  });
  it('takes each kind of change back', () => {
    const [a] = applyMemory('{"add":"Has a dog called Milo"}', null); undoMemory(a!); expect(texts()).toEqual([]);
    memories.add('Drives a Golf'); const [c] = applyMemory(`{"change":"${id()}","to":"Drives a Volvo"}`, null); undoMemory(c!); expect(texts()).toEqual(['Drives a Golf']);
    const [f] = applyMemory(`{"forget":"${id()}"}`, null); undoMemory(f!); expect(texts()).toEqual(['Drives a Golf']); expect(f!.undone).toBe(true);
  });
  it('stays out of temporary chats, and writes once when models are compared', () => {
    let n = 0; const t = threads.create({}), say = (compare?: string) => { const m: any = { id: Math.random().toString(36).slice(2), threadId: t.id, parentId: null, role: 'assistant', parts: [{ type: 'text', text: `Noted.\n\n\`\`\`remember\n{"add":"Name is Sara ${++n}"}\n\`\`\`` }], metadata: { compare }, created: Date.now() }; return m; };
    expect(keepMemory(say(), { ...t, temporary: true }, DEFAULT_SETTINGS)).toBe(false); expect(keepMemory(say(), t, { ...DEFAULT_SETTINGS, memory: false })).toBe(false); expect(texts()).toEqual([]);
    const a = say('g1'), b = say('g1'); expect(keepMemory(a, t, DEFAULT_SETTINGS)).toBe(true); messages.save(a); expect(keepMemory(b, t, DEFAULT_SETTINGS)).toBe(false); expect(texts()).toHaveLength(1);
    expect(shortened(a, a.parts[0].text)).toMatch(/^Noted\.\n+\[Memory: saved "Name is Sara/);
    a.metadata.memory[0].undone = true; expect(shortened(a, a.parts[0].text)).toContain('do not save it again');
  });
  it('tells the model only what applies', () => {
    memories.add('Vegetarian');
    expect(memoryPrompt(DEFAULT_SETTINGS, false)).toContain(`[${id()}] Vegetarian`); expect(memoryPrompt(DEFAULT_SETTINGS, false)).toContain('On your own');
    expect(memoryPrompt({ ...DEFAULT_SETTINGS, memoryAuto: false }, false)).toContain('Never on your own');
    expect(memoryPrompt(DEFAULT_SETTINGS, true)).not.toContain('Vegetarian'); expect(memoryPrompt({ ...DEFAULT_SETTINGS, memory: false }, false)).not.toContain('Vegetarian');
  });
});
