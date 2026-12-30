import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * Connecting a tool can start a program on this computer, and a key opens the chats to another program. So
 * these few pages ask Tailscale who is calling, and only the owner of this computer may change something.
 */
const run = async (...a: string[]) => JSON.parse((await promisify(execFile)('tailscale', a, { timeout: 5000 })).stdout);
const known = new Map<string, { at: number; login: string }>();
let me: { at: number; login: string } | undefined;
async function owner(): Promise<string> {
  if (me && Date.now() - me.at < 600_000) return me.login;
  const s = await run('status', '--json'), login = String(s.User?.[String(s.Self?.UserID)]?.LoginName ?? '');
  me = { at: Date.now(), login };
  return login;
}
async function who(ip: string): Promise<string> {
  const k = known.get(ip);
  if (k && Date.now() - k.at < 300_000) return k.login;
  const login = String((await run('whois', '--json', ip)).UserProfile?.LoginName ?? '');
  known.set(ip, { at: Date.now(), login });
  return login;
}
export async function isOwner(ip: string, header: (name: string) => string | undefined): Promise<boolean> {
  const local = /^(::ffff:)?127\.0\.0\.1$|^::1$/.test(ip), forwarded = header('x-forwarded-for');
  if (local && !forwarded) return true; // a program on this computer already is this computer
  try {
    // The secure address is passed on by Tailscale on this computer, which names the caller itself.
    const login = local ? header('tailscale-user-login') : await who(ip.replace(/^::ffff:/, ''));
    return !!login && login === (await owner());
  } catch { return false; }
}
