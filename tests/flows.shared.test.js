import { runFlows, fakeDb } from './flows.js';
import { ClaudeStore } from '../src/lib/store.js';
runFlows('shared database with network delay', () => ClaudeStore(fakeDb()), 120);
