import { MENU_STATUSES, MenuStatus } from '../src/enums';
import { MENU_EVENTS, MENU_TRANSITIONS, MenuEvent, transition } from '../src/state-machine';

// 契约第四章 + decision-log A2/A9 约定的全部合法边
const LEGAL_EDGES: Array<[MenuStatus, MenuEvent, MenuStatus]> = [
  ['draft', 'start_parse', 'parsing'],
  ['draft', 'edit', 'draft'],
  ['parsing', 'parse_done', 'pending_confirm'],
  ['parsing', 'parse_failed', 'draft'],
  ['pending_confirm', 'edit', 'pending_confirm'],
  ['pending_confirm', 'submit', 'reviewing'],
  ['reviewing', 'review_pass', 'live'],
  ['reviewing', 'review_reject', 'rejected'],
  ['rejected', 'edit', 'pending_confirm'],
];

describe('menu state machine', () => {
  it.each(LEGAL_EDGES)('%s --%s--> %s', (from, event, expected) => {
    const r = transition(from, event);
    expect(r).toEqual({ ok: true, next: expected });
  });

  it('rejects every combination outside the legal edge list (full matrix)', () => {
    const legalKeys = new Set(LEGAL_EDGES.map(([f, e]) => `${f}:${e}`));
    for (const from of MENU_STATUSES) {
      for (const event of MENU_EVENTS) {
        const r = transition(from, event);
        if (legalKeys.has(`${from}:${event}`)) {
          expect(r.ok).toBe(true);
        } else {
          expect(r).toEqual({ ok: false, from, event });
        }
      }
    }
  });

  it('live is terminal: no outgoing events', () => {
    expect(Object.keys(MENU_TRANSITIONS.live)).toHaveLength(0);
  });

  it('transition table only contains valid statuses', () => {
    for (const [from, edges] of Object.entries(MENU_TRANSITIONS)) {
      expect(MENU_STATUSES).toContain(from);
      for (const next of Object.values(edges)) {
        expect(MENU_STATUSES).toContain(next);
      }
    }
  });
});
