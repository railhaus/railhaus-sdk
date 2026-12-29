import { HOSTS } from '@railhaus/sdk';
import { NAME, VERSION } from './server.js';
import { serveStdio } from './stdio.js';
import { TOOLS } from './tools.js';

export const HELP = `${NAME} MCP ${VERSION}: read-only tools for AI agents, over stdio.

Usage
  npx -y @railhaus/mcp            start the server on stdio (your AI app runs this)
  npx -y @railhaus/mcp --version  print the version
  npx -y @railhaus/mcp --help     this text

Tools
${TOOLS.map((t) => `  ${t.name.padEnd(24)}${t.title}`).join('\n')}

Key
  Optional. Set RAILHAUS_KEY in the server environment for every served chain and for railhaus_usage.
  Without it only the no-key chains answer. The key is never printed and never returned by a tool.

Docs  ${HOSTS.docs}/mcp/
Help  team@gullylabs.xyz
`;

/** The command line of the MCP server. Returns the exit code for --version and --help; otherwise serves until closed. */
export async function runMcpCli(argv: string[], io: { out?: (s: string) => void; env?: Record<string, string | undefined> } = {}): Promise<number | void> {
  const out = io.out ?? ((s: string) => { process.stdout.write(s); });
  const env = io.env ?? process.env;
  if (argv.includes('--version') || argv.includes('-v')) { out(`${VERSION}\n`); return 0; }
  if (argv.includes('--help') || argv.includes('-h')) { out(HELP); return 0; }
  const unknown = argv.find((a) => a.startsWith('-'));
  if (unknown) { console.error(`Unknown option ${unknown}. Try --help.`); return 2; }
  await serveStdio({ key: env.RAILHAUS_KEY });
}
