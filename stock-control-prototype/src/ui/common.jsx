import { S, UI } from '../domain/store.js';
import { person, canWork, canManage } from '../domain/moves.js';
import { Note } from './primitives.jsx';

/** Shown on screens where the signed-in person can look but not act at this store. */
export function NeedWork({ sid }) {
  if (canWork(sid)) return null;
  return (
    <Note tone="warn">
      {S.readOnly ? 'View-only access.' : `${person(UI.me).name} has no role at this store.`} Switch user from the avatar to make changes.
    </Note>
  );
}

/** Shown on catalogue and deliveries, where only managers and the owner can change things. */
export function MgrNote({ sid }) {
  if (canManage(sid)) return null;
  return <Note tone="warn">Only a manager or the owner can make changes here. Switch user from the avatar.</Note>;
}
