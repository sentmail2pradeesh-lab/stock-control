import { describe, it, expect, beforeEach } from 'vitest';
import { S, LocalStore, connect, resetMemory } from '../src/lib/store.js';
import { setupBusiness, eraseAll } from '../src/lib/seed.js';
import { exportBackupJson, validateBackup, restoreBackup } from '../src/lib/backup.js';
import { registerGarments } from '../src/lib/domain.js';

beforeEach(async () => {
  localStorage.clear();
  resetMemory();
  S.ready = false;
  S.seen = new Set();
  await connect(LocalStore());
  await new Promise((r) => setTimeout(r, 20));
});

describe('backup and restore', () => {
  it('exports, validates, erases, and restores all data including real EPCs', async () => {
    await setupBusiness(
      { business: 'Effilo', prefix: '0614141', stores: [{ name: 'Anna Nagar', code: 'ANR' }], zonesText: 'Main floor', ownerName: 'Owner' },
      false
    );
    S.config.products.push({ sku: 'TR-OLV-36', name: 'Cargo Trouser', category: 'Trousers', mrp: 199900, colour: 'Olive', size: '36', style: 'TR-OLV', ref: 1 });
    await registerGarments('TR-OLV-36', null, {
      store: 'st_anr',
      kind: 'opening_stock',
      by: 'p1',
      ref: 'OPN-TEST',
      epcs: ['E2801191A5030062159A2B57'],
    }).done;

    const raw = exportBackupJson();
    const { data, summary } = validateBackup(raw);
    expect(summary.business).toBe('Effilo');
    expect(summary.stores).toBe(1);
    expect(summary.products).toBe(1);
    expect(summary.garments).toBe(1);
    expect(summary.movements).toBe(1);

    await eraseAll();
    expect(S.config).toBeNull();
    expect(S.g.size).toBe(0);

    await restoreBackup(data);
    expect(S.config.business).toBe('Effilo');
    expect(S.byEpc.has('E2801191A5030062159A2B57')).toBe(true);
    expect(S.g.size).toBe(1);
    expect(S.ledger.length).toBe(1);
  });

  it('rejects invalid JSON and wrong format', () => {
    expect(() => validateBackup('not json')).toThrow(/not valid JSON/i);
    expect(() => validateBackup('{"hello":"world"}')).toThrow(/Unrecognized backup format/i);
  });
});
