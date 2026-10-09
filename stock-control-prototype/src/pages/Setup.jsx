import { useState } from 'react';
import { guard } from '../domain/store.js';
import { setup } from '../domain/actions.js';
import { Btn, Card, Field, Grid2, H1, Note, Stack, inputCls, textareaCls } from '../ui/primitives.jsx';

/** First run: no business exists yet. */
export function SetupPage() {
  const [f, setF] = useState({
    biz: 'Demo Fashion', owner: 'Meera R.', s1: 'Indiranagar', c1: 'IND', w1: '', s2: 'Koramangala', c2: 'KRM', w2: '',
    zones: 'Display racks\nFolded stacks\nStockroom\nTrial rooms', prefix: '0614141', demo: true,
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = () => guard(() => setup({
    business: f.biz.trim(), prefix: f.prefix.trim(), ownerName: f.owner.trim(), zonesText: f.zones, withDemo: f.demo,
    stores: [{ name: f.s1.trim(), code: f.c1.trim(), whatsapp: f.w1.trim() }, { name: f.s2.trim(), code: f.c2.trim(), whatsapp: f.w2.trim() }],
  }));

  return (
    <main className="p-5 max-w-[560px] mx-auto pt-10 flex flex-col gap-4">
      <Stack>
        <H1>Set up your stores</H1>
        <p className="text-muted">Takes a minute. Everything can be changed later in Settings.</p>
      </Stack>
      <Card className="flex flex-col gap-2.5">
        <Field label="Business name"><input className={inputCls} value={f.biz} onChange={set('biz')} /></Field>
        <Field label="Your name"><input className={inputCls} value={f.owner} onChange={set('owner')} /></Field>
        <Grid2>
          <Field label="Store 1 name"><input className={inputCls} value={f.s1} onChange={set('s1')} /></Field>
          <Field label="Short code"><input className={inputCls} value={f.c1} maxLength={4} onChange={set('c1')} /></Field>
        </Grid2>
        <Field label="WhatsApp number for store 1 count summaries"><input className={inputCls} value={f.w1} placeholder="+91 …" onChange={set('w1')} /></Field>
        <Grid2>
          <Field label="Store 2 name (optional)"><input className={inputCls} value={f.s2} onChange={set('s2')} /></Field>
          <Field label="Short code"><input className={inputCls} value={f.c2} maxLength={4} onChange={set('c2')} /></Field>
        </Grid2>
        <Field label="WhatsApp number for store 2 count summaries"><input className={inputCls} value={f.w2} placeholder="+91 …" onChange={set('w2')} /></Field>
        <Field label="Stock zones, one per line, in the order staff walk the store">
          <textarea className={textareaCls} value={f.zones} onChange={set('zones')} />
        </Field>
        <Field label="GS1 company prefix"><input className={inputCls} value={f.prefix} inputMode="numeric" onChange={set('prefix')} /></Field>
        <Note tone="warn">0614141 is GS1's test prefix. Use your own GS1 India prefix before tagging real stock.</Note>
        <label className="flex items-center gap-2.5 text-[15px] cursor-pointer">
          <input type="checkbox" className="w-5 h-5 m-0 accent-accent" checked={f.demo} onChange={set('demo')} />
          Add a sample catalogue, stock and history (recommended for a demo)
        </label>
        <Btn variant="primary" size="big" onClick={submit}>Set up stores</Btn>
      </Card>
    </main>
  );
}
