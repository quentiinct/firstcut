/* Message « Premiere ne repond pas ». Lancer : node --test tests/*.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { create } = require('../extension/js/hostwatch.js');

/** Hote dont on declenche les reponses a la main, avec une horloge factice. */
function setup() {
  const pending = [];
  const timers = new Map();
  const shown = [];
  let nextId = 1;
  const call = create({
    call: (fn, args) => new Promise((resolve, reject) => pending.push({ fn, args, resolve, reject })),
    onChange: (slow) => shown.push(slow),
    delayMs: 15000,
    setTimer: (cb, ms) => { timers.set(nextId, { cb, ms }); return nextId++; },
    clearTimer: (id) => timers.delete(id)
  });
  const expire = () => { for (const [id, t] of [...timers]) { timers.delete(id); t.cb(); } };
  return { call, pending, timers, shown, expire };
}

test('reponse rapide : aucun message, arguments et resultat transmis tels quels', async () => {
  const x = setup();
  const p = x.call('ADR_getInfo', ['a']);
  assert.deepStrictEqual(x.pending[0].args, ['a']);
  assert.strictEqual([...x.timers.values()][0].ms, 15000);
  x.pending[0].resolve({ ok: true });
  assert.deepStrictEqual(await p, { ok: true });
  assert.strictEqual(x.timers.size, 0, 'minuterie arretee');
  assert.deepStrictEqual(x.shown, []);
});

test('reponse en retard : le message apparait, puis disparait quand Premiere revient', async () => {
  const x = setup();
  const p = x.call('ADR_getInfo');
  x.expire();
  assert.deepStrictEqual(x.shown, [true]);
  x.pending[0].resolve({ ok: true });
  assert.deepStrictEqual(await p, { ok: true });
  assert.deepStrictEqual(x.shown, [true, false]);
});

test('le message disparait aussi si l\'appel finit en erreur, et l\'erreur est transmise', async () => {
  const x = setup();
  const p = x.call('ADR_getLayout');
  x.expire();
  x.pending[0].reject(new Error('panne'));
  await assert.rejects(p, /panne/);
  assert.deepStrictEqual(x.shown, [true, false]);
});

test('plusieurs appels en retard : un seul message, garde jusqu\'au dernier', async () => {
  const x = setup();
  const both = [x.call('ADR_getInfo'), x.call('ADR_getLayout')];
  x.expire();
  assert.deepStrictEqual(x.shown, [true]);
  x.pending[0].resolve({});
  await both[0];
  assert.deepStrictEqual(x.shown, [true]);
  x.pending[1].resolve({});
  await both[1];
  assert.deepStrictEqual(x.shown, [true, false]);
});

test('export, sauvegarde et coupe sont longs par nature : jamais surveilles', () => {
  const x = setup();
  ['ADR_exportAudio', 'ADR_begin', 'ADR_step', 'ADR_finish', 'ADR_cancel', 'ADP_begin', 'ADZ_step', 'ADB_finish'].forEach((fn) => x.call(fn));
  assert.strictEqual(x.timers.size, 0);
});
