import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const KEYS = /^(ANTHROPIC_(AUTH_TOKEN|API_KEY|BASE_URL|CUSTOM_HEADERS)|CLAUDE_CODE_(OAUTH_TOKEN|USE_BEDROCK|USE_VERTEX))$/;
/** Picks the sign-in out of a Claude Code settings file and leaves everything else. */
export function signInFrom(json: string): Record<string, string> {
  try {
    const env = JSON.parse(json)?.env;
    return Object.fromEntries(Object.entries(env && typeof env === 'object' ? env : {}).filter(([k, v]) => KEYS.test(k) && typeof v === 'string' && v !== '')) as Record<string, string>;
  } catch { return {}; }
}
/**
 * Some people sign in to Claude Code through its settings file. The app does not load that file, so that plugins,
 * hooks and tools stay out of chats, but it needs this one part. Read each time, never stored or logged.
 */
export function claudeSignIn(): Record<string, string> {
  try { return signInFrom(readFileSync(join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json'), 'utf8')); } catch { return {}; }
}
