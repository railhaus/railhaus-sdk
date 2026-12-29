// Unit tests of @railhaus/mcp against the built package (dist/), with a mocked fetch. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createRailhausMcp, makeCtx, runTool, runMcpCli, TOOLS, READ_METHODS, VERSION, HELP, INSTRUCTIONS } from '../dist/index.js';

const KEY = 'hk_live_unit_test_key_0002';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tool = (n) => TOOLS.find((t) => t.name === n);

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
const rpc = (result) => mock((c) => [200, { jsonrpc: '2.0', id: 1, result: typeof result === 'function' ? result(c) : result }]);
const data = (r) => JSON.parse(r.content[0].text);

test('the version is the package version; --version and --help exit 0 and start nothing', async () => {
  assert.equal(VERSION, pkg.version);
  let out = '';
  assert.equal(await runMcpCli(['--version'], { out: (s) => { out += s; }, env: {} }), 0);
  assert.equal(out, `${pkg.version}\n`);
  out = '';
  assert.equal(await runMcpCli(['--help'], { out: (s) => { out += s; }, env: {} }), 0);
  assert.equal(out, HELP);
  for (const t of TOOLS) assert.ok(HELP.includes(t.name));
  assert.equal(await runMcpCli(['--nope'], { out: () => {}, env: {} }), 2);
});

test('the bin prints the version and exits', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../dist/cli.js', import.meta.url)), '--version'], { encoding: 'utf8', timeout: 20000 });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, `${pkg.version}\n`);
});

test('type declarations ship with the package', () => {
  assert.ok(existsSync(new URL('../dist/index.d.ts', import.meta.url)));
  assert.equal(pkg.types, './dist/index.d.ts');
});

test('every tool is read-only: nothing that sends or signs is reachable', () => {
  assert.deepEqual(TOOLS.map((t) => t.name), ['railhaus_chains', 'railhaus_endpoint', 'railhaus_status', 'railhaus_block_number', 'railhaus_read', 'railhaus_usage']);
  for (const m of READ_METHODS) assert.ok(!/send|sign|submit|personal_|admin_|debug_|miner_|engine_|subscribe/i.test(m), m);
  assert.match(INSTRUCTIONS, /never ask the user to paste it/i);
});

test('railhaus_chains: mainnets by default, testnets only when asked', async () => {
  const ctx = makeCtx({ fetch: rpc('0x1').f });
  const main = data(await runTool(ctx, tool('railhaus_chains'), {})).data.chains;
  assert.ok(main.length > 0 && main.every((c) => c.kind === 'mainnet'));
  const all = data(await runTool(ctx, tool('railhaus_chains'), { testnets: true })).data.chains;
  assert.ok(all.some((c) => c.kind === 'testnet'));
});

test('railhaus_endpoint: addresses and the header name, never the key', async () => {
  const ctx = makeCtx({ key: KEY, fetch: rpc('0x1').f });
  const open = data(await runTool(ctx, tool('railhaus_endpoint'), { chain: 'base' })).data;
  assert.deepEqual([open.url, open.needsKey, open.header], ['https://rpc.railhaus.xyz/open/evm/8453', false, null]);
  const keyed = await runTool(ctx, tool('railhaus_endpoint'), { chain: 'base', withKey: true });
  assert.deepEqual(data(keyed).data.header, { name: 'X-ERPC-Secret-Token', value: '$RAILHAUS_KEY' });
  assert.equal(data(keyed).data.url, 'https://rpc.railhaus.xyz/public/evm/8453');
  assert.ok(!keyed.content[0].text.includes(KEY));
  const eth = data(await runTool(ctx, tool('railhaus_endpoint'), { chain: 1 })).data;
  assert.deepEqual([eth.url, eth.needsKey, eth.noKeyUrl], ['https://rpc.railhaus.xyz/public/evm/1', true, null]);
  const t = await runTool(ctx, tool('railhaus_endpoint'), { chain: 7878787 });
  assert.equal(t.isError, true);
  assert.equal(data(t).error.code, 'testnet_not_asked');
  assert.equal(data(await runTool(ctx, tool('railhaus_endpoint'), { chain: 7878787, testnet: true })).data.chain.name, 'Morion (testnet)');
});

test('railhaus_status: the roster and the live feed', async () => {
  const { f } = mock((c) => c.url.endsWith('/status.json')
    ? [200, { updated: '2026-12-25', chains: [{ name: 'Base', chainId: 8453, kind: 'L2', status: 'beta', note: 'x' }], features: [{ key: 'keys', name: 'API keys', status: 'live' }], keyless: { project: 'p', rpsPerIp: 25, chains: [8453] } }]
    : [200, { available: true, generatedAt: '2026-12-25T00:00:00Z', rps: [{ t: 1, v: 2 }] }]);
  const d = data(await runTool(makeCtx({ fetch: f }), tool('railhaus_status'), {})).data;
  assert.deepEqual(d.chains, [{ chainId: 8453, name: 'Base', status: 'beta' }]);
  assert.equal(d.gateway.generatedAt, '2026-12-25T00:00:00Z');
  assert.equal(d.gateway.rps, undefined, 'series are left out');
  const down = mock((c) => c.url.endsWith('/status.json') ? [200, { updated: 'd', chains: [], features: [], keyless: { chains: [] } }] : [502, {}]);
  assert.equal(data(await runTool(makeCtx({ fetch: down.f }), tool('railhaus_status'), {})).data.gateway, 'not read');
  const bad = await runTool(makeCtx({ fetch: mock(() => [500, {}]).f }), tool('railhaus_status'), {});
  assert.equal(bad.isError, true);
});

test('railhaus_block_number', async () => {
  const { f, calls } = rpc('0x47c3bb3');
  const d = data(await runTool(makeCtx({ fetch: f }), tool('railhaus_block_number'), { chain: 'base' })).data;
  assert.deepEqual([d.blockNumber, d.hex, d.usedKey], ['75250611', '0x47c3bb3', false]);
  assert.equal(calls[0].url, 'https://rpc.railhaus.xyz/open/evm/8453');
});

test('railhaus_read: an allowed read goes out; a send is refused before any call', async () => {
  const { f, calls } = rpc('0x01');
  const ctx = makeCtx({ key: KEY, fetch: f });
  const ok = await runTool(ctx, tool('railhaus_read'), { chain: 'ethereum', method: 'eth_call', params: [{ to: '0x0000000000000000000000000000000000000001', data: '0x' }, 'latest'] });
  assert.equal(data(ok).data.result, '0x01');
  assert.equal(calls[0].url, 'https://rpc.railhaus.xyz/public/evm/1');
  assert.equal(calls[0].headers['x-erpc-secret-token'], KEY);
  assert.ok(!ok.content[0].text.includes(KEY));
  for (const method of ['eth_sendRawTransaction', 'eth_sendTransaction', 'eth_sign', 'personal_sign', 'debug_traceTransaction']) {
    const r = await runTool(ctx, tool('railhaus_read'), { chain: 'base', method, params: [] });
    assert.equal(r.isError, true, method);
    assert.equal(data(r).error.code, 'bad_input');
  }
  assert.equal(calls.length, 1, 'refused methods never reach the gateway');
  const extra = await runTool(ctx, tool('railhaus_read'), { chain: 'base', method: 'eth_chainId', key: 'x' });
  assert.equal(extra.isError, true, 'unknown inputs are refused');
  const noKey = await runTool(makeCtx({ fetch: f }), tool('railhaus_read'), { chain: 'ethereum', method: 'eth_chainId' });
  assert.equal(data(noKey).error.code, 'key_required');
});

test('railhaus_read: a key echoed by an upstream is removed; long results are capped', async () => {
  const echo = await runTool(makeCtx({ key: KEY, fetch: rpc(`seen ${KEY}`).f }), tool('railhaus_read'), { chain: 'base', method: 'eth_chainId' });
  assert.ok(!echo.content[0].text.includes(KEY));
  const long = await runTool(makeCtx({ fetch: rpc('0x' + 'ab'.repeat(5000)).f, maxResultChars: 2000 }), tool('railhaus_read'), { chain: 'base', method: 'eth_getCode', params: ['0x0000000000000000000000000000000000000001', 'latest'] });
  assert.equal(JSON.parse(long.content[0].text).truncated, true);
});

test('railhaus_usage: needs a key; with one returns limits and usage without the key', async () => {
  const none = await runTool(makeCtx({ fetch: rpc('0x1').f }), tool('railhaus_usage'), {});
  assert.equal(none.isError, true);
  assert.equal(data(none).error.code, 'key_required');
  const { f, calls } = mock((c) => c.url.endsWith('/v1/limits') ? [200, { status: '1', result: { tier: 'tier-free', rps: 5, burst: 10, daily: null, keyless: false, enforced: true, networks: [] } }] : [200, { status: '1', result: { note: 'n', rows: [] } }]);
  const r = await runTool(makeCtx({ key: KEY, fetch: f }), tool('railhaus_usage'), {});
  assert.equal(data(r).data.limits.tier, 'tier-free');
  assert.ok(calls.every((c) => c.headers['x-api-key'] === KEY));
  assert.ok(!r.content[0].text.includes(KEY));
});

test('over the MCP protocol: tools are listed read-only and a call answers', async () => {
  const server = createRailhausMcp({ fetch: rpc('0x2105').f });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), TOOLS.map((t) => t.name).sort());
  for (const t of tools) assert.equal(t.annotations?.readOnlyHint, true, t.name);
  assert.equal(client.getServerVersion().version, pkg.version);
  const r = await client.callTool({ name: 'railhaus_read', arguments: { chain: 'base', method: 'eth_chainId' } });
  assert.equal(JSON.parse(r.content[0].text).data.result, '0x2105');
  const bad = await client.callTool({ name: 'railhaus_read', arguments: { chain: 'base', method: 'eth_sendRawTransaction', params: ['0x00'] } });
  assert.equal(bad.isError, true);
  await client.close();
});
