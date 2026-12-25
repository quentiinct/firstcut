/* Boucle d'etapes commune aux outils. Lancer : node --test tests/*.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { create } = require('../extension/js/drive.js');

/** Hote factice : rend les reponses prevues, dans l'ordre, pour chaque fonction. */
function setup(replies, opts) {
  const calls = [];
  const journal = [];
  const o = { cancelled: () => false, now: () => 0, ...opts };
  const drive = create({
    call(fn, args) {
      calls.push(fn + (args ? '(' + args.join() + ')' : ''));
      const next = replies[fn].length > 1 ? replies[fn].shift() : replies[fn][0];
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
    openJournal: () => ({ file: 'x.log', add: (lines) => journal.push(...lines) }),
    log() {}, stepMs: 1500, journalMs: 60000, ...o
  });
  return { drive, calls, journal };
}
const step = (log, finished) => ({ ok: true, phase: 'razor', done: 1, total: 2, log, finished: !!finished });

test('enchaine les etapes et ecrit chaque ligne du journal une seule fois', async () => {
  const x = setup({ ADR_step: [step(['a', 'b']), step(['c'], true)], ADR_finish: [{ ok: true, log: ['a', 'b', 'c', 'fin'] }] });
  const seen = [];
  const fin = await x.drive('ADR', (st) => seen.push(st.phase));
  assert.strictEqual(fin.ok, true);
  assert.deepStrictEqual(x.calls, ['ADR_step(1500)', 'ADR_step(1500)', 'ADR_finish']);
  assert.deepStrictEqual(x.journal, ['a', 'b', 'c', 'fin']);
  assert.strictEqual(seen.length, 2);
});

test('annulation demandee : l\'hote clot proprement', async () => {
  const x = setup({ ADR_cancel: [{ ok: false, code: 'CANCELLED', log: [] }] }, { cancelled: () => true });
  assert.strictEqual((await x.drive('ADR', () => {})).code, 'CANCELLED');
  assert.deepStrictEqual(x.calls, ['ADR_cancel']);
});

test('panne d\'une etape : l\'hote remet ses reglages et dit si la timeline a change', async () => {
  for (const modified of [true, false]) {
    const x = setup({ ADR_step: [new Error('EvalScript')], ADR_cancel: [{ ok: false, modified, backupName: 'Copie', log: ['trace'] }] });
    await assert.rejects(x.drive('ADR', () => {}), (e) => e.message === 'EvalScript' && e.changed === modified && e.backupName === 'Copie');
    assert.ok(x.journal.some((l) => /INTERROMPU/.test(l)) && x.journal.includes('trace'));
  }
});

test('panne totale : dans le doute, la timeline est dite modifiee', async () => {
  const x = setup({ ADR_step: [new Error('EvalScript')], ADR_cancel: [new Error('EvalScript')] });
  await assert.rejects(x.drive('ADR', () => {}, 'Copie'), (e) => e.changed === true && e.backupName === 'Copie');
});

test('une longue phase laisse un repere par minute dans le journal', async () => {
  let t = 0;
  const x = setup({ ADP_step: [step([]), step([]), step([]), step([], true)], ADP_finish: [{ ok: true, log: [] }] }, { now: () => (t += 25000) });
  await x.drive('ADP', () => {});
  assert.strictEqual(x.journal.filter((l) => /razor 1 \/ 2/.test(l)).length, 1);
});
