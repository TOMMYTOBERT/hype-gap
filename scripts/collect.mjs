// Runs one collection cycle and exits. Used by the scheduled GitHub Action.
import { runCycle } from '../src/collector.mjs';
import { callsMade } from '../src/cg.mjs';

const board = await runCycle();
const counts = Object.entries(board.groups).map(([k, v]) => `${k}=${v.length}`).join(' ');
console.log(`${board.updatedAt} ok, ${callsMade} API calls, ${counts}`);
