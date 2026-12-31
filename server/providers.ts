import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { query, type Query } from '@anthropic-ai/claude-agent-sdk';
import { createClaudeCode } from 'ai-sdk-provider-claude-code';
import { createCodexAppServer } from 'ai-sdk-provider-codex-cli';
import type { LanguageModel } from 'ai';
import type { Connection, Effort, ModelInfo } from '../shared/types';
import { claudeSignIn } from './claude-sign-in';
import { DATA_DIR, getEndpoints } from './db';

const exec = promisify(execFile);
/** The CLIs run in an empty folder, so they never pick up a project's files or instructions. */
const WORKDIR = join(DATA_DIR, 'workspace');
mkdirSync(WORKDIR, { recursive: true });

const find = (bin: string) => {
  const dirs = [...(process.env.PATH ?? '').split(delimiter), join(homedir(), '.npm-global/bin'), join(homedir(), '.local/bin'), '/usr/local/bin'];
  return dirs.map((d) => join(d, bin)).find((p) => existsSync(p));
};
const CLAUDE = find('claude');
const CODEX = find('codex');

const quiet = { debug() {}, info() {}, warn() {}, error(m: string) { console.error('[provider]', String(m).slice(0, 300)); } };
const claude = createClaudeCode();
const codex = createCodexAppServer({
  defaultSettings: { ...(CODEX && { codexPath: CODEX }), cwd: WORKDIR, logger: quiet, idleTimeoutMs: 10 * 60_000 },
});

const CLAUDE_EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
const claudeModel = (id: string, name: string, hint: string): ModelInfo => ({
  id: `claude:${id}`, provider: 'claude', providerName: 'Claude', name, hint, efforts: CLAUDE_EFFORTS, search: true, images: true,
});
const CLAUDE_MODELS = [
  claudeModel('claude-opus-5-6', 'Opus 5.6', 'Deep work and hard questions'),
  claudeModel('claude-sonnet-5-6', 'Sonnet 5.6', 'Fast and capable, for every day'),
  claudeModel('claude-haiku-5-5', 'Haiku 5.5', 'Quickest replies'),
  claudeModel('claude-fable-5-2', 'Fable 5.2', 'The most capable, uses more of your plan'),
];

/** Last sign-in problem seen while answering. It is more reliable than what the CLI reports about itself. */
const authFailed = new Map<string, number>();
export const noteAuthFailure = (provider: string) => authFailed.set(provider, Date.now());
export const noteAuthOk = (provider: string) => authFailed.delete(provider);

let codexModels: { at: number; list: ModelInfo[] } | undefined;
function listCodexModels(): ModelInfo[] {
  if (!CODEX) return [];
  if (codexModels && Date.now() - codexModels.at < 60_000) return codexModels.list;
  let list: ModelInfo[] = [];
  try {
    const raw = JSON.parse(readFileSync(join(homedir(), '.codex/models_cache.json'), 'utf8')).models as any[];
    list = raw.filter((m) => m.visibility === 'list').map((m) => ({
      id: `codex:${m.slug}`, provider: 'codex', providerName: 'ChatGPT',
      name: String(m.display_name).replace(/^GPT-([\d.]+)[- ]/, 'GPT-$1 '),
      hint: String(m.description ?? '').replace(/\.$/, ''),
      efforts: (m.supported_reasoning_levels ?? []).map((r: any) => r.effort).filter((e: string) => (CLAUDE_EFFORTS as string[]).includes(e)),
      defaultEffort: m.default_reasoning_level, search: true, images: true,
      ...(m.context_window > 0 && { window: Math.round((m.context_window * (m.effective_context_window_percent ?? 95)) / 100) }),
    }));
  } catch { /* Codex has never been opened on this computer */ }
  codexModels = { at: Date.now(), list };
  return list;
}

export function listModels(): ModelInfo[] {
  const custom = getEndpoints().flatMap((e) => e.models.map((m): ModelInfo => ({
    id: `${e.id}:${m}`, provider: e.id, providerName: e.name, name: m, hint: 'Custom endpoint', efforts: [], search: false, images: false,
  })));
  return [...(CLAUDE ? CLAUDE_MODELS : []), ...listCodexModels(), ...custom];
}
export const findModel = (id: string) => listModels().find((m) => m.id === id);

export interface ModelOptions { effort?: Effort; search?: boolean; /** Local address of the gateway to the connected services. */ tools?: string }

export function resolveModel(id: string, o: ModelOptions = {}): LanguageModel {
  const info = findModel(id);
  if (!info) throw new Error(`The model "${id}" is not available. Pick another one from the model menu.`);
  const name = id.slice(id.indexOf(':') + 1);
  const effort = o.effort && info.efforts.includes(o.effort) ? o.effort : undefined;

  if (info.provider === 'claude') {
    return claude(name, {
      ...(CLAUDE && { pathToClaudeCodeExecutable: CLAUDE }),
      env: claudeSignIn(),
      cwd: WORKDIR, logger: quiet, settingSources: [], strictMcpConfig: true, persistSession: false, includePartialMessages: true,
      tools: o.search ? ['WebSearch', 'WebFetch'] : [],
      allowedTools: [...(o.search ? ['WebSearch', 'WebFetch'] : []), ...(o.tools ? ['mcp__tools'] : [])],
      ...(o.tools && { mcpServers: { tools: { type: 'http' as const, url: o.tools } } }),
      effort: effort ?? 'medium', thinking: { type: 'adaptive', display: 'summarized' } as any,
    });
  }
  if (info.provider === 'codex') {
    return codex(name, {
      effort: effort ?? 'medium', summary: 'detailed', approvalPolicy: 'never', sandboxPolicy: 'read-only', autoApprove: false, threadMode: 'stateless',
      // The gateway has its own approval, so Codex does not have to ask a second time.
      ...(o.tools && { mcpServers: { tools: { transport: 'http' as const, url: o.tools, toolTimeoutSec: 900 } }, serverRequests: { onMcpElicitation: async (r: any) => ({ action: r.params?.serverName === 'tools' ? 'accept' as const : 'decline' as const, content: {} }) } }),
      configOverrides: {
        web_search: o.search ? 'live' : 'disabled',
        'features.shell_tool': false, 'features.unified_exec': false, 'features.apps': false, 'features.plugins': false,
        'features.multi_agent': false, 'features.browser_use': false, 'features.computer_use': false, 'features.image_generation': false,
      },
    });
  }
  const e = getEndpoints().find((x) => x.id === info.provider)!;
  return createOpenAICompatible({ name: e.id, baseURL: e.baseURL, ...(e.apiKey && { apiKey: e.apiKey }) })(name);
}

/** A cheap, quick model from the same company, for titles and follow-up questions. */
export function helperModel(id: string): LanguageModel {
  const provider = id.split(':')[0];
  if (provider === 'claude') return resolveModel('claude:claude-haiku-5-5', { effort: 'low' });
  if (provider === 'codex') {
    const small = listCodexModels().find((m) => /luna/i.test(m.id)) ?? listCodexModels()[0];
    return resolveModel(small?.id ?? id, { effort: 'low' });
  }
  return resolveModel(id);
}

/**
 * One small Claude that stays open while the user types. Starting it takes longer than the answer itself.
 * Its memory is wiped after every question, so drafts never mix, and it closes itself when nobody types.
 */
export class OpenClaude {
  private now: { q: Query; put: (text: string) => void; turns: number } | undefined;
  private line: Promise<unknown> = Promise.resolve();
  private idle: ReturnType<typeof setTimeout> | undefined;
  constructor(private instructions: () => string) {}
  private start() {
    this.close();
    const waiting: string[] = [];
    let wake = () => {}, over = false;
    async function* input() { while (!over) { while (waiting.length) yield { type: 'user' as const, message: { role: 'user' as const, content: waiting.shift()! }, parent_tool_use_id: null }; await new Promise<void>((r) => { wake = r; }); } }
    const q = query({ prompt: input(), options: { model: 'claude-haiku-5-5', systemPrompt: this.instructions(), ...(CLAUDE && { pathToClaudeCodeExecutable: CLAUDE }), env: { ...process.env, ...claudeSignIn() }, cwd: WORKDIR, settingSources: [], strictMcpConfig: true, persistSession: false, tools: [], effort: 'low', thinking: { type: 'disabled' } } });
    this.now = { q, turns: 0, put: (t) => { waiting.push(t); wake(); } };
    const close = q.close.bind(q);
    q.close = () => { over = true; wake(); close(); };
    return this.now;
  }
  ready() { if (this.now) return; this.start(); this.idle = setTimeout(() => this.close(), 120_000); this.idle.unref(); }
  /** `late` says whether the answer is still wanted. Only the newest question in the line is asked. */
  ask(text: string, late: () => boolean): Promise<string | undefined> {
    const run = async () => {
      if (late()) return undefined;
      const c = this.now && this.now.turns < 60 ? this.now : this.start();
      clearTimeout(this.idle);
      const timer = setTimeout(() => this.close(), 20_000);
      const say = async (words: string) => {
        c.put(words);
        for (;;) {
          const { value: m, done } = await c.q.next();
          if (done) { if (this.now === c) this.now = undefined; throw new Error('The helper stopped.'); }
          if (m.type === 'result') { if (m.subtype !== 'success' || m.is_error) { this.close(); throw new Error('result' in m ? m.result : m.subtype); } return m.result; }
        }
      };
      c.turns++;
      try { const said = await say(text); await say('/clear').catch(() => this.close()); return said; } finally { clearTimeout(timer); this.idle = setTimeout(() => this.close(), 120_000); this.idle.unref(); }
    };
    const mine = this.line.then(run, run);
    this.line = mine.catch(() => {});
    return mine;
  }
  close() { clearTimeout(this.idle); const c = this.now; this.now = undefined; try { c?.q.close(); } catch { /* it has ended already */ } }
}

/* ---------- connections ---------- */
let cached: { at: number; list: Connection[] } | undefined;
export async function connections(fresh = false): Promise<Connection[]> {
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.list.map(withFailure);
  const [c, x] = await Promise.all([claudeStatus(), codexStatus()]);
  const list = [c, x, ...getEndpoints().map((e): Connection => ({
    id: e.id, name: e.name, kind: 'endpoint', state: 'ready', detail: e.baseURL, models: e.models.length,
  }))];
  cached = { at: Date.now(), list };
  return list.map(withFailure);
}
export const forgetConnections = () => { cached = undefined; };
const withFailure = (c: Connection): Connection =>
  authFailed.has(c.id) && c.state === 'ready' ? { ...c, state: 'expired', detail: 'The saved sign-in no longer works. Sign in again.' } : c;

async function claudeStatus(): Promise<Connection> {
  const base = { id: 'claude', name: 'Claude', kind: 'subscription' as const, models: CLAUDE_MODELS.length };
  if (!CLAUDE) return { ...base, state: 'missing', detail: 'Claude Code is not installed on this computer.', models: 0 };
  try {
    const { stdout } = await exec(CLAUDE, ['auth', 'status'], { timeout: 15_000, cwd: WORKDIR });
    const s = JSON.parse(stdout.slice(stdout.indexOf('{')));
    if (!s.loggedIn) return { ...base, state: 'signed-out', detail: 'Not signed in.' };
    return { ...base, state: 'ready', detail: s.subscriptionType ? `${s.subscriptionType} plan` : 'Using your Claude subscription', ...(s.email && { account: s.email }) };
  } catch {
    return { ...base, state: 'unknown', detail: 'Could not read the sign-in status.' };
  }
}
/** Asks Codex itself whether the sign-in still works. This refreshes the token but uses none of the plan. */
function askCodex(): Promise<{ account: any; limits: any }> {
  return new Promise((resolve, reject) => {
    const p = spawn(CODEX!, ['app-server'], { cwd: WORKDIR, stdio: ['pipe', 'pipe', 'ignore'] });
    const say = (m: object) => p.stdin.write(`${JSON.stringify(m)}\n`);
    const timer = setTimeout(() => { p.kill(); reject(new Error('timeout')); }, 20_000);
    let buffer = '', account: any;
    const end = (limits: any) => { clearTimeout(timer); p.kill(); resolve({ account, limits }); };
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.stdin.on('error', () => {});
    p.stdout.on('data', (d) => {
      buffer += d;
      for (let i; (i = buffer.indexOf('\n')) >= 0;) {
        let m: any;
        try { m = JSON.parse(buffer.slice(0, i)); } catch { m = {}; }
        buffer = buffer.slice(i + 1);
        if (m.id === 1) { say({ method: 'initialized' }); say({ id: 2, method: 'account/read', params: { refreshToken: true } }); }
        if (m.id === 2) { account = m.result?.account; if (account) say({ id: 3, method: 'account/rateLimits/read', params: null }); else end(undefined); }
        if (m.id === 3) end(m.result?.rateLimits);
      }
    });
    say({ id: 1, method: 'initialize', params: { clientInfo: { name: 'chat', version: '1.0.0' } } });
  });
}
async function codexStatus(): Promise<Connection> {
  const base = { id: 'codex', name: 'ChatGPT', kind: 'subscription' as const, models: listCodexModels().length };
  if (!CODEX) return { ...base, state: 'missing', detail: 'Codex is not installed on this computer.' };
  try {
    const { account, limits } = await askCodex();
    if (!account) {
      const had = existsSync(join(homedir(), '.codex/auth.json'));
      return { ...base, state: had ? 'expired' : 'signed-out', detail: had ? 'The saved sign-in no longer works. Sign in again.' : 'Not signed in.' };
    }
    noteAuthOk('codex');
    const used = [limits?.primary, limits?.secondary].filter((l) => typeof l?.usedPercent === 'number')
      .map((l) => `${Math.round(100 - l.usedPercent)}% left ${l.windowDurationMins >= 1440 ? `for ${Math.round(l.windowDurationMins / 1440)} days` : `for ${Math.round((l.windowDurationMins ?? 300) / 60)} hours`}`);
    return { ...base, state: 'ready', detail: [account.planType ? `${String(account.planType)[0]!.toUpperCase()}${String(account.planType).slice(1)} plan` : 'Using your ChatGPT subscription', ...used].join(' · '), ...(account.email && { account: account.email }) };
  } catch {
    return { ...base, state: 'unknown', detail: 'Could not read the sign-in status.' };
  }
}

/* ---------- ChatGPT sign-in with a device code ---------- */
export interface LoginState { state: 'idle' | 'starting' | 'waiting' | 'done' | 'failed'; url?: string; code?: string; message?: string }
let login: LoginState = { state: 'idle' };
let child: ChildProcess | undefined;
export const loginState = () => login;
export function startCodexLogin(): LoginState {
  if (!CODEX) return { state: 'failed', message: 'Codex is not installed.' };
  if (child && (login.state === 'waiting' || login.state === 'starting')) return login;
  login = { state: 'starting' };
  let out = '';
  const proc = spawn(CODEX, ['login', '--device-auth'], { cwd: WORKDIR, stdio: ['ignore', 'pipe', 'pipe'] });
  child = proc;
  const read = (b: Buffer) => {
    out += b.toString().replace(/\u001b\[[0-9;]*m/g, '');
    const url = out.match(/https:\/\/\S+/)?.[0];
    const code = out.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4,6}\b/)?.[0];
    if (url && code && login.state === 'starting') login = { state: 'waiting', url, code };
  };
  proc.stdout.on('data', read);
  proc.stderr.on('data', read);
  proc.on('close', async (exit) => {
    if (child !== proc) return;
    child = undefined;
    if (exit === 0) {
      authFailed.delete('codex');
      cached = codexModels = undefined;
      await codex.close().catch(() => {}); // the running server still holds the old sign-in
      login = { state: 'done' };
    } else login = { state: 'failed', message: out.trim().split('\n').pop() || 'Sign-in did not finish.' };
  });
  proc.on('error', (e) => { login = { state: 'failed', message: e.message }; });
  return login;
}
export function cancelCodexLogin() {
  const c = child;
  child = undefined;
  c?.kill();
  login = { state: 'idle' };
}
export const closeProviders = () => codex.close().catch(() => {});
