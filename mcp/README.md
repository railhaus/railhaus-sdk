<!-- org-header: generated; do not edit by hand -->
<a href="https://railhaus.xyz/"><img src="https://raw.githubusercontent.com/railhaus/.github/main/profile/assets/banner-dark.png" alt="Railhaus. One key for every chain we serve." width="100%"></a>

<p align="center"><b>Railhaus MCP server for AI agents: read-only tools over stdio. Never signs or sends.</b></p>
<p align="center"><a href="https://railhaus.xyz/">Website</a> · <a href="https://docs.railhaus.xyz/">Docs</a> · <a href="https://app.railhaus.xyz/">App</a> · <a href="https://status.railhaus.xyz/">Status</a> · <a href="https://t.me/railhaus">Telegram</a> · <a href="https://github.com/railhaus">GitHub</a></p>
<p align="center"><code>@railhaus/mcp</code> · <code>MIT</code></p>
<!-- /org-header -->
<!-- npm-readme: generated; do not edit by hand -->

## Install

> Not on npm yet, so the npm lines below do not work today. Build it from this repository: `npm ci && npm run build`.

```sh
npx -y @railhaus/mcp
```

## Quickstart

```json
{
  "mcpServers": {
    "railhaus": { "command": "npx", "args": ["-y", "@railhaus/mcp"] }
  }
}
```

A key is optional. Set `RAILHAUS_KEY` in the server's environment, never in the chat.

## What you can do

- List the served chains and give the address of each
- Read head blocks and make read-only calls (`eth_call`, `eth_getBalance`, `eth_getLogs`) on a named chain
- Read live status and gateway figures
- Read the limits and usage of your key
- Every tool is read-only: nothing signs, nothing sends a transaction

Docs: [docs.railhaus.xyz/mcp](https://docs.railhaus.xyz/mcp/)

<!-- /npm-readme -->

<details>
<summary>Full reference</summary>

## Tools

| Tool | What it does |
|---|---|
| `railhaus_chains` | The served chains: id, name, and whether a chain answers without a key |
| `railhaus_endpoint` | The JSON-RPC address of one chain and the header a key goes in (the key itself is never returned) |
| `railhaus_status` | What is served now, and live gateway figures |
| `railhaus_block_number` | The head block of one chain |
| `railhaus_read` | One read-only JSON-RPC call: `eth_call`, `eth_getBalance`, `eth_getCode`, `eth_getLogs`, `eth_getBlockByNumber`, `eth_getTransactionReceipt` and other reads |
| `railhaus_usage` | The limits and usage of your key (needs `RAILHAUS_KEY`) |

Every tool is read-only. No tool signs or sends a transaction, and none takes a private key. Methods that send
(`eth_sendRawTransaction` and similar) are refused before any call is made.

## With a key

Without a key the server reaches the no-key chains only. With one it reaches every served chain:

```json
{
  "mcpServers": {
    "railhaus": {
      "command": "npx",
      "args": ["-y", "@railhaus/mcp"],
      "env": { "RAILHAUS_KEY": "your key" }
    }
  }
}
```

The key stays in the server's environment. It is never printed and never part of a tool result.

## Command line

```sh
npx -y @railhaus/mcp --version   # prints the version and exits
npx -y @railhaus/mcp --help
```

## In your own code

```ts
import { createRailhausMcp } from '@railhaus/mcp'

const server = createRailhausMcp({ key: process.env.RAILHAUS_KEY })
```

The server runs on stdio on your computer. A hosted server is not offered yet.

## Licence

MIT

</details>
