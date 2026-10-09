import { useEffect, useState } from 'react';
import { S, UI, closeSheet } from '../domain/store.js';
import { gname, roleLabel } from '../domain/moves.js';
import { switchUser, recordSearch } from '../domain/actions.js';
import { fmtEpc } from '../domain/format.js';
import { H2, Mono, Small, Btn, Chip, Grid2, cx } from './primitives.jsx';
import { GarmentCard } from './GarmentCard.jsx';

/** Routes a sheet kind to its content. Sheets are opened with openSheet({ kind, ... }). */
export function SheetContent({ sheet }) {
  switch (sheet.kind) {
    case 'who': return <WhoSheet />;
    case 'tagSearch': return <TagSearchSheet serial={sheet.serial} countId={sheet.countId} />;
    case 'garment': return <GarmentCard g={S.g.get(sheet.serial)} />;
    case 'textFile': return <TextFileSheet filename={sheet.filename} text={sheet.text} />;
    default: return null;
  }
}

function WhoSheet() {
  return (
    <>
      <H2>Who is using the app?</H2>
      <p className="text-[13px] text-muted">Demo sign-in. Owners and managers can approve; staff can propose.</p>
      <div className="flex flex-col bg-surface border border-line rounded-xl overflow-hidden">
        {S.config.people.map((p) => (
          <button key={p.id} type="button" onClick={() => switchUser(p.id)}
            className="flex justify-between items-center gap-2.5 px-4 py-3 border-0 border-t border-line2 first:border-t-0 bg-transparent text-ink font-sans text-left cursor-pointer hover:bg-ground">
            <span className="flex flex-col gap-0.5">
              <b className="font-semibold">{p.name}</b>
              <Small className="text-muted">{roleLabel(p)}</Small>
            </span>
            {p.id === UI.me && <Chip tone="ok">Signed in</Chip>}
          </button>
        ))}
      </div>
    </>
  );
}

/** Simulated tag finder: a signal meter that climbs faster near a tag that is findable. */
function TagSearchSheet({ serial, countId }) {
  const g = S.g.get(serial);
  const findable = g.ph === 'ok' || !!g.stay;
  const [level, setLevel] = useState(1);
  useEffect(() => {
    const t = setInterval(() => setLevel((l) => (findable
      ? Math.min(9, l + (Math.random() < 0.7 ? 1 : 0))
      : Math.max(0, Math.min(2, l + (Math.random() < 0.5 ? 1 : -1))))), 450);
    return () => clearInterval(t);
  }, [findable]);
  const message = !findable ? "No signal. The tag may be dead or the garment isn't here."
    : level >= 8 ? 'Very close. Check this shelf.' : level >= 5 ? 'Getting close' : 'Weak signal, keep moving';
  return (
    <>
      <H2>Tag search</H2>
      <p className="text-[15px]"><b>{gname(g)}</b><br /><Mono className="text-muted">{g.s} · {fmtEpc(g.e)}</Mono></p>
      <div className="flex items-end gap-1.5 h-[130px] justify-center" aria-label="Signal strength">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} style={{ height: `${20 + i * 10}%` }} className={cx('w-5 rounded bg-line', i < level && 'bg-accent')} />
        ))}
      </div>
      <p className="text-[13px] text-center">{message}</p>
      <Grid2>
        <Btn onClick={() => recordSearch(serial, countId, 'nosignal')}>No signal</Btn>
        <Btn variant="primary" onClick={() => recordSearch(serial, countId, 'found')}>Found it</Btn>
      </Grid2>
    </>
  );
}

/** Shown when the host blocks downloads: the file's text, to copy by hand. */
function TextFileSheet({ filename, text }) {
  return (
    <>
      <H2>{filename}</H2>
      <p className="text-[13px] text-muted">Downloads aren't available here. Copy the text below into a file.</p>
      <textarea readOnly value={text} className="w-full min-h-60 font-mono text-sm p-2.5 border border-edge rounded-lg bg-surface text-ink" />
      <Btn onClick={closeSheet}>Close</Btn>
    </>
  );
}
