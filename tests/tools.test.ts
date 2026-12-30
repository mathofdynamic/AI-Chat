import { execFileSync } from 'node:child_process';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { createServer } from 'node:https';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const data = (process.env.AICHAT_DATA = mkdtempSync(join(tmpdir(), 'aichat-tools-')));
process.env.AICHAT_PUSH_TEST = '1';
mkdirSync(join(data, 'workspace'), { recursive: true });
const db = await import('../server/db');
const mcp = await import('../server/mcp');
const share = await import('../server/share');
const c = await import('../server/control');
const push = await import('../server/push');
const { isOwner } = await import('../server/owner');

/* A small board service: open with a key, or after a sign-in. */
const calls: any[] = []; let extra = 0, codes = 0;
const tools = (): any[] => [
  { name: 'list_tasks', title: 'List tasks', description: 'Lists open tasks', inputSchema: { type: 'object' as const, properties: {} }, annotations: { readOnlyHint: true } },
  { name: 'add_task', title: 'Add a task', description: 'Adds a task to the board', inputSchema: { type: 'object' as const, properties: { title: { type: 'string' } }, required: ['title'] } },
  { name: 'wipe', title: 'Delete all', description: 'Deletes everything', inputSchema: { type: 'object' as const }, annotations: { destructiveHint: true } },
  ...Array.from({ length: extra }, (_, i) => ({ name: `filler_${i}`, description: `Filler ${i} `.repeat(60), inputSchema: { type: 'object' as const }, annotations: { readOnlyHint: true } })),
];
const board = (req: Request) => mcp.serveTools(req, { name: 'board', about: 'A task board.', list: tools(), call: async (name, args) => { calls.push([name, args]); if (name === 'add_task' && (args as any).title === 'bad') return { content: [{ type: 'text', text: 'Board is full' }], isError: true }; return { content: [{ type: 'text', text: name === 'list_tasks' ? '1. Lamp\n2. Sara' : `ok ${name}` }] }; } });
const app = new Hono(), P = 4893, U = `http://127.0.0.1:${P}`;
app.all('/open', (x) => board(x.req.raw));
app.all('/key', (x) => (x.req.header('x-key') === 'secret' ? board(x.req.raw) : x.text('no', 401)));
app.all('/oauth', (x) => (x.req.header('authorization') === 'Bearer good' ? board(x.req.raw) : x.text('', 401, { 'WWW-Authenticate': `Bearer resource_metadata="${U}/.well-known/oauth-protected-resource/oauth"` })));
app.get('/.well-known/oauth-protected-resource/oauth', (x) => x.json({ resource: `${U}/oauth`, authorization_servers: [U] }));
app.get('/.well-known/oauth-authorization-server', (x) => x.json({ issuer: U, authorization_endpoint: `${U}/authorize`, token_endpoint: `${U}/token`, registration_endpoint: `${U}/register`, response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'] }));
app.post('/register', async (x) => x.json({ ...(await x.req.json<any>()), client_id: 'c1' }, 201));
app.post('/token', async (x) => { const f = await x.req.formData(); codes++; return f.get('code') === 'abc' && f.get('code_verifier') ? x.json({ access_token: 'good', token_type: 'bearer', refresh_token: 'r', expires_in: 3600 }) : x.json({ error: 'invalid_grant' }, 400); });
app.all('/mcp', (x) => share.shared(x.req.raw));
app.all('/run/:t', (x) => mcp.gateway(x.req.param('t'), x.req.raw));
let server: any;
beforeAll(async () => { await new Promise<void>((r) => { server = serve({ fetch: app.fetch, port: P, hostname: '127.0.0.1' }, () => r()); }); });
afterAll(async () => { await mcp.closeAll(); server.close(); });
const dial = async (path: string, key?: string) => { const k = new Client({ name: 't', version: '1' }); await k.connect(new StreamableHTTPClientTransport(new URL(U + path), { requestInit: { headers: key ? { Authorization: `Bearer ${key}` } : {} } })); return k; };
const one = (id: string) => mcp.listServers().find((x) => x.id === id)!;

describe('connecting', () => {
  it('connects over http and knows which tools only read', async () => {
    await mcp.saveServer({ name: 'Board', kind: 'http', url: `${U}/open` });
    expect(one('board')).toMatchObject({ state: 'ready', kind: 'http' });
    expect(one('board').tools.map((t) => [t.name, t.rule, t.danger])).toEqual([['list_tasks', 'auto', false], ['add_task', 'ask', false], ['wipe', 'ask', true]]);
  });
  it('starts a program, without giving it the environment of the app', async () => {
    process.env.VERY_SECRET = 'x';
    const f = join(data, 's.mjs');
    writeFileSync(f, `import { createInterface } from 'node:readline'; createInterface({ input: process.stdin }).on('line', (l) => { const m = JSON.parse(l); if (m.id === undefined) return; const r = m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'p', version: '1' } } : m.method === 'tools/list' ? { tools: [{ name: 'env', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } }] } : { content: [{ type: 'text', text: JSON.stringify([process.env.TOKEN, process.env.VERY_SECRET ?? null, process.argv[2]]) }] }; console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r })); });`);
    await mcp.saveServer({ name: 'Program', kind: 'program', command: `node ${f} 'two words'`, env: { TOKEN: 'tok' } });
    expect(one('program')).toMatchObject({ state: 'ready', env: ['TOKEN'] });
    expect(JSON.stringify(mcp.listServers())).not.toContain('"tok"');
    expect(JSON.parse(await mcp.runTool('program', 'env', {}))).toEqual(['tok', null, 'two words']);
  });
  it('keeps keys to the address they were entered for', async () => {
    await mcp.saveServer({ name: 'Keyed', kind: 'http', url: `${U}/key`, headers: { 'X-Key': 'secret' } });
    expect(one('keyed').state).toBe('ready');
    await mcp.saveServer({ id: 'keyed', name: 'Keyed', kind: 'http', url: `${U}/key`, headers: { 'X-Key': '' } });
    expect(one('keyed').state).toBe('ready');
    await mcp.saveServer({ id: 'keyed', name: 'Keyed', kind: 'http', url: `${U}/key?other`, headers: { 'X-Key': '' } });
    expect(one('keyed')).toMatchObject({ state: 'signin', headers: [] });
    mcp.removeServer('keyed');
  });
  it('signs in on the page of the service', async () => {
    await mcp.saveServer({ name: 'Private', kind: 'http', url: `${U}/oauth` });
    expect(one('private').state).toBe('signin');
    const url = new URL((await mcp.startSignIn('private', 'https://me.example'))!);
    expect(url.searchParams.get('redirect_uri')).toBe('https://me.example/api/tools/signed-in');
    const state = url.searchParams.get('state')!;
    await expect(mcp.finishSignIn('wrong', 'abc')).rejects.toThrow('expired');
    expect(await mcp.finishSignIn(state, 'abc')).toBe('private');
    expect(one('private')).toMatchObject({ state: 'ready', signedIn: true });
    await expect(mcp.finishSignIn(state, 'abc')).rejects.toThrow('expired');
    expect(JSON.stringify(mcp.listServers())).not.toContain('good');
    mcp.signOut('private'); expect(one('private')).toMatchObject({ state: 'signin', signedIn: false });
    mcp.removeServer('private'); expect(codes).toBe(1);
  });
  it('explains what went wrong', async () => {
    await mcp.saveServer({ name: 'Nobody', kind: 'http', url: 'http://127.0.0.1:4899/' });
    expect(one('nobody')).toMatchObject({ state: 'failed', error: 'Nothing answers at this address.' });
    await mcp.saveServer({ name: 'Nothing', kind: 'program', command: 'no-such-program-here' });
    expect(one('nothing').error).toContain('was not found');
    await mcp.saveServer({ name: 'Self', kind: 'http', url: `${U}/mcp`, headers: { Authorization: `Bearer ${share.makeKey('x', 'read').key}` } });
    expect(one('self').error).toBe('This is AI Chat itself.');
    for (const id of ['nobody', 'nothing', 'self']) mcp.removeServer(id);
    await expect(mcp.saveServer({ kind: 'http', url: 'file:///etc/passwd' })).rejects.toThrow('address');
  });
  it('reads the usual configuration text', () => {
    expect(mcp.readConfig('{"mcpServers":{"git":{"command":"npx","args":["-y","a b"],"env":{"T":"1"}},"web":{"url":"https://x.y/mcp"}}}')).toEqual([{ name: 'git', kind: 'program', command: "npx -y 'a b'", env: { T: '1' } }, { name: 'web', kind: 'http', url: 'https://x.y/mcp', headers: {} }]);
    expect(mcp.readConfig('"git": {"command": "uvx"},')).toHaveLength(1);
    expect(mcp.splitCommand(`npx -y 'a b' "c \\" d" e\\ f ''`)).toEqual(['npx', '-y', 'a b', 'c " d', 'e f', '']);
    expect(() => mcp.readConfig('hello')).toThrow('JSON');
  });
});

describe('what an answer may do', () => {
  it('reads at once, and only prepares changes', async () => {
    calls.length = 0;
    const s = mcp.toolsFor()!, k = await dial(`/run/${s.token}`);
    expect((await k.listTools()).tools.map((t) => t.name)).toContain('board__list_tasks');
    expect((await k.callTool({ name: 'board__list_tasks', arguments: {} })).content).toEqual([{ type: 'text', text: '1. Lamp\n2. Sara' }]);
    for (let i = 0; i < 2; i++) expect(JSON.stringify(await k.callTool({ name: 'board__add_task', arguments: { title: 'Milk' } }))).toContain('NOT done yet');
    await k.callTool({ name: 'board__wipe', arguments: { explain_to_user: 'Deletes all three tasks' } });
    expect(calls).toEqual([['list_tasks', {}]]);
    expect(s.asked[1]).toMatchObject({ about: 'Deletes all three tasks', data: { args: {} } });
    expect(s.list.map((t) => 'explain_to_user' in (t.inputSchema.properties ?? {}))).toEqual([false, true, true, false]);
    expect(s.asked.map((n) => [n.label, n.to, n.state, !!n.danger])).toEqual([['Add a task', 'Board', 'waiting', false], ['Delete all', 'Board', 'waiting', true]]);
    s.close();
    await expect(dial(`/run/${s.token}`)).rejects.toThrow();
  });
  it('runs it after the approval and hands the result back', async () => {
    calls.length = 0;
    const sent: any[] = [];
    c.connect({ send: (r: any, i: any) => { sent.push(i.parts[0].data); return {} as any; }, emit: () => {}, running: () => [], stop: () => {} });
    const t = db.threads.create({ model: 'm' }), s = mcp.toolsFor()!;
    await s.call('board__add_task', { title: 'Milk' }); await s.call('board__add_task', { title: 'bad' }); await s.call('board__wipe', {}); s.close();
    const m: any = { id: db.newId(), threadId: t.id, parentId: null, role: 'assistant', parts: [{ type: 'text', text: 'Prepared.' }], metadata: { status: 'done', model: 'm' }, created: 1 };
    expect(c.keepActions(m, t, [], db.getSettings(), s.asked)).toBe(true);
    db.messages.save(m); db.threads.update(t.id, { leaf: m.id });
    c.decide(m.id, [0, 1]);
    for (let i = 0; i < 100 && !sent.length; i++) await new Promise((r) => setTimeout(r, 20));
    expect(calls.map((x) => x[0])).toEqual(['add_task', 'add_task']);
    expect(sent[0].items.map((n: any) => [n.state, n.reply ?? n.error ?? ''])).toEqual([['done', 'ok add_task'], ['failed', 'Board is full'], ['declined', '']]);
  });
  it('follows the rules of the user', async () => {
    mcp.setRule('board', 'add_task', 'auto'); mcp.setRule('board', 'wipe', 'off');
    const s = mcp.toolsFor()!;
    expect(s.list.some((t) => t.name === 'board__wipe')).toBe(false);
    expect(JSON.stringify(await s.call('board__wipe', {}))).toContain('no tool');
    expect(JSON.stringify(await s.call('board__add_task', { title: 'Now' }))).toContain('ok add_task');
    s.close(); mcp.setRule('board', null, null);
    expect(one('board').tools.map((t) => t.rule)).toEqual(['auto', 'ask', 'ask']);
  });
  it('searches a long list instead of sending it', async () => {
    extra = 80; await mcp.retryServer('board');
    const s = mcp.toolsFor()!;
    expect(s.list.map((t) => t.name)).toEqual(['find_tools', 'use_tool']);
    expect(JSON.stringify(await s.call('find_tools', { query: 'add a task' }))).toContain('board__add_task');
    expect(JSON.stringify(await s.call('use_tool', { name: 'board__list_tasks', input: {} }))).toContain('Lamp');
    await s.call('use_tool', { name: 'board__add_task', input: { title: 'x' } }); expect(s.asked).toHaveLength(1);
    s.close(); extra = 0; await mcp.retryServer('board');
  });
  it('keeps names short and different', () => {
    const a = mcp.toolName('service-name-xx', 'a'.repeat(80)), b = mcp.toolName('service-name-xx', `${'a'.repeat(79)}b`);
    expect(a.length).toBeLessThanOrEqual(50); expect(a).not.toBe(b);
  });
});

describe('this app as a tool', () => {
  it('needs a key, and a reading key only reads', async () => {
    await expect(dial('/mcp')).rejects.toThrow(); await expect(dial('/mcp', 'aichat_wrong')).rejects.toThrow();
    const t = db.threads.create({ title: 'Trip to Rome', model: 'x:m' });
    const u: any = { id: db.newId(), threadId: t.id, parentId: null, role: 'user', parts: [{ type: 'text', text: 'Three nights in the Trastevere quarter' }], metadata: {}, created: 1 }; db.messages.save(u); db.threads.update(t.id, { leaf: u.id });
    const { key, keys } = share.makeKey('Claude Code', 'read'), k = await dial('/mcp', key);
    expect(JSON.stringify([keys, db.kvGet('keys')])).not.toContain(key);
    expect((await k.listTools()).tools.map((x) => x.name)).not.toContain('ask_chat');
    expect(JSON.stringify(await k.callTool({ name: 'search_chats', arguments: { query: 'trastevere' } }))).toContain('Trip to Rome');
    expect(JSON.stringify(await k.callTool({ name: 'read_chat', arguments: { chat: 'trip to rome' } }))).toContain('Three nights');
    expect((await k.callTool({ name: 'ask_chat', arguments: { message: 'x' } })).isError).toBe(true);
    share.removeKey(keys.at(-1)!.id); await expect(k.callTool({ name: 'list_files', arguments: {} })).rejects.toThrow();
  });
  it('asks a chat and brings the answer back', async () => {
    db.saveEndpoints([{ id: 'x', name: 'x', baseURL: 'http://127.0.0.1:1', apiKey: '', models: ['m'] }]); db.saveSettings({ defaultModel: 'x:m' });
    let part: any;
    share.connectShare((r, i) => { part = i!.parts![0]; const m: any = { id: db.newId(), threadId: r.threadId!, parentId: r.parentId, role: 'assistant', parts: [{ type: 'text', text: 'Forty two.' }], metadata: { status: 'done' }, created: 9 }; db.messages.save(m); return { thread: db.threads.update(r.threadId!, { leaf: m.id })!, messages: [m] }; });
    const k = await dial('/mcp', share.makeKey('Claude Code', 'full').key);
    expect(JSON.stringify(await k.callTool({ name: 'ask_chat', arguments: { message: 'What is it?', title: 'Question' } }))).toMatch(/Forty two\..*Question/);
    expect(part.data).toMatchObject({ title: 'Claude Code', outside: true });
    expect(JSON.stringify(await k.callTool({ name: 'create_document', arguments: { title: 'Plan', markdown: '# Hi\n\nText' } }))).toContain('Created');
    expect(JSON.stringify(await k.callTool({ name: 'read_file', arguments: { file: 'plan' } }))).toContain('Text');
  });
  it('lets only the owner change connections', async () => {
    expect(await isOwner('127.0.0.1', () => undefined)).toBe(true);
    expect(await isOwner('127.0.0.1', (n) => (n === 'x-forwarded-for' ? '100.1.1.1' : undefined))).toBe(false);
    expect(await isOwner('127.0.0.1', (n) => ({ 'x-forwarded-for': '100.1.1.1', 'tailscale-user-login': 'stranger@example.com' })[n])).toBe(false);
    expect(await isOwner('100.64.0.254', () => undefined)).toBe(false);
  });
});

describe('notifications', () => {
  it('sends them encrypted, and forgets devices that are gone', async () => {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', join(data, 'k'), '-out', join(data, 'c'), '-days', '2', '-subj', '/CN=127.0.0.1'], { stdio: 'ignore' });
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // only this test process, for its own certificate
    const e = createECDH('prime256v1'), auth = randomBytes(16); e.generateKeys();
    const got: Buffer[] = [], heads: any[] = []; let code = 201;
    const srv = createServer({ key: readFileSync(join(data, 'k')), cert: readFileSync(join(data, 'c')) }, (q, r) => { const b: Buffer[] = []; q.on('data', (d) => b.push(d)).on('end', () => { got.push(Buffer.concat(b)); heads.push(q.headers); r.writeHead(code).end(); }); });
    await new Promise<void>((r) => srv.listen(4894, '127.0.0.1', r));
    expect(push.addDevice({ subscription: { endpoint: 'https://evil.example/x', keys: { p256dh: 'a', auth: 'b' } } })).toBeNull();
    push.addDevice({ name: 'Phone', subscription: { endpoint: 'https://127.0.0.1:4894/p', keys: { p256dh: e.getPublicKey('base64url'), auth: auth.toString('base64url') } } });
    expect(JSON.stringify(push.listDevices())).not.toContain('p256dh');
    expect(await push.push({ title: 'Hello', body: 'سلام، a very private text', path: '/c/1' })).toEqual({ sent: 1 });
    expect(got[0]!.toString('latin1')).not.toContain('private'); expect(heads[0].authorization).toMatch(/^vapid/i);
    // What the phone does with it (RFC 8291).
    const b = got[0]!, salt = b.subarray(0, 16), n = b[20]!, pub = b.subarray(21, 21 + n), body = b.subarray(21 + n), kdf = (k: Buffer, s: Buffer, i: Buffer, l: number) => Buffer.from(hkdfSync('sha256', k, s, i, l));
    const ikm = kdf(e.computeSecret(pub), auth, Buffer.concat([Buffer.from('WebPush: info\0'), e.getPublicKey(), pub]), 32), d = createDecipheriv('aes-128-gcm', kdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), kdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
    d.setAuthTag(body.subarray(-16)); const plain = Buffer.concat([d.update(body.subarray(0, -16)), d.final()]).toString('utf8').replace(/\x02\0*$/, '');
    expect(JSON.parse(plain)).toEqual({ title: 'Hello', body: 'سلام، a very private text', path: '/c/1' });
    code = 410; await push.push({ title: 'x', body: '', path: '/' }); expect(push.listDevices()).toHaveLength(0);
    srv.close();
  });
  it('knows whether somebody is looking', () => {
    const a = push.windowOpen('a'); expect(push.watched()).toBe(true); push.windowSeen('a', false); expect(push.watched()).toBe(false); a(); push.windowSeen('a', true); expect(push.watched()).toBe(false);
  });
});
