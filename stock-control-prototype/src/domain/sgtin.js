/* SGTIN-96 EPC encoder: the tag number written to each garment's RFID tag. */
const PARTS = [[40, 12, 4, 1], [37, 11, 7, 2], [34, 10, 10, 3], [30, 9, 14, 4], [27, 8, 17, 5], [24, 7, 20, 6], [20, 6, 24, 7]];

export function sgtin96(prefix, itemRef, serial) {
  const p = PARTS.findIndex((x) => x[1] === prefix.length);
  const [cb, , ib] = PARTS[p];
  let v = 0x30n; v = (v << 3n) | 1n; v = (v << 3n) | BigInt(p);
  v = (v << BigInt(cb)) | BigInt(prefix); v = (v << BigInt(ib)) | BigInt(itemRef); v = (v << 38n) | BigInt(serial);
  return v.toString(16).toUpperCase().padStart(24, '0');
}
