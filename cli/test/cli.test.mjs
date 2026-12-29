// Unit tests of the railhaus command line against the built package (dist/), with a mocked fetch. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run, help, banner, VERSION } from '../dist/main.js';

const KEY = 'hk_live_unit_test_key_0003';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const BIN = fileURLToPath(new URL('../dist/cli.js', import.meta.url));

function mock(route) {
  const calls = [];
  const f = async (url, init = {}) => {
    const c = { url: String(url), headers: Object.fromEntries(new Headers(init.headers).entries()), body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(c);
    const [status, body] = route(c);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  return { f, calls };
}
async function cli(args, { env = {}, fetch } = {}) {
  let out = '', err = '';
  const code = await run(args, { out: (s) => { out += s; }, err: (s) => { err += s; }, env, isTTY: false, client: fetch ? { fetch } : undefined });
  return { code, out, err };
}
const rpc = (result) => mock(() => [200, { jsonrpc: '2.0', id: 1, result }]);

test('--version prints the package version and exits 0', async () => {
  assert.equal(VERSION, pkg.version);
  assert.deepEqual(await cli(['--version']), { code: 0, out: `${pkg.version}\n`, err: '' });
  const r = spawnSync(process.execPath, [BIN, '--version'], { encoding: 'utf8', timeout: 20000 });
  assert.deepEqual([r.status, r.stdout], [0, `${pkg.version}\n`]);
});

test('--help, help and no command: banner, every command and the links, exit 0', async () => {
  for (const args of [['--help'], ['help'], [], ['-h']]) {
    const r = await cli(args);
    assert.equal(r.code, 0);
    assert.equal(r.out, help(false));
  }
  const h = help(false);
  assert.ok(h.startsWith(banner(false)));
  for (const w of ['railhaus chains', 'railhaus endpoint', 'railhaus status', 'railhaus call', 'railhaus usage', '--json', '--version', 'RAILHAUS_KEY', 'https://docs.railhaus.xyz/cli/', 'https://app.railhaus.xyz', 'https://status.railhaus.xyz', 'team@gullylabs.xyz']) assert.ok(h.includes(w), w);
  assert.ok(!/\x1b\[/.test(h), 'no colour codes off a terminal');
  assert.ok(/\x1b\[/.test(help(true)));
  const r = spawnSync(process.execPath, [BIN, '--help'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 0);
});

test('chains: mainnets by default, --testnets adds the labelled test networks, --json', async () => {
  const t = await cli(['chains']);
  assert.equal(t.code, 0);
  assert.match(t.out, /8453\s+base\s+Base\s+mainnet\s+yes/);
  assert.ok(!t.out.includes('7878787'));
  assert.match((await cli(['chains', '--testnets'])).out, /7878787\s+morion-testnet\s+Morion Testnet\s+testnet/);
  const j = JSON.parse((await cli(['chains', '--json'])).out);
  assert.ok(j.chains.every((c) => c.kind === 'mainnet'));
});

test('endpoint: the address; with a key in the environment the key is still never printed', async () => {
  assert.equal((await cli(['endpoint', 'base'])).out.split('\n')[0], 'https://rpc.railhaus.xyz/open/evm/8453');
  const k = await cli(['endpoint', 'base', '--key'], { env: { RAILHAUS_KEY: KEY } });
  assert.equal(k.out.split('\n')[0], 'https://rpc.railhaus.xyz/public/evm/8453');
  assert.ok(k.out.includes('X-ERPC-Secret-Token: $RAILHAUS_KEY'));
  assert.ok(!k.out.includes(KEY));
  const e = JSON.parse((await cli(['endpoint', 'ethereum', '--json'], { env: { RAILHAUS_KEY: KEY } })).out);
  assert.deepEqual([e.url, e.needsKey, e.header.value], ['https://rpc.railhaus.xyz/public/evm/1', true, '$RAILHAUS_KEY']);
  assert.equal((await cli(['endpoint'])).code, 2);
  assert.equal((await cli(['endpoint', 'nope'])).code, 2);
  const t = await cli(['endpoint', 'morion-testnet']);
  assert.equal(t.code, 2);
  assert.match(t.err, /test network/);
  assert.match((await cli(['endpoint', 'morion-testnet', '--testnet'])).out, /network testnet/);
});

test('status: the roster and the feed state', async () => {
  const { f } = mock((c) => c.url.endsWith('/status.json')
    ? [200, { updated: '2026-12-25', chains: [{ name: 'Base', chainId: 8453, kind: 'L2', status: 'beta' }, { name: 'Ink', chainId: 57073, kind: 'L2', status: 'coming-soon' }], features: [], keyless: { chains: [8453] } }]
    : [200, { available: true, generatedAt: '2026-12-25T00:00:00Z' }]);
  const t = await cli(['status'], { fetch: f });
  assert.equal(t.code, 0);
  assert.match(t.out, /8453\s+Base\s+beta/);
  assert.ok(!t.out.includes('Ink'), 'chains that are not served are not listed as served');
  const j = JSON.parse((await cli(['status', '--json'], { fetch: f })).out);
  assert.equal(j.gatewayFeed.available, true);
  const down = await cli(['status'], { fetch: mock(() => [503, {}]).f });
  assert.equal(down.code, 1);
  assert.match(down.err, /503/);
});

test('call: sends the method and params, prints the result; the key rides in the header only', async () => {
  const { f, calls } = rpc('0x47c3bb3');
  const t = await cli(['call', 'base', 'eth_blockNumber'], { fetch: f });
  assert.equal(t.code, 0);
  assert.equal(t.out.split('\n')[0], '0x47c3bb3');
  assert.match(t.out, /75250611 \(decimal\)/);
  assert.deepEqual(calls[0].body, { jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] });
  const k = rpc({ number: '0x1' });
  const j = await cli(['call', 'ethereum', 'eth_getBlockByNumber', '["latest",false]', '--json'], { fetch: k.f, env: { RAILHAUS_KEY: KEY } });
  assert.equal(JSON.parse(j.out).result.number, '0x1');
  assert.deepEqual(k.calls[0].body.params, ['latest', false]);
  assert.equal(k.calls[0].headers['x-erpc-secret-token'], KEY);
  assert.ok(!j.out.includes(KEY));
  assert.equal((await cli(['call', 'base'], { fetch: f })).code, 2);
  assert.equal((await cli(['call', 'base', 'eth_call', 'not-json'], { fetch: f })).code, 2);
  assert.equal((await cli(['call', 'base', 'eth_call', '{"a":1}'], { fetch: f })).code, 2);
  assert.equal((await cli(['call', 'ethereum', 'eth_chainId'], { fetch: f })).code, 2, 'a key-only chain without a key');
  const err = await cli(['call', 'base', 'eth_call', '[{},"latest"]', '--json'], { fetch: mock(() => [200, { jsonrpc: '2.0', id: 1, error: { code: 3, message: 'execution reverted' } }]).f });
  assert.equal(err.code, 1);
  assert.equal(JSON.parse(err.out).error.code, 'RPC');
});

test('a key an upstream echoes back is never printed', async () => {
  const t = await cli(['call', 'base', 'eth_chainId'], { fetch: rpc(`echo ${KEY}`).f, env: { RAILHAUS_KEY: KEY } });
  assert.ok(!t.out.includes(KEY) && !t.err.includes(KEY));
  const e = await cli(['call', 'base', 'eth_chainId'], { fetch: async () => { throw new Error(KEY); }, env: { RAILHAUS_KEY: KEY } });
  assert.equal(e.code, 1);
  assert.ok(!e.err.includes(KEY));
});

test('usage: needs RAILHAUS_KEY; prints limits and rows', async () => {
  const none = await cli(['usage']);
  assert.equal(none.code, 2);
  assert.match(none.err, /RAILHAUS_KEY/);
  const { f, calls } = mock((c) => c.url.endsWith('/v1/limits') ? [200, { status: '1', result: { tier: 'tier-free', rps: 5, burst: 10, daily: 1000, keyless: false, enforced: true, networks: [] } }] : [200, { status: '1', result: { note: 'Counts since this service started.', rows: [{ day: '2026-12-25', network: 'mainnet', endpoint: 'account.balance', calls: 3 }] } }]);
  const t = await cli(['usage'], { fetch: f, env: { RAILHAUS_KEY: KEY } });
  assert.equal(t.code, 0);
  assert.match(t.out, /tier\s+tier-free/);
  assert.match(t.out, /account\.balance\s+3 calls/);
  assert.ok(!t.out.includes(KEY));
  assert.ok(calls.every((c) => c.headers['x-api-key'] === KEY));
  const j = JSON.parse((await cli(['usage', '--json'], { fetch: f, env: { RAILHAUS_KEY: KEY } })).out);
  assert.equal(j.limits.rps, 5);
  const bad = await cli(['usage'], { fetch: mock(() => [401, { status: '0' }]).f, env: { RAILHAUS_KEY: KEY } });
  assert.equal(bad.code, 1);
});

test('unknown commands and options exit 2', async () => {
  assert.equal((await cli(['nope'])).code, 2);
  assert.equal((await cli(['chains', '--nope'])).code, 2);
  assert.equal((await cli(['call', 'base', 'eth_chainId', '--key=abc'])).code, 2, 'a key is never taken as an argument');
});
