import { S, putMany, rebuildGarments, notify } from './store.js';
import { eraseAll } from './seed.js';

export const BACKUP_FORMAT = 'rfid-stock-control-backup';
export const BACKUP_VERSION = 1;

export function buildBackup() {
  if (!S.config) throw new Error('No store data to back up yet.');
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    business: S.config.business || '',
    app: { config: JSON.parse(JSON.stringify(S.config)) },
    garments: JSON.parse(JSON.stringify(S.chunks || {})),
    ledger: JSON.parse(JSON.stringify(S.ledgerChunks || {})),
    counts: JSON.parse(JSON.stringify(S.counts || {})),
    inbound: JSON.parse(JSON.stringify(S.inbound || {})),
    approvals: JSON.parse(JSON.stringify(S.approvals || {})),
  };
}

export const exportBackupJson = () => JSON.stringify(buildBackup(), null, 2);

export function backupFilename() {
  const slug = String(S.config?.business || 'store').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';
  const day = new Date().toISOString().slice(0, 10);
  return `rfid-backup-${slug}-${day}.json`;
}

export function validateBackup(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (!data || data.format !== BACKUP_FORMAT || data.version !== BACKUP_VERSION) {
    throw new Error('Unrecognized backup format. Choose a JSON file exported from this app.');
  }
  if (!data.app?.config || !Array.isArray(data.app.config.stores) || !Array.isArray(data.app.config.products)) {
    throw new Error('Backup is missing store or product configuration.');
  }
  const garmentCount = Object.values(data.garments || {}).reduce((a, arr) => a + (Array.isArray(arr) ? arr.length : 0), 0);
  const ledgerCount = Object.values(data.ledger || {}).reduce((a, arr) => a + (Array.isArray(arr) ? arr.length : 0), 0);
  return {
    data,
    summary: {
      business: data.app.config.business || data.business || 'Store',
      exportedAt: data.exportedAt || null,
      stores: data.app.config.stores.length,
      products: data.app.config.products.length,
      garments: garmentCount,
      counts: Object.keys(data.counts || {}).length,
      movements: ledgerCount,
    },
  };
}

/** Replaces current data (in memory and storage/Supabase) with a validated backup object. */
export async function restoreBackup(data) {
  await eraseAll();

  const pairs = [['app/config', data.app.config]];
  const garments = data.garments || {};
  const ledger = data.ledger || {};
  const counts = data.counts || {};
  const inbound = data.inbound || {};
  const approvals = data.approvals || {};

  S.config = data.app.config;
  S.chunks = {};
  for (const [k, items] of Object.entries(garments)) {
    const arr = Array.isArray(items) ? items : [];
    S.chunks[k] = arr;
    pairs.push([`garments/${k}`, { items: arr }]);
  }
  S.ledgerChunks = {};
  for (const [k, items] of Object.entries(ledger)) {
    const arr = Array.isArray(items) ? items : [];
    S.ledgerChunks[k] = arr;
    pairs.push([`ledger/${k}`, { items: arr }]);
  }
  S.counts = {};
  for (const [id, doc] of Object.entries(counts)) {
    S.counts[id] = doc;
    pairs.push([`counts/${id}`, doc]);
  }
  S.inbound = {};
  for (const [id, doc] of Object.entries(inbound)) {
    S.inbound[id] = doc;
    pairs.push([`inbound/${id}`, doc]);
  }
  S.approvals = {};
  for (const [id, doc] of Object.entries(approvals)) {
    S.approvals[id] = doc;
    pairs.push([`approvals/${id}`, doc]);
  }

  rebuildGarments();
  S.ledger = Object.keys(S.ledgerChunks).sort((a, b) => +a.slice(1) - +b.slice(1)).flatMap((k) => S.ledgerChunks[k]);
  notify();

  await putMany(pairs);
}
