/* Garment state machine and labels. T[kind] = [allowed from-states, to-state]. null means "no change". */
export const T = {
  registered: [[null], 'in_transit'], opening_stock: [[null], 'in_stock'], received: [['in_transit'], 'in_stock'],
  transfer_out: [['in_stock'], 'in_transit'], sale: [['in_stock'], 'sold'], return_received: [['sold'], 'returned'],
  return_restocked: [['returned'], 'in_stock'], return_rejected: [['returned'], 'written_off'],
  write_off: [['in_stock', 'in_transit'], 'written_off'], reinstated: [['written_off'], 'in_stock'],
  transfer_correction: [['in_transit'], 'in_stock'], short_cancel: [['in_transit'], 'written_off'],
  retag: [['in_transit', 'in_stock', 'sold', 'returned', 'written_off'], null],
};
/** [label, tone] for each garment status. */
export const STATUS = { in_stock: ['In stock', 'ok'], in_transit: ['In transit', 'info'], sold: ['Sold', 'neutral'], returned: ['Returned · inspect', 'warn'], written_off: ['Written off', 'bad'] };
export const KIND = {
  registered: 'Registered', opening_stock: 'Opening stock', received: 'Received', transfer_out: 'Transfer out', sale: 'Sale',
  return_received: 'Return received', return_restocked: 'Return restocked', return_rejected: 'Return not saleable', write_off: 'Write-off',
  reinstated: 'Reinstated', transfer_correction: 'Transfer correction', short_cancel: 'Cancelled · short shipped', retag: 'Tag replaced',
};
export const KINDCHIP = {
  sale: 'ok', received: 'ok', opening_stock: 'ok', return_restocked: 'ok', write_off: 'bad', return_rejected: 'bad', short_cancel: 'bad',
  transfer_out: 'info', registered: 'info', transfer_correction: 'warn', reinstated: 'warn', return_received: 'warn', retag: 'neutral',
};
/** Labels for count outcomes, keyed by the state stored in count.res. */
export const RES = {
  found_search: ['Found by tag search', 'ok'], tag_replaced: ['Found, tag replaced', 'ok'], awaiting: ['Awaiting approval', 'neutral'],
  written_off: ['Written off with approval', 'bad'], followup: ['Follow up', 'warn'], registered: ['Registered', 'ok'], removed: ['Tag removed', 'ok'],
  corrected: ['Corrected', 'ok'], received: ['Received', 'ok'], restocked: ['Restocked', 'ok'], nonsaleable: ['Not saleable', 'bad'],
  reinstated: ['Reinstated', 'ok'], nosignal: ['No signal', 'warn'], visual_damaged: ['Found · tag damaged', 'warn'],
  visual_absent: ['Not on the shelf', 'warn'], open: ['Needs investigation', 'warn'],
};
