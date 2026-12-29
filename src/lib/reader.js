import { Capacitor, registerPlugin } from '@capacitor/core';
import { simZoneTags } from './count.js';
import { normEpc, rnd } from './utils.js';

/**
 * Native bridge implemented in Android (`RfidReaderPlugin.java`).
 * Keep the method names and event payloads identical when wiring the vendor SDK.
 */
export const NativeRfid = registerPlugin('RfidReader');

export const POWER_DBM = {
  test: 20,
  normal: 26,
  high: 30,
};

export const isNativePlatform = () => {
  try {
    return typeof Capacitor.isNativePlatform === 'function' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

/** Maps UHF RSSI (either signed dBm -85..-35, or raw 0..255 from reader.jar) to 0-9. */
export function rssiToLevel(rssi, rssiRaw) {
  if (typeof rssi === 'number' && !Number.isNaN(rssi) && rssi < 0) {
    return Math.max(1, Math.min(9, Math.round(((rssi + 85) / 50) * 8) + 1));
  }
  if (typeof rssiRaw === 'number' && !Number.isNaN(rssiRaw) && rssiRaw > 0) {
    return Math.max(1, Math.min(9, Math.round((Math.min(255, rssiRaw) / 255) * 8) + 1));
  }
  return 0;
}

export function normalizeTagRead(raw) {
  const input = typeof raw === 'string' ? { epc: raw } : raw || {};
  const e = normEpc(input.epc ?? input.e ?? '');
  if (!e) return null;
  const c = Number(input.count ?? input.c ?? 1);
  const rssi = typeof input.rssi === 'number' ? input.rssi : undefined;
  const rssiRaw = typeof input.rssiRaw === 'number' ? input.rssiRaw : undefined;
  return { e, c: Number.isFinite(c) && c > 0 ? c : 1, rssi, rssiRaw };
}

/**
 * Returns live reader status.
 * On Android before the vendor SDK is wired, `ready` is `false` and the app falls back cleanly.
 */
export async function getReaderInfo() {
  if (!isNativePlatform()) {
    return {
      mode: 'sim',
      ready: false,
      sdkWired: false,
      model: 'Simulated reader',
      message: 'Running in browser. Use the real handheld APK or paste EPC reads below.',
    };
  }
  try {
    const info = await NativeRfid.getInfo();
    return {
      mode: info?.ready ? 'native' : 'native-stub',
      ready: !!info?.ready,
      sdkWired: !!info?.sdkWired,
      model: info?.model || 'Android UHF handheld',
      region: info?.region || '865-868 MHz (India)',
      powerDbm: info?.powerDbm,
      message: info?.message || (info?.ready ? 'Hardware reader ready.' : 'Vendor UHF SDK not wired yet.'),
    };
  } catch (err) {
    return {
      mode: 'native-error',
      ready: false,
      sdkWired: false,
      model: 'Android UHF handheld',
      message: err?.message || 'Could not reach RfidReader plugin.',
    };
  }
}

/**
 * Subscribe to the handheld's physical trigger button (down/up).
 * Safe no-op on web or when the plugin stub isn't active.
 */
export async function subscribeTrigger(onTrigger) {
  if (!isNativePlatform()) return () => {};
  try {
    const h = await NativeRfid.addListener('trigger', (ev) => {
      if (ev?.state === 'down' || ev?.state === 'up') onTrigger(ev.state);
    });
    return () => { try { h.remove(); } catch { /* noop */ } };
  } catch {
    return () => {};
  }
}

/** Triggers the CX1000 built-in 1D/2D barcode & QR scanner and returns the decoded string. */
export async function scanBarcode({ timeoutMs = 10000, onError } = {}) {
  if (!isNativePlatform()) return null;
  let timer = null;
  try {
    const res = await Promise.race([
      NativeRfid.scanBarcode(),
      new Promise((resolve) => {
        timer = setTimeout(async () => {
          try { await NativeRfid.stopBarcode(); } catch { /* noop */ }
          resolve({ code: null });
        }, timeoutMs);
      }),
    ]);
    return res?.code ? String(res.code).trim() : null;
  } catch (err) {
    onError?.(err);
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function stopBarcode() {
  if (!isNativePlatform()) return;
  try { await NativeRfid.stopBarcode(); } catch { /* noop */ }
}

/** Opens an external URL (e.g. WhatsApp) in Chrome/browser on Android, or a new tab on web. */
export async function openExternal(url) {
  if (!url) return;
  if (isNativePlatform()) {
    try {
      await NativeRfid.openExternal({ url });
      return;
    } catch { /* fallback below */ }
  }
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
}

/** Plays a short beep on the handheld speaker (silent no-op on web/tests). */
export function beep() {
  if (!isNativePlatform()) return;
  try {
    NativeRfid.beep();
  } catch { /* noop */ }
}

/**
 * Runs a short burst and returns the strongest EPC read (ideal for Find, Bill, Returns).
 * Returns `null` if no hardware reader is ready or no tag is in range.
 */
export async function scanSingleTag({ power = 'test', durationMs = 700, onError } = {}) {
  const info = await getReaderInfo();
  if (!info.ready) return null;
  const best = { epc: null, score: -9999 };
  const powerDbm = POWER_DBM[power] ?? POWER_DBM.test;
  let handle = null;
  try {
    await NativeRfid.setPower({ dbm: powerDbm });
    handle = await NativeRfid.addListener('tagRead', (payload) => {
      const list = Array.isArray(payload?.tags) ? payload.tags : [payload];
      for (const item of list) {
        const t = normalizeTagRead(item);
        if (!t) continue;
        const score = typeof t.rssi === 'number' && t.rssi < 0 ? t.rssi + 200 : (t.rssiRaw ?? 1);
        if (score > best.score) {
          best.epc = t.e;
          best.score = score;
        }
      }
    });
    await NativeRfid.startInventory({ powerDbm });
    await new Promise((r) => setTimeout(r, durationMs));
    await NativeRfid.stopInventory();
  } catch (err) {
    onError?.(err);
    return null;
  } finally {
    try { await handle?.remove(); } catch { /* noop */ }
  }
  if (best.epc) beep();
  return best.epc;
}

/**
 * Starts a zone/bulk inventory read session.
 * Uses the native UHF plugin when ready; otherwise falls back to `simZoneTags`.
 */
export async function startInventorySession({
  storeId,
  zone,
  power = 'normal',
  alreadyRead = new Set(),
  onBatch,
  onDrained,
  onError,
}) {
  const info = await getReaderInfo();
  const powerDbm = POWER_DBM[power] ?? POWER_DBM.normal;

  if (info.ready) {
    let closed = false;
    let buffer = [];
    let handle = null;
    const flush = () => {
      if (!buffer.length) return;
      const out = buffer;
      buffer = [];
      onBatch?.(out);
    };
    const timer = setInterval(flush, 100);
    try {
      await NativeRfid.setPower({ dbm: powerDbm });
      handle = await NativeRfid.addListener('tagRead', (payload) => {
        const list = Array.isArray(payload?.tags) ? payload.tags : [payload];
        for (const item of list) {
          const t = normalizeTagRead(item);
          if (t) buffer.push(t);
        }
      });
      await NativeRfid.startInventory({ powerDbm });
    } catch (err) {
      clearInterval(timer);
      try { await handle?.remove(); } catch { /* noop */ }
      onError?.(err);
      throw err;
    }
    return {
      isHardware: true,
      async stop() {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        try { await NativeRfid.stopInventory(); } catch (err) { onError?.(err); }
        try { await handle?.remove(); } catch { /* noop */ }
        flush();
      },
    };
  }

  // Fallback: simulated reader feed matching the original prototype timing.
  const queue = simZoneTags(storeId, zone, power).filter((x) => !alreadyRead.has(x.e));
  let closed = false;
  const timer = setInterval(() => {
    if (closed) return;
    const chunk = queue.splice(0, 18 + rnd(18));
    if (chunk.length) onBatch?.(chunk);
    if (!queue.length) onDrained?.();
  }, 140);

  return {
    isHardware: false,
    async stop() {
      closed = true;
      clearInterval(timer);
    },
  };
}

/**
 * Runs a single carton scan burst for Receive.jsx.
 * Returns an array of unique uppercase 24-hex EPC strings.
 */
export async function scanCarton({ power = 'high', durationMs = 3500, simulateFn, onError }) {
  const info = await getReaderInfo();
  if (!info.ready) {
    return simulateFn();
  }
  const seen = new Set();
  const powerDbm = POWER_DBM[power] ?? POWER_DBM.high;
  let handle = null;
  try {
    await NativeRfid.setPower({ dbm: powerDbm });
    handle = await NativeRfid.addListener('tagRead', (payload) => {
      const list = Array.isArray(payload?.tags) ? payload.tags : [payload];
      for (const item of list) {
        const t = normalizeTagRead(item);
        if (t) seen.add(t.e);
      }
    });
    await NativeRfid.startInventory({ powerDbm });
    await new Promise((r) => setTimeout(r, durationMs));
    await NativeRfid.stopInventory();
  } catch (err) {
    onError?.(err);
    throw err;
  } finally {
    try { await handle?.remove(); } catch { /* noop */ }
  }
  return [...seen];
}

/**
 * Starts a single-tag signal-strength search (Geiger meter) for TagSearch.
 */
export async function startTagSearch({ epc, findable, onLevel, onError }) {
  const target = normEpc(epc);
  const info = await getReaderInfo();

  if (info.ready && target) {
    let closed = false;
    let lastSeen = 0;
    let handle = null;
    const decay = setInterval(() => {
      if (!closed && Date.now() - lastSeen > 1200) onLevel?.(0);
    }, 500);
    try {
      await NativeRfid.setPower({ dbm: POWER_DBM.normal });
      handle = await NativeRfid.addListener('tagRead', (payload) => {
        const list = Array.isArray(payload?.tags) ? payload.tags : [payload];
        for (const item of list) {
          const t = normalizeTagRead(item);
          if (t && t.e === target) {
            lastSeen = Date.now();
            onLevel?.(t.rssi !== undefined || t.rssiRaw !== undefined ? rssiToLevel(t.rssi, t.rssiRaw) : 6);
          }
        }
      });
      await NativeRfid.startInventory({ powerDbm: POWER_DBM.normal, filterEpc: target });
    } catch (err) {
      clearInterval(decay);
      try { await handle?.remove(); } catch { /* noop */ }
      onError?.(err);
      throw err;
    }
    return {
      isHardware: true,
      async stop() {
        if (closed) return;
        closed = true;
        clearInterval(decay);
        try { await NativeRfid.stopInventory(); } catch { /* noop */ }
        try { await handle?.remove(); } catch { /* noop */ }
      },
    };
  }

  // Simulated fallback
  let level = 1;
  let closed = false;
  const timer = setInterval(() => {
    if (closed) return;
    level = findable
      ? Math.min(9, level + (Math.random() < 0.7 ? 1 : 0))
      : Math.max(0, Math.min(2, level + (Math.random() < 0.5 ? 1 : -1)));
    onLevel?.(level);
  }, 450);

  return {
    isHardware: false,
    async stop() {
      closed = true;
      clearInterval(timer);
    },
  };
}
