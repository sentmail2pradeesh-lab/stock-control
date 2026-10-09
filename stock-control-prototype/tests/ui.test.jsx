// Renders the real app in a headless DOM: first-run setup, every screen, and a few clicks through the count and the bill.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Types into a controlled input the way a user would. */
function typeInto(el, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
const buttonWith = (container, text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const clickButton = async (container, text) => {
  const b = buttonWith(container, text);
  if (!b) throw new Error(`No button "${text}". Buttons: ${[...container.querySelectorAll('button')].map((x) => x.textContent.trim()).join(' | ')}`);
  await act(async () => { b.click(); });
  await act(async () => { await sleep(30); });
};

describe('the app in a browser-like DOM', () => {
  let root, container, store, S, App, errors = [];
  const origError = console.error;

  beforeAll(async () => {
    console.error = (...args) => { errors.push(args.map(String).join(' ')); };
    window.scrollTo = () => {};
    vi.resetModules();
    store = await import('../src/domain/store.js');
    S = store.S;
    store.connect(store.LocalStore());
    for (let i = 0; i < 200 && !S.ready; i++) await sleep(5);
    App = (await import('../src/App.jsx')).default;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => { root.render(<App />); });
  });

  afterAll(() => {
    console.error = origError;
    act(() => root.unmount());
    container.remove();
  });

  it('shows the first-run setup screen when there is no business yet', () => {
    expect(container.textContent).toContain('Set up your stores');
  });

  it('sets up with demo data through the setup form', async () => {
    await clickButton(container, 'Set up stores');
    await act(async () => { await sleep(80); });
    expect(S.config).not.toBeNull();
    expect(S.g.size).toBeGreaterThan(600);
    expect(container.textContent).toContain('Demo Fashion');
  });

  const SCREENS = [
    ['overview', 'Store overview'],
    ['garments', 'Register a delivery of newly tagged garments'],
    ['receive', 'Receive stock'],
    ['movements', 'Bill at'],
    ['movements/return', 'Match a returned garment'],
    ['movements/transfer', 'Dispatch from'],
    ['movements/tag', 'Replace a damaged or detached tag'],
    ['movements/ledger', 'append-only'],
    ['receive/opening', 'Opening stock'],
    ['count', 'Start count'],
    ['reports', 'Completed counts'],
    ['settings', 'Business'],
    ['settings/catalogue', 'Add products'],
    ['settings/people', 'Who can do what'],
    ['settings/data', 'Erase all data'],
  ];  for (const [route, text] of SCREENS) {
    it(`renders the ${route} screen`, async () => {
      await act(async () => { window.location.hash = '#/' + route; });
      await act(async () => { await sleep(10); });
      expect(container.textContent).toContain(text);
    });
  }

  it('renders a saved report from the list', async () => {
    const id = Object.values(S.counts).find((c) => c.status === 'completed').id;
    await act(async () => { window.location.hash = '#/reports/' + id; });
    await act(async () => { await sleep(10); });
    expect(container.textContent).toContain('WhatsApp summary');
  });

  it('bills a garment by typing its serial', async () => {
    await act(async () => { window.location.hash = '#/movements'; });
    await act(async () => { await sleep(10); });
    const serial = [...S.g.values()].find((g) => g.at === S.config.stores[0].id && g.st === 'in_stock').s;
    const input = container.querySelector('input[placeholder="S-0000123 or tag number"]');
    await act(async () => { typeInto(input, serial); });
    await clickButton(container, 'Add to bill');
    expect(container.textContent).toContain(serial);
    expect(container.textContent).toContain('Complete billing');
  });

  it('runs the count reader through start, stop and save', async () => {
    await act(async () => { window.location.hash = '#/count'; });
    await act(async () => { await sleep(10); });
    await clickButton(container, 'Start count');
    expect(container.textContent).toContain('Start reading (simulated)');
    await clickButton(container, 'Start reading (simulated)');
    await act(async () => { await sleep(400); });
    expect(container.textContent).toContain('Stop reading');
    await clickButton(container, 'Stop reading');
    expect(container.textContent).toContain('Save zone and continue');
    await clickButton(container, 'Save zone and continue');
    expect(container.textContent).toContain('Start reading (simulated)');
  });

  it('has no console errors while rendering', () => {
    expect(errors).toEqual([]);
  });
});
