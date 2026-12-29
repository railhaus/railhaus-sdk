#!/usr/bin/env node
import { run } from './main.js';

run(process.argv.slice(2), {
  out: (s) => { process.stdout.write(s); },
  err: (s) => { process.stderr.write(s); },
  env: process.env,
  isTTY: process.stdout.isTTY === true,
}).then((code) => { process.exitCode = code; }).catch(() => { process.stderr.write('railhaus failed\n'); process.exitCode = 1; });
