/** Shared bits of the exhibits: position inputs, the two-party message log, cell text. */
import { MAP, POSITION_REFUSED, inMap, type Cell, type Pt } from '../grid/hex';
import type { ProximityRun } from '../pet/proximity';
import { evidenceRetired, h, numberInput, readNumber } from './dom';

export const cellText = (c: Cell): string => `(${c.q}, ${c.r})`;
export const ptText = (p: Pt): string => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)})`;
export const shortHex = (s: string): string => (s.length > 24 ? `${s.slice(0, 14)}…${s.slice(-8)}` : s);

export interface PositionInput { readonly wrap: HTMLElement; read(): Pt | null; set(p: Pt): void; readonly x: HTMLInputElement; readonly y: HTMLInputElement }

/** Two labelled inputs for one person's position. read() returns null (and marks the inputs) when off the map. */
export function positionInput(prefix: string, who: string, p: Pt): PositionInput {
  const x = numberInput(`${prefix}-x`, String(p.x), 6);
  const y = numberInput(`${prefix}-y`, String(p.y), 6);
  const wrap = h('div', { class: 'pos-input', role: 'group', 'aria-label': `${who}’s position` },
    h('span', { class: 'control-label' }, `${who}’s position`),
    h('div', { class: 'input-row' },
      h('label', { for: `${prefix}-x` }, 'x'), x,
      h('label', { for: `${prefix}-y` }, 'y'), y),
  );
  return {
    wrap, x, y,
    read: () => {
      const vx = readNumber(x, MAP.x0, MAP.x1);
      const vy = readNumber(y, MAP.y0, MAP.y1);
      if (vx === null || vy === null) return null;
      const out = { x: vx, y: vy };
      return inMap(out) ? out : null;
    },
    set: (v: Pt) => {
      x.value = String(v.x);
      y.value = String(v.y);
    },
  };
}

export const POSITION_HELP = `Units are the side of one hexagonal cell. ${POSITION_REFUSED.replace('REFUSED — positions', 'Positions')}`;

/** The two messages of each grid's PET, as they travel: what Bob receives and what Alice receives. */
export function messageLog(run: ProximityRun, id: string): HTMLElement {
  const items: HTMLElement[] = [];
  items.push(h('li', { class: 'msg' },
    h('p', { class: 'msg-head' }, 'Alice → Bob'),
    h('p', { class: 'msg-label' }, `Alice’s public key and ${run.tests.length} ciphertext${run.tests.length === 1 ? '' : 's'}, one per grid`),
    h('dl', { class: 'msg-fields' },
      h('dt', {}, 'pk = h'), h('dd', {}, h('code', {}, shortHex(run.aliceKey.h))),
      ...run.tests.flatMap((t) => [h('dt', {}, `grid ${t.grid + 1}: (c1, c2)`), h('dd', {}, h('code', {}, `${shortHex(t.query.c.c1)}, ${shortHex(t.query.c.c2)}`))]),
    ),
  ));
  items.push(h('li', { class: 'msg' },
    h('p', { class: 'msg-head' }, 'Bob → Alice'),
    h('p', { class: 'msg-label' }, 'One fresh, blinded ciphertext per grid'),
    h('dl', { class: 'msg-fields' },
      ...run.tests.flatMap((t) => [h('dt', {}, `grid ${t.grid + 1}: (c1′, c2′)`), h('dd', {}, h('code', {}, `${shortHex(t.reply.c1)}, ${shortHex(t.reply.c2)}`))]),
    ),
  ));
  return h('ol', { class: 'msg-list', id, 'aria-label': 'The messages on the wire' }, ...items);
}

/**
 * Retire a shown result when the controls it came from change (§4.1b): the
 * result is replaced by a note naming the button to press. Re-entering the same
 * values is a no-op and keeps a fresh result.
 */
export function retireOnChange(controls: readonly (HTMLInputElement | HTMLSelectElement)[], out: HTMLElement, button: string): { mark(): void } {
  let shown = '';
  const snapshot = (): string => controls.map((c) => c.value).join('\u0000');
  const check = (): void => {
    if (!shown || snapshot() === shown) return;
    shown = '';
    out.replaceChildren(evidenceRetired(`Retired: the controls changed after this result was computed, so it no longer describes them. Press “${button}” to run again.`));
  };
  for (const c of controls) {
    c.addEventListener('input', check);
    c.addEventListener('change', check);
  }
  return { mark: () => { shown = snapshot(); } };
}
