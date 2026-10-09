/* Saving a file: the host's download API, a plain browser download, or a copy-the-text sheet. */
import { openSheet } from './store.js';

export async function offerFile(filename, text) {
  let dl = null;
  try { dl = window.claude?.use ? await window.claude.use('downloads') : null; } catch { /* no host downloads */ }
  if (dl) {
    try { await dl.save({ filename, data: text }); return; }
    catch (e) { if (e && e.code === 'cancelled') return; }
  }
  if (!window.claude) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = filename;
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return;
  }
  openSheet({ kind: 'textFile', filename, text });
}
