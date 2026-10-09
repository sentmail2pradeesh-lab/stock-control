import { runFlows } from './flows.js';
import { LocalStore } from '../src/lib/store.js';
runFlows('browser storage', () => LocalStore());
