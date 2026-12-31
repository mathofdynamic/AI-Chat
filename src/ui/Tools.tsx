import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, Copy, KeyRound, LogOut, MoreHorizontal, Pencil, Plug, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AccessKey, ToolRule, ToolServer } from '../../shared/types';
import { copyText } from '../genui/kit';
import { api, attempt, set, toast, useApp } from '../lib/store';
import { ago } from '../files/Work';
import { Btn, ease, IconBtn, Item, Modal, Pop, Segmented, Switch } from './base';
import { Group } from './Rows';
import { Thinker } from './Thinker';

const KNOWN = [['Notion', 'https://mcp.notion.com/mcp', 'Pages and databases'], ['Linear', 'https://mcp.linear.app/mcp', 'Issues and projects'], ['Sentry', 'https://mcp.sentry.dev/mcp', 'Errors of your apps'], ['Context7', 'https://mcp.context7.com/mcp', 'Up-to-date docs for code'], ['DeepWiki', 'https://mcp.deepwiki.com/mcp', 'Ask about public repositories']] as const;
const STATE: Record<ToolServer['state'], [string, string]> = { ready: ['Connected', 'good'], connecting: ['Connecting', ''], signin: ['Sign-in needed', 'bad'], failed: ['Not reachable', 'bad'], off: ['Off', ''] };
const change = async (path: string, method: string, body?: object) => { const servers = await attempt(() => api<ToolServer[]>(`/tools/servers${path}`, method, body)); if (servers) set({ servers }); return servers; };
async function signIn(id: string) { const r = await attempt(() => api<{ url: string | null }>(`/tools/servers/${id}/signin`, 'POST')); if (r?.url) location.href = r.url; }

const RULES: { id: ToolRule; label: string }[] = [{ id: 'auto', label: 'Runs' }, { id: 'ask', label: 'Asks' }, { id: 'off', label: 'Off' }];
function ServerRow({ s, open, onOpen, onEdit }: { s: ToolServer; open: boolean; onOpen: () => void; onEdit: () => void }) {
  const [sure, setSure] = useState(false), used = s.tools.filter((t) => t.rule !== 'off').length, own = s.tools.some((t) => t.chosen);
  return <div className="tl-server"><div className="service"><span className={`mark tl-mark${s.state === 'off' ? ' is-off' : ''}`}>{s.state === 'connecting' ? <Thinker mood="searching" size={18} /> : [...s.name][0]?.toUpperCase()}</span>
    <button type="button" className="tl-name" aria-expanded={open} disabled={!s.tools.length} onClick={onOpen}><b dir="auto">{s.name}{s.tools.length > 0 && <ChevronRight className="turn" />}</b><small dir="auto">{s.error ?? (s.tools.length ? `${used} of ${s.tools.length} tools in use` : s.url ?? s.command)}</small></button>
    <em className={STATE[s.state][1]}>{STATE[s.state][0]}</em>
    {s.state === 'signin' && <Btn kind="main" onClick={() => void signIn(s.id)}>Sign in</Btn>}{s.state === 'failed' && <Btn onClick={() => void change(`/${s.id}/retry`, 'POST')}><RefreshCw />Try again</Btn>}
    <Switch label={`Use ${s.name}`} on={s.on} onChange={(on) => void change(`/${s.id}/on`, 'POST', { on })} />
    <Pop align="end" width={210} button={({ toggle, ref }) => <IconBtn label="More" onClick={() => { setSure(false); toggle(); }}><span ref={ref} className="anchor"><MoreHorizontal /></span></IconBtn>}>{(close) => <><Item icon={<Pencil />} onClick={() => { close(); onEdit(); }}>Edit</Item><Item icon={<RefreshCw />} onClick={() => { close(); void change(`/${s.id}/retry`, 'POST'); }}>Connect again</Item>{s.signedIn && <Item icon={<LogOut />} onClick={() => { close(); void change(`/${s.id}/signout`, 'POST'); }}>Sign out</Item>}<hr /><Item danger icon={<Trash2 />} onClick={() => { if (!sure) { setSure(true); return; } close(); void change(`/${s.id}`, 'DELETE'); }}>{sure ? 'Remove for good?' : 'Remove'}</Item></>}</Pop></div>
    <AnimatePresence initial={false}>{open && s.tools.length > 0 && <motion.div className="tl-tools" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: 0.36, ease } }} exit={{ height: 0, opacity: 0, transition: { duration: 0.2 } }}><p><b>Runs</b> works at once. <b>Asks</b> waits on a card for your approval. {own && <button type="button" onClick={() => void change(`/${s.id}/rule`, 'POST', { tool: null, rule: null })}>Back to the safe defaults</button>}</p>
      <ul>{s.tools.map((t) => <li key={t.name} className={t.rule === 'off' ? 'is-off' : ''}><div><b dir="auto">{t.title}</b>{t.danger ? <i className="is-danger">can delete</i> : t.reads ? <i>only reads</i> : null}<small dir="auto">{t.description.split('\n')[0]!.slice(0, 180)}</small></div><Segmented label={t.title} value={t.rule} options={RULES} onChange={(rule) => void change(`/${s.id}/rule`, 'POST', { tool: t.name, rule })} /></li>)}</ul></motion.div>}</AnimatePresence></div>;
}

type Way = 'http' | 'program' | 'config';
interface Entry { id?: string; name: string; way: Way; url: string; command: string; secrets: string; config: string; clientId: string; clientSecret: string; saved: string[] }
const EMPTY: Entry = { name: '', way: 'http', url: '', command: '', secrets: '', config: '', clientId: '', clientSecret: '', saved: [] };
/** "Name: value" for headers, "NAME=value" for programs, one per line. */
const readLines = (s: string, sep: ':' | '=') => Object.fromEntries(s.split('\n').map((l) => { const i = l.indexOf(sep); return i < 1 ? null : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }).filter((x): x is [string, string] => !!x));
function ServerForm({ start, onDone }: { start: Entry; onDone: (id?: string) => void }) {
  const [e, setE] = useState(start), [busy, setBusy] = useState(false), put = (p: Partial<Entry>) => setE({ ...e, ...p }), web = e.way === 'http', servers = useApp((s) => s.servers), free = KNOWN.filter(([, u]) => !servers.some((s) => s.url === u));
  const save = async () => {
    setBusy(true);
    const kept = Object.fromEntries(e.saved.map((k) => [k, ''])), entered = readLines(e.secrets, web ? ':' : '='), before = new Set(servers.map((s) => s.id));
    const r = await change('', 'POST', e.way === 'config' ? { config: e.config } : { ...(e.id && { id: e.id }), name: e.name, kind: e.way, ...(web ? { url: e.url, headers: { ...kept, ...entered }, clientId: e.clientId, clientSecret: e.clientSecret } : { command: e.command, env: { ...kept, ...entered } }) });
    setBusy(false);
    if (!r) return;
    const now = r.find((s) => s.id === e.id) ?? r.find((s) => !before.has(s.id));
    if (now?.state === 'ready') toast(`${now.name} is connected`);
    onDone(now?.id);
  };
  return <form className="form" onSubmit={(x) => { x.preventDefault(); void save(); }}>
    {!e.id && <Segmented label="How to connect" value={e.way} onChange={(way) => put({ way })} options={[{ id: 'http', label: 'Web address' }, { id: 'program', label: 'Program' }, { id: 'config', label: 'Paste JSON' }]} />}
    {!e.id && web && free.length > 0 && <div className="tl-known">{free.map(([name, url, note]) => <button type="button" key={name} aria-pressed={e.url === url} onClick={() => put({ name, url })}><b>{name}</b><small>{note}</small></button>)}</div>}
    {e.way === 'config' ? <label><span>Configuration from the service’s instructions</span><textarea autoFocus dir="ltr" className="mono" rows={9} value={e.config} placeholder={'{\n  "mcpServers": {\n    "name": { "command": "npx", "args": ["-y", "…"] }\n  }\n}'} onChange={(x) => put({ config: x.target.value })} /></label> : <>
      {web ? <label><span>Address</span><input autoFocus dir="ltr" value={e.url} placeholder="https://mcp.example.com/mcp" onChange={(x) => put({ url: x.target.value })} /></label> : <label><span>Command</span><input autoFocus dir="ltr" className="mono" value={e.command} placeholder="npx -y @example/mcp-server" onChange={(x) => put({ command: x.target.value })} /></label>}
      <label><span>Name</span><input dir="auto" value={e.name} placeholder="Taken from the address" onChange={(x) => put({ name: x.target.value })} /></label>
      {!web && <p className="tl-warn">This program runs on the computer where AI Chat runs, with the rights of your account. Only add ones you trust.</p>}
      <details className="sc-more" open={e.saved.length > 0}><summary>{web ? 'Keys and sign-in details, if it needs them' : 'Keys, if it needs them'}</summary><div><label><span>{web ? 'Headers, one per line' : 'Variables, one per line'}{e.saved.length ? ` (saved: ${e.saved.join(', ')}. Leave out to keep them)` : ''}</span><textarea dir="ltr" className="mono" rows={2} autoComplete="off" spellCheck={false} value={e.secrets} placeholder={web ? 'Authorization: Bearer …' : 'API_KEY=…'} onChange={(x) => put({ secrets: x.target.value })} /></label>
        {web && <div className="tl-two"><label><span>Client ID</span><input dir="ltr" value={e.clientId} placeholder="Rarely needed" onChange={(x) => put({ clientId: x.target.value })} /></label><label><span>Client secret</span><input type="password" autoComplete="off" value={e.clientSecret} onChange={(x) => put({ clientSecret: x.target.value })} /></label></div>}</div></details></>}
    <footer>{busy && <span className="sc-sum"><Thinker mood="searching" size={15} /> Connecting{e.way !== 'http' ? '. The first start can take a minute' : ''}</span>}<Btn onClick={() => onDone()}>Cancel</Btn><Btn kind="main" type="submit" disabled={busy || !(e.way === 'config' ? e.config.trim() : web ? e.url.trim() : e.command.trim())}>{e.id ? 'Save' : 'Connect'}</Btn></footer>
  </form>;
}

const CopyLine = ({ label, text }: { label: string; text: string }) => <div className="tl-copy"><span>{label}</span><button type="button" title="Copy" onClick={() => void copyText(text).then(() => toast('Copied'))}><code dir="ltr">{text}</code><Copy /></button></div>;
function NewKey({ base, onKeys, onDone }: { base: string; onKeys: (k: AccessKey[]) => void; onDone: () => void }) {
  const [name, setName] = useState('Claude Code'), [level, setLevel] = useState<'read' | 'full'>('read'), [key, setKey] = useState<string | null>(null);
  if (key) return <div className="form"><p className="tl-once">This key is shown only now. Copy what you need, then close.</p><CopyLine label="Claude Code, in a terminal" text={`claude mcp add --transport http ai-chat ${base}/mcp --header "Authorization: Bearer ${key}"`} /><CopyLine label="Other apps, as JSON" text={JSON.stringify({ mcpServers: { 'ai-chat': { type: 'http', url: `${base}/mcp`, headers: { Authorization: `Bearer ${key}` } } } })} /><CopyLine label="Only the key" text={key} /><footer><Btn kind="main" onClick={onDone}>Done</Btn></footer></div>;
  return <form className="form" onSubmit={(e) => { e.preventDefault(); void attempt(() => api<{ key: string; keys: AccessKey[] }>('/tools/keys', 'POST', { name, level })).then((r) => { if (r) { setKey(r.key); onKeys(r.keys); } }); }}><label><span>Which program is it for?</span><input autoFocus dir="auto" value={name} onChange={(e) => setName(e.target.value)} /></label>
    <div className="styles tl-levels">{([['read', 'Read', 'Search and read your chats, projects and files'], ['full', 'Read and ask', 'Also send messages to your chats, start new ones and create documents. Uses your plan']] as const).map(([id, l, n]) => <button type="button" key={id} aria-pressed={level === id} className={level === id ? 'on' : ''} onClick={() => setLevel(id)}><b>{l}</b><small>{n}</small></button>)}</div>
    <footer><Btn onClick={onDone}>Cancel</Btn><Btn kind="main" type="submit" disabled={!name.trim()}>Create the key</Btn></footer></form>;
}

export function ToolSettings() {
  const servers = useApp((s) => s.servers), [open, setOpen] = useState<string | null>(null), [edit, setEdit] = useState<Entry | null>(null), [keys, setKeys] = useState<AccessKey[]>([]), [secure, setSecure] = useState<string | null>(null), [fresh, setFresh] = useState(false);
  useEffect(() => {
    void attempt(() => api('/tools/state')).then((r) => { if (r) { set({ servers: r.servers }); setKeys(r.keys); setSecure(r.secure); } });
    const q = new URLSearchParams(location.search), ready = q.get('ready'), problem = q.get('problem'); // coming back from a sign-in page
    if (ready) { setOpen(ready); toast('Signed in'); } if (problem) toast(problem, { tone: 'bad' });
    if (ready || problem) history.replaceState(null, '', location.pathname);
  }, []);
  return <><Group id="servers" title="Connected tools" note="Let every model work with your other tools, over MCP. Reading runs at once, changes wait for your approval." action={<Btn onClick={() => setEdit(EMPTY)}><Plus />Add</Btn>}>{servers.length ? servers.map((s) => <ServerRow key={s.id} s={s} open={open === s.id} onOpen={() => setOpen(open === s.id ? null : s.id)} onEdit={() => setEdit({ ...EMPTY, id: s.id, name: s.name, way: s.kind, url: s.url ?? '', command: s.command ?? '', clientId: s.clientId ?? '', saved: [...s.headers, ...s.env] })} />)
    : <div className="tl-none"><Plug /><p>Connect Notion, Linear or any other service that speaks MCP. Then ask in any chat: “What is on my list this week?”</p><Btn kind="main" onClick={() => setEdit(EMPTY)}>Connect a service</Btn></div>}</Group>
    <Group id="access" title="AI Chat as a tool" note="Other AI programs can look into your chats and files, or ask your chats. Each one gets its own key." action={<Btn onClick={() => setFresh(true)}><Plus />New key</Btn>}>{keys.length ? keys.map((k) => <div className="service" key={k.id}><span className="mark"><KeyRound /></span><div><b dir="auto">{k.name}</b><small>{k.level === 'full' ? 'Reads and asks' : 'Only reads'}, {k.last ? `used ${ago(k.last)}` : 'not used yet'}</small></div><IconBtn label="Take the key back" onClick={() => void attempt(() => api<AccessKey[]>(`/tools/keys/${k.id}`, 'DELETE')).then((r) => { if (r) { setKeys(r); toast(`${k.name} no longer has access`); } })}><Trash2 /></IconBtn></div>) : <p className="set-note">No program has access. The address is <code dir="ltr">{secure ?? location.origin}/mcp</code>, and it works on your Tailscale devices only.</p>}</Group>
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit service' : 'Connect a service'}>{edit && <ServerForm start={edit} onDone={(id) => { setEdit(null); if (id) setOpen(id); }} />}</Modal>
    <Modal open={fresh} onClose={() => setFresh(false)} title="Give a program access">{fresh && <NewKey base={secure ?? location.origin} onKeys={setKeys} onDone={() => setFresh(false)} />}</Modal></>;
}
