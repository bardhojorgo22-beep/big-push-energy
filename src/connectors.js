// Finds the Sprites connectors this Sprite may use. The gateway knows who is calling and adds the
// credential itself, so there is no key here and no Authorization header is ever sent.
const DEFAULT_BASE = 'http://sprite.internal/v1/gateway';
const KEEP_MS = 60_000;

const base = (gateway) => String(gateway || process.env.SPRITE_GATEWAY_URL || DEFAULT_BASE).replace(/\/+$/, '');
export function friendly(message, extra = {}) { return Object.assign(new Error(message), { friendly: true }, extra); }

let cache = null;

// The raw list, tidied: { connections, restricted, available }, each entry with at least { provider }.
export async function readGateway({ gateway, timeoutMs = 4000, fresh = false } = {}) {
  const root = base(gateway);
  if (!fresh && cache?.root === root && Date.now() - cache.at < KEEP_MS) return cache.list;
  const res = await fetch(`${root}/list`, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error', headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`The Sprites gateway answered ${res.status}.`);
  const json = await res.json();
  const arr = (v) => (Array.isArray(v) ? v.filter((c) => c && typeof c.provider === 'string') : []);
  const list = { connections: arr(json.connections), restricted: arr(json.restricted), available: arr(json.available) };
  cache = { root, at: Date.now(), list };
  return list;
}

// A connector's URL must live under the gateway we asked, so a bad answer cannot send requests elsewhere.
function safeUrl(url, root) {
  try {
    const u = new URL(url);
    return u.origin === new URL(root).origin && !u.username && !u.password ? url.replace(/\/+$/, '') : undefined;
  } catch { return undefined; }
}

// -> { github: baseUrl | undefined, slack: baseUrl | undefined }. Outside a Sprite both are undefined.
export async function listConnectors(options = {}) {
  let list;
  try { list = await readGateway(options); } catch { return { github: undefined, slack: undefined }; }
  const find = (provider) => list.connections.filter((c) => c.provider === provider).map((c) => safeUrl(c.gateway_base_url, base(options.gateway))).find(Boolean);
  return { github: find('github'), slack: find('slack_bot') ?? find('slack') };
}

// Why a connector cannot be used, in one sentence for the owner's log.
export async function explainMissing(provider, options = {}) {
  let list;
  try { list = await readGateway(options); } catch { return 'This is not running on a Sprite, or the gateway did not answer.'; }
  const no = list.restricted.find((c) => c.provider === provider);
  if (no) return `The ${provider} connector exists but this Sprite may not use it. ${no.access_reason || 'Check its access rules in the Fly.io dashboard.'}`;
  if (list.connections.some((c) => c.provider === provider)) return `The ${provider} connector is ready.`;
  return `There is no ${provider} connector yet. Add one in the Fly.io dashboard and give this Sprite access.`;
}

export async function connectorUrl(provider, options = {}) {
  const url = (await listConnectors(options))[provider];
  if (!url) throw new Error(await explainMissing(provider, options));
  return url;
}
export const forgetConnectors = () => { cache = null; };
