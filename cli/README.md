<!-- org-header: generated; do not edit by hand -->
<a href="https://railhaus.xyz/"><img src="https://raw.githubusercontent.com/railhaus/.github/main/profile/assets/banner-dark.png" alt="Railhaus. One key for every chain we serve." width="100%"></a>

<p align="center"><b>The Railhaus command line: chains, endpoint addresses, status, JSON-RPC calls and your usage.</b></p>
<p align="center"><a href="https://railhaus.xyz/">Website</a> · <a href="https://docs.railhaus.xyz/">Docs</a> · <a href="https://app.railhaus.xyz/">App</a> · <a href="https://status.railhaus.xyz/">Status</a> · <a href="https://t.me/railhaus">Telegram</a> · <a href="https://github.com/railhaus">GitHub</a></p>
<p align="center"><code>railhaus</code> · <code>MIT</code></p>
<!-- /org-header -->
<!-- npm-readme: generated; do not edit by hand -->

## Install

> Not on npm yet, so the npm lines below do not work today. Build it from this repository: `npm ci && npm run build`.

```sh
npm i -g railhaus
```

## Quickstart

```sh
railhaus chains
railhaus endpoint base
railhaus call base eth_blockNumber
railhaus status

# with a key: every served chain, and your limits
export RAILHAUS_KEY=...   # from app.railhaus.xyz, shown once
railhaus call ethereum eth_blockNumber
railhaus usage
```

## What you can do

- List the served chains and print the address of each
- Send a JSON-RPC call to a named chain, without a key on the no-key chains
- Read live status
- Read the limits and usage of your key
- `--json` on every command; a key is never printed

Docs: [docs.railhaus.xyz/cli](https://docs.railhaus.xyz/cli/)

<!-- /npm-readme -->

<details>
<summary>Full reference</summary>

## Commands

| Command | What it does |
|---|---|
| `railhaus chains [--testnets]` | The chains Railhaus serves |
| `railhaus endpoint <chain> [--key] [--testnet]` | The JSON-RPC address of a chain; `--key` prints the address used with a key |
| `railhaus status` | What is served now, and whether the live gateway feed was read |
| `railhaus call <chain> <method> [params]` | One JSON-RPC call; `params` is a JSON array |
| `railhaus usage` | The limits and usage of your key |

Options: `--json` (JSON only), `--testnet` (use Morion Testnet), `--version`, `--help`.

`<chain>` is a chain id (`8453`) or a short name (`base`).

## Key

Set the environment variable `RAILHAUS_KEY`. Without it only the no-key chains answer. The key is never printed: where
it belongs, the output shows `$RAILHAUS_KEY`. A key is never taken as an argument, so it does not end up in shell history.

## Exit codes

`0` done, `1` the call failed, `2` wrong usage (unknown chain, missing key, bad params).

## Licence

MIT

</details>
