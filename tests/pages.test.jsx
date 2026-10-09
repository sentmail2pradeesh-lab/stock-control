import React from 'react';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import App from '../src/App.jsx';

// Generous waits: the first run after a fresh install is slower while Vite warms up.
const W = { timeout: 8000 };
import { S } from '../src/lib/store.js';

const routes = { home: /Morning count|Count in progress|Today's count/, count: /Morning count/, receive: /Waiting to be received/, bill: /On this bill/, returns: /Take back a garment/, transfer: /In this carton/, find: /Find a garment/, retag: /Replace a tag/, opening: /Opening stock/, dashboard: /All stores/, approvals: /Approvals/, garments: /Garments/, deliveries: /Register a delivery/, catalogue: /Catalogue/, reports: /Counts & reports/, movements: /Movement log/, settings: /Who can do what/ };
let errors = [];
beforeAll(() => { window.scrollTo = () => {}; vi.spyOn(console, 'error').mockImplementation((...a) => errors.push(a.join(' '))); });
afterAll(() => vi.restoreAllMocks());
const goTo = async (r) => { await act(async () => { window.location.hash = '#/' + r; await new Promise((res) => setTimeout(res, 20)); }); };

describe('pages', () => {
  it('sets up the demo and renders every screen', async () => {
    render(<App />);
    await screen.findByText('Set up your stores', {}, W);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Set up stores' })); });
    await waitFor(() => expect(S.config?.products.length).toBeGreaterThan(30), W);
    for (const [r, text] of Object.entries(routes)) {
      await goTo(r);
      await waitFor(() => expect(document.body.textContent).toMatch(text), W);
    }
    expect(errors).toEqual([]);
  });
  it('runs a count from the screen: start, read a zone, save it', async () => {
    await goTo('count');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start count' })); });
    await screen.findByText(/Whole store/, {}, W);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Start reading/ })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 1200)); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Stop reading' })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Save zone/ })); });
    await waitFor(() => expect(Object.values(S.counts).find((c) => c.status === 'scanning').passes).toHaveLength(1), W);
    expect(errors).toEqual([]);
  });
  it('switches user and hides manager actions from staff', async () => {
    await goTo('approvals');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Switch user/ })); });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Priya K\./ })); });
    await goTo('catalogue');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add product' }).disabled).toBe(true), W);
  });
});
