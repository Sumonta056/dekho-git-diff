#!/usr/bin/env node
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    port: { type: 'string' },
    'no-open': { type: 'boolean', default: false },
  },
});

const port = values.port === undefined ? 0 : Number(values.port);
const open = !values['no-open'];

console.log(`dekho-git-diff: not implemented yet (port=${port}, open=${open})`);
