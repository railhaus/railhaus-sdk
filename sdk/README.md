<!-- org-header: generated; do not edit by hand -->
<a href="https://railhaus.xyz/"><img src="https://raw.githubusercontent.com/railhaus/.github/main/profile/assets/banner-dark.png" alt="Railhaus. One key for every chain we serve." width="100%"></a>

<p align="center"><b>A typed client for Railhaus: endpoint addresses, a viem transport, an ethers URL and read-only account calls.</b></p>
<p align="center"><a href="https://railhaus.xyz/">Website</a> · <a href="https://docs.railhaus.xyz/">Docs</a> · <a href="https://app.railhaus.xyz/">App</a> · <a href="https://status.railhaus.xyz/">Status</a> · <a href="https://t.me/railhaus">Telegram</a> · <a href="https://github.com/railhaus">GitHub</a></p>
<p align="center"><code>@railhaus/sdk</code> · <code>MIT</code></p>
<!-- /org-header -->
<!-- npm-readme: generated; do not edit by hand -->

## Install

> Not on npm yet, so the npm lines below do not work today. Build it from this repository: `npm ci && npm run build`.

```sh
npm i @railhaus/sdk
```

## Quickstart

```ts
import { Railhaus, endpoint } from '@railhaus/sdk'

// no key: the chains that answer without one (25 requests a second per visitor)
console.log(endpoint('base').url)

// with a key: every served chain, the key in a header
const rh = new Railhaus({ key: process.env.RAILHAUS_KEY })
console.log(await rh.blockNumber('ethereum'))
```

## What you can do

- The address of every served chain, by chain id or name
- Calls without a key on the no-key chains, for testing
- A viem transport (`@railhaus/sdk/viem`) and a URL for ethers
- Status, health, live gateway figures, and the limits and usage of your key
- No dependencies; runs in Node 18+, Bun, Deno and edge runtimes

### Coming soon

- Archive and trace methods
- Solana

Docs: [docs.railhaus.xyz/sdk](https://docs.railhaus.xyz/sdk/)

<!-- /npm-readme -->

<details>
<summary>Full reference</summary>

## Chains

```ts
import { chains, getChain } from '@railhaus/sdk'

chains()                    // mainnets
chains({ testnet: true })   // mainnets and test networks, each with kind: 'testnet'
getChain('base')            // by short name, chain id (8453) or full name
```

The chain list is built from the Railhaus registry when the package is built. A test network (Morion Testnet) is
left out unless you pass `{ testnet: true }`.

## Endpoints

```ts
import { endpoint, ethersUrl } from '@railhaus/sdk'

endpoint('base')                                  // { url, headers: {}, keyless: true, ... }
endpoint('ethereum', { key: process.env.RAILHAUS_KEY })
// { url: 'https://rpc.railhaus.xyz/public/evm/1', headers: { 'X-ERPC-Secret-Token': '...' }, ... }
```

- Without a key only the no-key chains answer (25 requests a second per visitor, for testing). A chain that needs a
  key throws `RailhausError` with code `KEY_REQUIRED`.
- The key is sent in a header and never appears in `url`. Keep it on a server.
- HTTPS only. WebSocket endpoints are not served yet.

## viem

```ts
import { createPublicClient } from 'viem'
import { railhausTransport } from '@railhaus/sdk/viem'

const client = createPublicClient({ transport: railhausTransport('base', { key: process.env.RAILHAUS_KEY }) })
console.log(await client.getBlockNumber())
```

`railhausTransport(chain, { key, testnet, http })`: `http` is passed to viem's `http()` (batch, retryCount, timeout).

## ethers

```ts
import { FetchRequest, JsonRpcProvider } from 'ethers'
import { endpoint, ethersUrl } from '@railhaus/sdk'

// the key in a header (preferred)
const e = endpoint('base', { key: process.env.RAILHAUS_KEY })
const req = new FetchRequest(e.url)
for (const [k, v] of Object.entries(e.headers)) req.setHeader(k, v)
const provider = new JsonRpcProvider(req)

// or one URL, for tools that take only a URL
new JsonRpcProvider(ethersUrl('base'))                                   // no key
new JsonRpcProvider(ethersUrl('base', { key: process.env.RAILHAUS_KEY })) // key in the query string
```

With a key, `ethersUrl` puts the key in the query string, so it shows in logs and shell history. Use it on a server only.

## Client

```ts
const rh = new Railhaus({ key: process.env.RAILHAUS_KEY })

await rh.call('base', 'eth_getBalance', ['0x...', 'latest'])  // any JSON-RPC method; returns the result
await rh.blockNumber('base')   // bigint
await rh.chainId('base')       // number
await rh.status()              // the roster: served chains, features, no-key chains (no key needed)
await rh.health()              // the developer API's own state (no key needed)
await rh.stats()               // live gateway figures (no key needed)
await rh.limits()              // your tier and limits on the developer API (key)
await rh.usage()               // calls counted for your key on the developer API (key)
```

Options: `key`, `fetch`, `timeoutMs` (default 15000), `hosts`, `userAgent`.

## Errors

Every failure is a `RailhausError` with a `code`: `UNKNOWN_CHAIN`, `TESTNET_NOT_ASKED`, `KEY_REQUIRED`, `BAD_KEY`,
`INSECURE_HOST`, `HTTP` (with `status`: 401 key missing or wrong, 404 not served, 429 over the limit), `RPC` (the
chain's own JSON-RPC error in `data`), `TIMEOUT`, `NETWORK`, `BAD_RESPONSE`. Messages never contain your key.

## Licence

MIT

</details>
