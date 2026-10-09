import React, { useState } from 'react';
import { setupBusiness } from '../lib/seed.js';
import { MoveError } from '../lib/domain.js';
import { useSession, go } from '../session.jsx';
import { Button, Card, Field, H1, Note, inputCls, areaCls } from '../components/ui.jsx';

export default function Setup() {
  const { run, toast, setMe, setStoreId } = useSession();
  const [f, setF] = useState({ biz: 'Demo Fashion', owner: 'Meera R.', s1: 'Indiranagar', c1: 'IND', s2: 'Koramangala', c2: 'KRM', zones: 'Display racks\nFolded stacks\nStockroom\nTrial rooms', prefix: '0614141', demo: true });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = () => run(async () => {
    if (!/^\d{6,12}$/.test(f.prefix)) throw new MoveError('The GS1 prefix must be 6 to 12 digits.');
    const stores = [{ name: f.s1.trim(), code: f.c1.trim() }, { name: f.s2.trim(), code: f.c2.trim() }].filter((s) => s.name && s.code);
    if (!stores.length) throw new MoveError('Add at least one store.');
    if (new Set(stores.map((s) => s.code.toUpperCase())).size !== stores.length) throw new MoveError('Store codes must be different.');
    if (!f.zones.trim()) throw new MoveError('Add at least one zone.');
    toast('Setting up…');
    await setupBusiness({ business: f.biz.trim() || 'My business', prefix: f.prefix, stores, zonesText: f.zones, ownerName: f.owner.trim() || 'Owner' }, f.demo);
    setMe('p1'); setStoreId('st_' + stores[0].code.toLowerCase()); go('home');
  });
  return (
    <main className="p-5 pt-10 max-w-[560px] mx-auto flex flex-col gap-4">
      <div className="flex flex-col gap-2.5"><H1>Set up your stores</H1><p className="text-muted m-0">Takes a minute. Everything can be changed later in Settings.</p></div>
      <Card className="flex flex-col gap-2.5">
        <Field label="Business name"><input id="su-biz" className={inputCls} value={f.biz} onChange={set('biz')} /></Field>
        <Field label="Your name"><input className={inputCls} value={f.owner} onChange={set('owner')} /></Field>
        <div className="grid grid-cols-2 gap-2.5"><Field label="Store 1 name"><input className={inputCls} value={f.s1} onChange={set('s1')} /></Field><Field label="Short code"><input className={inputCls} value={f.c1} maxLength={4} onChange={set('c1')} /></Field></div>
        <div className="grid grid-cols-2 gap-2.5"><Field label="Store 2 name (optional)"><input className={inputCls} value={f.s2} onChange={set('s2')} /></Field><Field label="Short code"><input className={inputCls} value={f.c2} maxLength={4} onChange={set('c2')} /></Field></div>
        <Field label="Stock zones, one per line, in the order staff walk the store"><textarea className={areaCls} value={f.zones} onChange={set('zones')} /></Field>
        <Field label="GS1 company prefix"><input className={inputCls} inputMode="numeric" value={f.prefix} onChange={set('prefix')} /></Field>
        <Note tone="warn">0614141 is GS1's test prefix. Use your own GS1 India prefix before tagging real stock.</Note>
        <label className="flex items-center gap-2.5 text-[15px] cursor-pointer"><input type="checkbox" checked={f.demo} onChange={set('demo')} /> Add a sample catalogue, stock and history (recommended for a demo)</label>
        <Button variant="primary" size="lg" onClick={submit}>Set up stores</Button>
      </Card>
    </main>
  );
}
