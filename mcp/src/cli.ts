#!/usr/bin/env node
import { runMcpCli } from './cli-main.js';

runMcpCli(process.argv.slice(2)).then((code) => {
  if (typeof code === 'number') process.exitCode = code;
}).catch((e) => {
  console.error('railhaus mcp failed to start:', (e as Error).message);
  process.exit(1);
});
