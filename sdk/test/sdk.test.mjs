// Unit tests of @railhaus/sdk against the built package (dist/), with a mocked fetch. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as sdk from '../dist/index.js';
import { railhausTransport } from '../dist/viem.js';

const { Railhaus, RailhausError, chains, getChain, endpoint, ethersUrl, CHAINS, HOSTS, PATHS, VERSION } = sdk;
const KEY = 'hk_live_unit_test_key_0001';
const root = new URL('../../', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

/** A fetch that records calls and answers from a list of [status, body]. */
function mock(...answers) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method, headers: Object.fromEntries(new Headers(init.headers).entries()), body: init.body });
    const [status, body] = answers[Math.min(calls.length - 1, answers.length - 1)];
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { f, calls };
}
const rejects = async (p, code) => { await assert.rejects(p, (e) => e instanceof RailhausError && e.code === code); };

test('VERSION is the package version', () => {
  assert.equal(VERSION, json('sdk/package.json').version);
});


test('chains(): mainnets by default, test networks only when asked', () => {
  assert.ok(chains().length >= 1);
  assert.ok(chains().every((c) => c.kind === 'mainnet'));
  const all = chains({ testnet: true });
  assert.equal(all.length, CHAINS.length);
  assert.ok(all.some((c) => c.kind === 'testnet'));
  chains()[0].name = 'changed';
  assert.notEqual(CHAINS[0].name, 'changed');
});

test('getChain(): by id, short name and full name; unknown and unasked testnet are refused', () => {
  assert.equal(getChain(8453).key, 'base');
  assert.equal(getChain('8453').id, 8453);
  assert.equal(getChain(8453n).id, 8453);
  assert.equal(getChain('BASE').id, 8453);
  assert.equal(getChain('Arbitrum One').id, 42161);
  assert.throws(() => getChain('nope'), (e) => e.code === 'UNKNOWN_CHAIN');
  assert.throws(() => getChain(485590), (e) => e.code === 'UNKNOWN_CHAIN');
  assert.throws(() => getChain(7878787), (e) => e.code === 'TESTNET_NOT_ASKED');
  assert.equal(getChain(7878787, { testnet: true }).kind, 'testnet');
});

test('endpoint(): no-key address, keyed address with the key in a header, never in the URL', () => {
  const open = endpoint('base');
  assert.deepEqual([open.url, open.headers, open.keyless, open.testnet, open.label], ['https://rpc.railhaus.xyz/open/evm/8453', {}, true, false, 'Base']);
  const keyed = endpoint('base', { key: KEY });
  assert.equal(keyed.url, 'https://rpc.railhaus.xyz/public/evm/8453');
  assert.deepEqual(keyed.headers, { 'X-ERPC-Secret-Token': KEY });
  assert.ok(!keyed.url.includes(KEY));
  assert.throws(() => endpoint('ethereum'), (e) => e.code === 'KEY_REQUIRED');
  assert.equal(endpoint('ethereum', { key: KEY }).url, 'https://rpc.railhaus.xyz/public/evm/1');
  const t = endpoint('morion-testnet', { testnet: true });
  assert.deepEqual([t.testnet, t.label, t.url], [true, 'Morion (testnet)', 'https://rpc.railhaus.xyz/open/evm/7878787']);
  assert.throws(() => endpoint('base', { key: '' }), (e) => e.code === 'BAD_KEY');
  assert.throws(() => endpoint('base', { key: 'a b' }), (e) => e.code === 'BAD_KEY');
  assert.throws(() => endpoint('base', { key: KEY, host: 'http://example.com' }), (e) => e.code === 'INSECURE_HOST');
  assert.equal(endpoint('base', { key: KEY, host: 'http://127.0.0.1:4000/' }).url, 'http://127.0.0.1:4000/public/evm/8453');
});

test('ethersUrl(): the no-key URL, or the key in the query string', () => {
  assert.equal(ethersUrl('bnb'), 'https://rpc.railhaus.xyz/open/evm/56');
  assert.equal(ethersUrl('ethereum', { key: KEY }), `https://rpc.railhaus.xyz/public/evm/1?secret=${KEY}`);
  assert.throws(() => ethersUrl('ethereum'), (e) => e.code === 'KEY_REQUIRED');
});

test('call(): posts JSON-RPC to the chain and returns the result', async () => {
  const { f, calls } = mock([200, { jsonrpc: '2.0', id: 1, result: '0x10' }]);
  const rh = new Railhaus({ fetch: f });
  assert.equal(rh.hasKey, false);
  assert.equal(await rh.call('base', 'eth_blockNumber'), '0x10');
  assert.equal(calls[0].url, 'https://rpc.railhaus.xyz/open/evm/8453');
  assert.equal(calls[0].method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].body), { jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] });
  assert.equal(calls[0].headers['x-erpc-secret-token'], undefined);
  assert.match(calls[0].headers['user-agent'], /^railhaus-sdk\//);
});

test('call(): with a key the keyed address and the header are used; bigint params become hex', async () => {
  const { f, calls } = mock([200, { jsonrpc: '2.0', id: 7, result: '0x1' }]);
  const rh = new Railhaus({ key: KEY, fetch: f });
  assert.equal(rh.hasKey, true);
  await rh.call(1, 'eth_getBlockByNumber', [255n, false], { id: 7 });
  assert.equal(calls[0].url, 'https://rpc.railhaus.xyz/public/evm/1');
  assert.equal(calls[0].headers['x-erpc-secret-token'], KEY);
  assert.deepEqual(JSON.parse(calls[0].body).params, ['0xff', false]);
  assert.ok(!JSON.stringify(rh).includes(KEY), 'the key is not readable on the client');
});

test('call(): JSON-RPC errors, HTTP errors, bad answers, bad method names', async () => {
  await rejects(new Railhaus({ fetch: mock([200, { jsonrpc: '2.0', id: 1, error: { code: 3, message: 'execution reverted' } }]).f }).call('base', 'eth_call', [{}, 'latest']), 'RPC');
  for (const s of [401, 403, 404, 429, 500]) {
    await assert.rejects(new Railhaus({ fetch: mock([s, { error: { message: 'x' } }]).f }).call('base', 'eth_chainId'), (e) => e.code === 'HTTP' && e.status === s);
  }
  await rejects(new Railhaus({ fetch: mock([200, 'not json']).f }).call('base', 'eth_chainId'), 'BAD_RESPONSE');
  await rejects(new Railhaus({ fetch: mock([200, { jsonrpc: '2.0', id: 1 }]).f }).call('base', 'eth_chainId'), 'BAD_RESPONSE');
  await rejects(new Railhaus({ fetch: mock([200, {}]).f }).call('base', 'eth chainId'), 'BAD_RESPONSE');
  await rejects(new Railhaus({ fetch: mock([200, {}]).f }).call('ethereum', 'eth_chainId'), 'KEY_REQUIRED');
  await rejects(new Railhaus({ fetch: mock([200, {}]).f }).call(7878787, 'eth_chainId'), 'TESTNET_NOT_ASKED');
});

test('errors never carry the key', async () => {
  const f = async () => { throw new Error(`connect failed for ${KEY}`); };
  await assert.rejects(new Railhaus({ key: KEY, fetch: f }).call('base', 'eth_chainId'), (e) => e.code === 'NETWORK' && !e.message.includes(KEY) && e.message.includes('[key]'));
  const g = mock([200, { jsonrpc: '2.0', id: 1, error: { code: 1, message: `bad ${KEY}` } }]).f;
  await assert.rejects(new Railhaus({ key: KEY, fetch: g }).call('base', 'eth_chainId'), (e) => e.code === 'RPC' && !e.message.includes(KEY));
});

test('timeout: a call that does not answer is given up', async () => {
  const f = (_u, init) => new Promise((_res, rej) => { init.signal.addEventListener('abort', () => rej(new Error('aborted'))); });
  await rejects(new Railhaus({ fetch: f, timeoutMs: 20 }).call('base', 'eth_chainId'), 'TIMEOUT');
});

test('blockNumber() and chainId()', async () => {
  assert.equal(await new Railhaus({ fetch: mock([200, { jsonrpc: '2.0', id: 1, result: '0x47c3bb3' }]).f }).blockNumber('base'), 75250611n);
  assert.equal(await new Railhaus({ fetch: mock([200, { jsonrpc: '2.0', id: 1, result: '0x2105' }]).f }).chainId('base'), 8453);
  const { f, calls } = mock([200, { jsonrpc: '2.0', id: 1, result: '0x1' }]);
  await new Railhaus({ fetch: f }).blockNumber('morion-testnet', { testnet: true });
  assert.equal(calls[0].url, 'https://rpc.railhaus.xyz/open/evm/7878787');
});

test('status(), health(), stats(): public reads, no key sent', async () => {
  const { f, calls } = mock([200, { updated: '2026-12-25', chains: [], features: [], keyless: { project: 'p', rpsPerIp: 25, chains: [] } }], [200, { ok: true, enabled: true, enforce: true, networks: [] }], [200, { available: true, generatedAt: 'now' }]);
  const rh = new Railhaus({ key: KEY, fetch: f });
  assert.equal((await rh.status()).updated, '2026-12-25');
  assert.equal((await rh.health()).ok, true);
  assert.equal((await rh.stats()).available, true);
  assert.deepEqual(calls.map((c) => c.url), ['https://railhaus.xyz/status.json', 'https://api.railhaus.xyz/healthz', 'https://railhaus.xyz/api/public/stats']);
  for (const c of calls) assert.ok(!JSON.stringify(c).includes(KEY), 'public reads do not carry the key');
});

test('limits() and usage(): need a key, send it in X-API-Key, return the result', async () => {
  await rejects(new Railhaus({ fetch: mock([200, {}]).f }).limits(), 'KEY_REQUIRED');
  await rejects(new Railhaus({ fetch: mock([200, {}]).f }).usage(), 'KEY_REQUIRED');
  const { f, calls } = mock([200, { status: '1', message: 'OK', result: { tier: 'tier-free', rps: 5, burst: 10, daily: null, keyless: false, enforced: true, networks: [] } }], [200, { status: '1', message: 'OK', result: { note: 'n', rows: [] } }]);
  const rh = new Railhaus({ key: KEY, fetch: f });
  assert.equal((await rh.limits()).tier, 'tier-free');
  assert.deepEqual((await rh.usage()).rows, []);
  assert.deepEqual(calls.map((c) => c.url), ['https://api.railhaus.xyz/v1/limits', 'https://api.railhaus.xyz/v1/usage']);
  assert.equal(calls[0].headers['x-api-key'], KEY);
  await assert.rejects(new Railhaus({ key: KEY, fetch: mock([401, { status: '0', message: 'NOTOK', error: { code: 'INVALID_KEY' } }]).f }).limits(), (e) => e.code === 'HTTP' && e.status === 401);
  await rejects(new Railhaus({ key: KEY, fetch: mock([200, { status: '0' }]).f }).usage(), 'BAD_RESPONSE');
});

test('hosts can be replaced, but a key never goes to a plain http host', () => {
  assert.throws(() => new Railhaus({ key: KEY, hosts: { api: 'http://example.com' } }), (e) => e.code === 'INSECURE_HOST');
  assert.throws(() => new Railhaus({ key: 'a b' }), (e) => e.code === 'BAD_KEY');
  assert.ok(new Railhaus({ key: KEY, hosts: { api: 'http://localhost:8080' } }));
});

test('viem transport: the address of the chain, the key in a header', async () => {
  const seen = [];
  const fetchFn = async (url, init) => { seen.push({ url: String(url?.url ?? url), headers: Object.fromEntries(new Headers(init?.headers ?? url?.headers).entries()) }); return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x2105' }), { headers: { 'content-type': 'application/json' } }); };
  const t = railhausTransport('base', { key: KEY, http: { fetchFn, fetchOptions: { headers: { 'x-app': 'demo' } } } })({ retryCount: 0 });
  assert.equal(t.value.url, 'https://rpc.railhaus.xyz/public/evm/8453');
  assert.equal(await t.request({ method: 'eth_chainId' }), '0x2105');
  assert.equal(seen[0].headers['x-erpc-secret-token'], KEY);
  assert.equal(seen[0].headers['x-app'], 'demo');
  const open = railhausTransport('base')({ retryCount: 0 });
  assert.equal(open.value.url, 'https://rpc.railhaus.xyz/open/evm/8453');
  assert.throws(() => railhausTransport('ethereum'), (e) => e.code === 'KEY_REQUIRED');
});

test('the CommonJS build exports the same names', () => {
  const cjs = createRequire(import.meta.url)('../dist/index.cjs');
  assert.deepEqual(Object.keys(cjs).sort(), Object.keys(sdk).sort());
  assert.equal(cjs.endpoint('base').url, 'https://rpc.railhaus.xyz/open/evm/8453');
});
