// railhaus: the Railhaus command line. Reads only, and never prints a key: where a key belongs, the output shows the
// placeholder $RAILHAUS_KEY. The key is read from the environment variable RAILHAUS_KEY, never from an argument.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Railhaus, RailhausError, chains, endpoint, HOSTS, PATHS, type RailhausOptions } from '@railhaus/sdk';

export const VERSION: string = (() => {
  try { return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string; } catch { return '0.0.0'; }
})();

export interface Io {
  out: (s: string) => void;
  err: (s: string) => void;
  env: Record<string, string | undefined>;
  isTTY?: boolean;
  /** fetch and hosts for tests. */
  client?: Pick<RailhausOptions, 'fetch' | 'hosts' | 'timeoutMs'>;
}

const KEY_WORD = '$RAILHAUS_KEY';
const ACCENT = '242;183;5'; // Railhaus kit accent #F2B705

function colour(io: Io, json: boolean): boolean {
  if (json || (io.env.NO_COLOR !== undefined && io.env.NO_COLOR !== '') || io.env.TERM === 'dumb') return false;
  if (io.env.FORCE_COLOR && io.env.FORCE_COLOR !== '0') return true;
  return io.isTTY === true;
}
const paint = (on: boolean, s: string) => (on ? `\x1b[1;38;2;${ACCENT}m${s}\x1b[0m` : s);
const dim = (on: boolean, s: string) => (on ? `\x1b[2m${s}\x1b[0m` : s);

/** The banner: the signal mark of the Railhaus kit in three lamps, the name and the version. */
export function banner(on: boolean): string {
  return `${paint(on, '● ● ●')}  ${paint(on, 'Railhaus')} ${dim(on, `command line ${VERSION}`)}\n${dim(on, 'JSON-RPC for every chain we serve.')}\n`;
}

export function help(on = false): string {
  return `${banner(on)}
Usage
  railhaus chains [--testnets]                 the chains Railhaus serves
  railhaus endpoint <chain> [--key] [--testnet] the JSON-RPC address of a chain
  railhaus status                               what is served now, and live gateway figures
  railhaus call <chain> <method> [params]       one JSON-RPC call; params is a JSON array
  railhaus usage                                limits and usage of your key

Options
  --json       print JSON only
  --testnet    use a test network (Morion Testnet); mainnets need nothing
  --version    print the version
  --help       this text

Key
  Set the environment variable RAILHAUS_KEY. Without it, only the no-key chains answer.
  The key is never printed and is never taken as an argument.

Examples
  railhaus endpoint base
  railhaus call base eth_blockNumber
  railhaus call ethereum eth_getBalance '["0x0000000000000000000000000000000000000000","latest"]'

Links
  Docs     ${HOSTS.docs}/cli/
  Console  ${HOSTS.app}
  Status   ${HOSTS.status}
  Help     team@gullylabs.xyz
`;
}

const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));

/** Runs one command. Returns the exit code: 0 done, 1 the call failed, 2 wrong usage. */
export async function run(argv: string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' }, testnet: { type: 'boolean' }, testnets: { type: 'boolean' }, key: { type: 'boolean' },
        version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (e) {
    io.err(`${(e as Error).message.split('\n')[0]}\nTry: railhaus --help\n`);
    return 2;
  }
  const { values: v, positionals: pos } = parsed;
  const json = v.json === true;
  const on = colour(io, json);
  const key = io.env.RAILHAUS_KEY && io.env.RAILHAUS_KEY.trim() ? io.env.RAILHAUS_KEY.trim() : undefined;
  const scrub = (s: string) => (key ? s.split(key).join('[key]') : s);
  const print = (data: unknown, text: () => string) => io.out(scrub(json ? `${JSON.stringify(data, (_k, x) => (typeof x === 'bigint' ? x.toString() : x), 2)}\n` : text()));

  if (v.version) { io.out(`${VERSION}\n`); return 0; }
  const cmd = pos[0];
  if (v.help || !cmd || cmd === 'help') { io.out(help(on)); return 0; }
  const testnet = v.testnet === true;

  try {
    if (cmd === 'chains') {
      const list = chains({ testnet: v.testnets === true || testnet });
      print({ chains: list }, () => `${pad('ID', 10)}${pad('NAME', 16)}${pad('CHAIN', 22)}${pad('NETWORK', 10)}NO KEY\n${list.map((c) => `${pad(String(c.id), 10)}${pad(c.key, 16)}${pad(c.name, 22)}${pad(c.kind, 10)}${c.keyless ? 'yes' : 'no'}`).join('\n')}\n`);
      return 0;
    }
    if (cmd === 'endpoint') {
      if (!pos[1]) { io.err('Name a chain: railhaus endpoint base\n'); return 2; }
      const keyed = endpoint(pos[1], { key: 'x', testnet });
      const open = keyed.chain.keyless ? endpoint(pos[1], { testnet }) : null;
      const useKey = v.key === true || !open;
      const e = useKey ? keyed : open!;
      const data = { chain: { id: e.chain.id, key: e.chain.key, name: e.label, kind: e.chain.kind }, url: e.url, needsKey: useKey, header: useKey ? { name: PATHS.keyHeader, value: KEY_WORD } : null };
      print(data, () => `${e.url}\n${useKey ? `${dim(on, 'header')}  ${PATHS.keyHeader}: ${KEY_WORD}\n${dim(on, 'key')}     ${HOSTS.app}/sign-up\n` : `${dim(on, 'no key')}  25 requests a second per visitor, for testing\n`}${e.testnet ? `${dim(on, 'network')} testnet\n` : ''}`);
      return 0;
    }
    const client = new Railhaus({ key, userAgent: `railhaus-cli/${VERSION}`, ...(io.client ?? {}) });
    if (cmd === 'status') {
      const [roster, stats] = await Promise.allSettled([client.status(), client.stats()]);
      if (roster.status === 'rejected') throw roster.reason;
      const s = roster.value;
      const g = stats.status === 'fulfilled' && stats.value.available ? stats.value : null;
      const served = s.chains.filter((c) => c.status === 'live' || c.status === 'beta');
      print({ updated: s.updated, chains: s.chains.map((c) => ({ chainId: c.chainId, name: c.name, status: c.status })), noKeyChains: s.keyless?.chains ?? [], gatewayFeed: g ? { available: true, generatedAt: g.generatedAt } : { available: false } },
        () => `${paint(on, 'Railhaus status')} ${dim(on, `roster of ${s.updated}`)}\n${served.map((c) => `${pad(String(c.chainId), 10)}${pad(c.name, 22)}${c.status}`).join('\n')}\n${dim(on, `gateway feed: ${g ? `read ${g.generatedAt ?? ''}` : 'not read'}`)}\n${dim(on, `more: ${HOSTS.status}`)}\n`);
      return 0;
    }
    if (cmd === 'call') {
      if (!pos[1] || !pos[2]) { io.err('Usage: railhaus call <chain> <method> [params]\n'); return 2; }
      let params: unknown = [];
      if (pos[3] !== undefined) {
        try { params = JSON.parse(pos[3]); } catch { io.err('params must be a JSON array, for example \'["0x...","latest"]\'\n'); return 2; }
        if (!Array.isArray(params)) { io.err('params must be a JSON array\n'); return 2; }
      }
      const e = client.endpoint(pos[1], { testnet });
      const result = await client.call(pos[1], pos[2], params as unknown[], { testnet });
      print({ chain: { id: e.chain.id, name: e.label }, method: pos[2], result }, () => `${typeof result === 'string' ? result : JSON.stringify(result, null, 2)}\n${typeof result === 'string' && /^0x[0-9a-f]{1,16}$/i.test(result) ? dim(on, `${BigInt(result).toString()} (decimal) · ${e.label}\n`) : ''}`);
      return 0;
    }
    if (cmd === 'usage') {
      if (!key) { io.err(`usage needs a key: set the environment variable RAILHAUS_KEY (get one at ${HOSTS.app}/sign-up)\n`); return 2; }
      const [limits, usage] = await Promise.all([client.limits(), client.usage()]);
      print({ limits, usage }, () => `${paint(on, 'Your key')}\n${pad('tier', 12)}${limits.tier}\n${pad('per second', 12)}${limits.rps}\n${pad('per day', 12)}${limits.daily ?? 'no daily limit'}\n\n${usage.rows.length ? usage.rows.map((r) => `${pad(String(r.day ?? ''), 12)}${pad(String(r.network ?? ''), 10)}${pad(String(r.endpoint ?? ''), 28)}${r.calls ?? 0} calls`).join('\n') : 'No developer API calls counted since the service last started.'}\n${dim(on, `${usage.note} ${HOSTS.app}/dashboard`)}\n`);
      return 0;
    }
    io.err(`Unknown command "${cmd.slice(0, 40)}".\nTry: railhaus --help\n`);
    return 2;
  } catch (e) {
    const msg = e instanceof RailhausError ? e.message : `failed: ${(e as Error)?.message ?? 'error'}`;
    if (json) io.out(`${scrub(JSON.stringify({ error: { code: e instanceof RailhausError ? e.code : 'FAILED', message: msg } }, null, 2))}\n`);
    else io.err(`${scrub(msg)}\n`);
    return e instanceof RailhausError && ['UNKNOWN_CHAIN', 'TESTNET_NOT_ASKED', 'KEY_REQUIRED', 'BAD_KEY'].includes(e.code) ? 2 : 1;
  }
}
