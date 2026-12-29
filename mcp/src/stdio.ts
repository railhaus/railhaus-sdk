import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createRailhausMcp, NAME, VERSION, type RailhausMcpOptions } from './server.js';

/** Runs the Railhaus MCP server on stdio (Claude Desktop, Claude Code, Cursor, VS Code). stdout carries the protocol. */
export async function serveStdio(o: RailhausMcpOptions = {}): Promise<void> {
  const server = createRailhausMcp(o);
  await server.connect(new StdioServerTransport());
  console.error(`${NAME} MCP ${VERSION} ready on stdio${o.key ? ' (with your key)' : ' (no key: only the no-key chains answer)'}`);
}
