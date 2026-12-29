// @railhaus/sdk: a typed client for Railhaus, JSON-RPC for every chain it serves. No dependencies.
// The chain list, the hosts and the address form come from generated.ts (built from the stack registry).
import { CHAINS, HOSTS, PATHS, type ChainRecord } from './generated.js';

export { CHAINS, HOSTS, PATHS };
export type Chain = ChainRecord;

/** The version of this package (checked against package.json by the tests). */
export const VERSION = '0.1.0';

/** A chain id (8453, "8453", 8453n), a short name ("base") or a full name ("Base"). */
export type ChainRef = number | bigint | string;

export type RailhausErrorCode =
  | 'UNKNOWN_CHAIN' | 'TESTNET_NOT_ASKED' | 'KEY_REQUIRED' | 'BAD_KEY' | 'INSECURE_HOST'
  | 'HTTP' | 'RPC' | 'TIMEOUT' | 'NETWORK' | 'BAD_RESPONSE';

export class RailhausError extends Error {
  readonly code: RailhausErrorCode;
  /** HTTP status, when the gateway or the API answered. */
  readonly status?: number;
  /** The JSON-RPC error object or the API's error body, when there was one. */
  readonly data?: unknown;
  constructor(code: RailhausErrorCode, message: string, extra: { status?: number; data?: unknown } = {}) {
    super(message);
    this.name = 'RailhausError';
    this.code = code;
    this.status = extra.status;
    this.data = extra.data;
  }
}

export interface ChainOptions {
  /** Test networks are left out unless you ask for them. */
  testnet?: boolean;
}

export interface EndpointOptions extends ChainOptions {
  /** Your Railhaus key. Without one, only the no-key chains answer (for testing, 25 requests a second per visitor). */
  key?: string;
  /** Another gateway host (tests, a private gateway). A key is only sent over https or to this machine. */
  host?: string;
}

export interface Endpoint {
  /** The JSON-RPC address (HTTPS POST). Never contains the key. */
  url: string;
  /** Headers to send with every call: the key header when a key was given, else empty. */
  headers: Record<string, string>;
  chain: Chain;
  /** true when this is the no-key address. */
  keyless: boolean;
  /** true when the chain is a test network. */
  testnet: boolean;
  /** The chain name, with "(testnet)" on a test network. */
  label: string;
}

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;
const trim = (u: string) => u.replace(/\/+$/, '');

function checkKey(key: unknown): string {
  if (typeof key !== 'string' || !key || /\s/.test(key)) throw new RailhausError('BAD_KEY', 'The Railhaus key must be a string without spaces');
  return key;
}

function checkHost(host: string, withKey: boolean): string {
  const h = trim(host);
  if (!/^https:\/\//i.test(h) && !LOCAL.test(h)) {
    throw new RailhausError('INSECURE_HOST', withKey ? 'A Railhaus key is only sent over https or to a service on this machine' : `Not an https address: ${h}`);
  }
  return h;
}

/** The chains Railhaus serves. Mainnets only, unless `{ testnet: true }` adds the test networks. */
export function chains(opts: ChainOptions = {}): Chain[] {
  return CHAINS.filter((c) => c.kind === 'mainnet' || opts.testnet === true).map((c) => ({ ...c }));
}

/** Finds a served chain by id, short name or full name. A test network needs `{ testnet: true }`. */
export function getChain(ref: ChainRef, opts: ChainOptions = {}): Chain {
  const s = String(ref).trim().toLowerCase();
  const c = CHAINS.find((x) => String(x.id) === s || x.key === s || x.name.toLowerCase() === s);
  if (!c) throw new RailhausError('UNKNOWN_CHAIN', `Railhaus does not serve "${String(ref).slice(0, 40)}". Served: ${CHAINS.filter((x) => x.kind === 'mainnet').map((x) => `${x.key} (${x.id})`).join(', ')}`);
  if (c.kind === 'testnet' && opts.testnet !== true) throw new RailhausError('TESTNET_NOT_ASKED', `${c.name} (${c.id}) is a test network: pass { testnet: true } to use it`);
  return { ...c };
}

/** The JSON-RPC address of a chain and the headers to send. With a key every served chain answers; without one only the no-key chains do. */
export function endpoint(ref: ChainRef, opts: EndpointOptions = {}): Endpoint {
  const chain = getChain(ref, opts);
  const testnet = chain.kind === 'testnet';
  const label = testnet ? `${chain.name.replace(/\s*testnet$/i, '')} (testnet)` : chain.name;
  const host = checkHost(opts.host ?? HOSTS.rpc, opts.key !== undefined);
  if (opts.key !== undefined) {
    const key = checkKey(opts.key);
    return { url: `${host}/${PATHS.keyed}/evm/${chain.id}`, headers: { [PATHS.keyHeader]: key }, chain, keyless: false, testnet, label };
  }
  if (!chain.keyless) throw new RailhausError('KEY_REQUIRED', `${chain.name} (${chain.id}) needs a key. Get a free one at ${HOSTS.app}/sign-up`);
  return { url: `${host}/${PATHS.keyless}/evm/${chain.id}`, headers: {}, chain, keyless: true, testnet, label };
}

/**
 * One URL for libraries that take only a URL (ethers `JsonRpcProvider`, web3.js, hardhat, foundry).
 * Without a key: the no-key address. With a key: the key rides in the query string, so it shows in logs and shell
 * history. Use it on a server only, and prefer `endpoint()` with its headers where the library takes headers.
 */
export function ethersUrl(ref: ChainRef, opts: EndpointOptions = {}): string {
  const e = endpoint(ref, opts);
  return opts.key === undefined ? e.url : `${e.url}?${PATHS.keyQuery}=${encodeURIComponent(opts.key)}`;
}

/** The roster every Railhaus page reads (`status.json`). */
export interface StatusRoster {
  updated: string;
  chains: { name: string; chainId: number; kind: string; status: 'live' | 'beta' | 'syncing' | 'coming-soon'; note?: string }[];
  features: { key: string; name: string; status: string; note?: string }[];
  keyless: { project: string; rpsPerIp: number; chains: number[]; testnets?: number[] };
  [k: string]: unknown;
}

/** The developer API's own state (`/healthz`). */
export interface Health {
  ok: boolean;
  enabled: boolean;
  enforce: boolean;
  networks: { chainId: number; network: string; served: boolean; billing: string }[];
  [k: string]: unknown;
}

/** Gateway-wide live figures (`/api/public/stats`): totals only, nothing per key. */
export interface GatewayStats {
  available: boolean;
  generatedAt?: string;
  [k: string]: unknown;
}

/** What your key may do on the developer API (`/v1/limits`). */
export interface Limits {
  tier: string;
  rps: number;
  burst: number;
  daily: number | null;
  keyless: boolean;
  enforced: boolean;
  networks: { chainId: number; network: string; billing: string; status: string; rps: number; burst: number; daily: number | null }[];
}

/** Calls counted for your key on the developer API since it last started (`/v1/usage`). The console shows the full history. */
export interface Usage {
  note: string;
  rows: { day?: string; network?: string; endpoint?: string; calls?: number; errors?: number; limited?: number; [k: string]: unknown }[];
}

export interface RailhausOptions {
  /** Your Railhaus key. Read it from an environment variable; never ship it in a page or an app. */
  key?: string;
  /** fetch to use (tests, proxies). Default: the global fetch. */
  fetch?: typeof fetch;
  /** Give up after this many milliseconds. Default 15000. */
  timeoutMs?: number;
  /** Other hosts (tests, a private gateway). */
  hosts?: Partial<Record<keyof typeof HOSTS, string>>;
  /** Sent as the user-agent where the runtime allows it. */
  userAgent?: string;
}

export interface CallOptions extends ChainOptions {
  /** JSON-RPC id. Default 1. */
  id?: number | string;
}

/** The Railhaus client: JSON-RPC calls on a named chain, and the read-only account calls the public API offers. */
export class Railhaus {
  readonly #key?: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  readonly #hosts: Record<keyof typeof HOSTS, string>;
  readonly #ua: string;

  constructor(opts: RailhausOptions = {}) {
    this.#key = opts.key === undefined ? undefined : checkKey(opts.key);
    const f = opts.fetch ?? (globalThis as { fetch?: typeof fetch }).fetch;
    if (typeof f !== 'function') throw new RailhausError('NETWORK', 'No fetch in this runtime: pass { fetch }');
    this.#fetch = opts.fetch ? f : f.bind(globalThis);
    this.#timeoutMs = opts.timeoutMs ?? 15000;
    const hosts = { ...HOSTS } as Record<keyof typeof HOSTS, string>;
    for (const [k, v] of Object.entries(opts.hosts ?? {})) if (v) hosts[k as keyof typeof HOSTS] = checkHost(v, this.#key !== undefined);
    this.#hosts = hosts;
    this.#ua = opts.userAgent ?? `railhaus-sdk/${VERSION}`;
  }

  /** true when this client was given a key. The key itself is never readable. */
  get hasKey(): boolean { return this.#key !== undefined; }

  /** The chains Railhaus serves (mainnets, unless `{ testnet: true }`). */
  chains(opts: ChainOptions = {}): Chain[] { return chains(opts); }

  /** The address of a chain and the headers to send, with this client's key when it has one. */
  endpoint(ref: ChainRef, opts: ChainOptions = {}): Endpoint {
    return endpoint(ref, { ...opts, key: this.#key, host: this.#hosts.rpc });
  }

  /** One JSON-RPC call. Returns the `result`; a JSON-RPC error object is thrown as a RailhausError with code RPC. */
  async call<T = unknown>(ref: ChainRef, method: string, params: readonly unknown[] = [], opts: CallOptions = {}): Promise<T> {
    if (typeof method !== 'string' || !/^[a-zA-Z0-9_]+$/.test(method)) throw new RailhausError('BAD_RESPONSE', 'The method name must be letters, digits and underscores');
    const e = this.endpoint(ref, opts);
    const body = JSON.stringify({ jsonrpc: '2.0', id: opts.id ?? 1, method, params }, (_k, v) => (typeof v === 'bigint' ? `0x${v.toString(16)}` : v));
    const j = await this.#send(e.url, { method: 'POST', headers: { 'content-type': 'application/json', ...e.headers }, body }) as { result?: T; error?: { code?: number; message?: string } };
    if (j && typeof j === 'object' && j.error) throw new RailhausError('RPC', this.#scrub(`${method} on ${e.label}: ${j.error.message ?? 'JSON-RPC error'}`), { status: 200, data: j.error });
    if (!j || typeof j !== 'object' || !('result' in j)) throw new RailhausError('BAD_RESPONSE', `${method} on ${e.label}: the answer is not a JSON-RPC result`);
    return j.result as T;
  }

  /** The head block number of a chain. */
  async blockNumber(ref: ChainRef, opts: ChainOptions = {}): Promise<bigint> {
    return BigInt(await this.call<string>(ref, 'eth_blockNumber', [], opts));
  }

  /** The chain id the gateway answers with (a check that the address reaches the chain you named). */
  async chainId(ref: ChainRef, opts: ChainOptions = {}): Promise<number> {
    return Number(BigInt(await this.call<string>(ref, 'eth_chainId', [], opts)));
  }

  /** The roster: served chains, chains in preparation, features and the no-key chains. No key needed. */
  status(): Promise<StatusRoster> { return this.#send(`${this.#hosts.site}/status.json`) as Promise<StatusRoster>; }

  /** Whether the developer API is on. No key needed. */
  health(): Promise<Health> { return this.#send(`${this.#hosts.api}/healthz`) as Promise<Health>; }

  /** Live gateway figures: requests a second, reply times, share answered without error. No key needed. */
  stats(): Promise<GatewayStats> { return this.#send(`${this.#hosts.site}/api/public/stats`) as Promise<GatewayStats>; }

  /** Your tier and limits on the developer API. Needs a key. */
  async limits(): Promise<Limits> { return (await this.#account('/v1/limits')) as Limits; }

  /** Calls counted for your key on the developer API. Needs a key. */
  async usage(): Promise<Usage> { return (await this.#account('/v1/usage')) as Usage; }

  async #account(path: string): Promise<unknown> {
    if (this.#key === undefined) throw new RailhausError('KEY_REQUIRED', `${path} needs a key: new Railhaus({ key: process.env.RAILHAUS_KEY })`);
    const j = await this.#send(`${this.#hosts.api}${path}`, { headers: { [PATHS.apiKeyHeader]: this.#key } }) as { status?: string; result?: unknown };
    if (!j || typeof j !== 'object' || j.status !== '1' || j.result === undefined) throw new RailhausError('BAD_RESPONSE', `${path}: the answer has no result`);
    return j.result;
  }

  #scrub(s: string): string { return this.#key ? s.split(this.#key).join('[key]') : s; }

  async #send(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<unknown> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.#timeoutMs);
    const where = url.split('?')[0];
    let res: Response;
    try {
      res = await this.#fetch(url, { method: init.method ?? 'GET', headers: { accept: 'application/json', 'user-agent': this.#ua, ...(init.headers ?? {}) }, body: init.body, signal: ctl.signal });
    } catch (e) {
      clearTimeout(timer);
      if (ctl.signal.aborted) throw new RailhausError('TIMEOUT', `No answer from ${where} in ${this.#timeoutMs} ms`);
      throw new RailhausError('NETWORK', this.#scrub(`Could not reach ${where}: ${(e as Error)?.message ?? 'network error'}`));
    }
    let text = '';
    try { text = await res.text(); } catch { /* an empty body is handled below */ } finally { clearTimeout(timer); }
    let json: unknown;
    try { json = text ? JSON.parse(text) : undefined; } catch { json = undefined; }
    if (!res.ok) {
      const said = (json as { error?: { message?: string }; message?: string } | undefined);
      const why = res.status === 401 ? 'the key is missing, wrong or revoked' : res.status === 403 ? 'the key may not call from here' : res.status === 404 ? 'this address or chain is not served' : res.status === 429 ? 'over the limit, wait a second and retry' : (said?.error?.message ?? `HTTP ${res.status}`);
      throw new RailhausError('HTTP', this.#scrub(`${where} answered ${res.status}: ${why}`), { status: res.status, data: json });
    }
    if (json === undefined) throw new RailhausError('BAD_RESPONSE', `${where} did not answer with JSON`, { status: res.status });
    return json;
  }
}
