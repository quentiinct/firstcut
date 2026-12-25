/* Bilan affiche apres une decoupe. Lancer : node --test tests/*.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../extension/js/cutreport.js');

const STATS = { count: 3, totalSec: 100, keptSec: 90 };
const done = (extra) => ({ ok: true, mode: 'delete', removedSeconds: 10, modified: true, mismatch: 0, ...extra });

test('seul un hote qui declare la timeline intacte la fait annoncer intacte', () => {
  const intact = /n'a pas été modifiée/;
  assert.match(R.describe({ ok: false, code: 'RAZOR_FAILED', modified: false }, STATS).text, intact);
  assert.doesNotMatch(R.describe({ ok: false, code: 'UNDO_UNEXPECTED', modified: true }, STATS).text, intact);
  assert.doesNotMatch(R.describe({ ok: false, code: 'EXCEPTION' }, STATS).text, intact);
});

test('la sauvegarde n\'est proposee que si elle existe', () => {
  const without = R.describe({ ok: false, code: 'CANCELLED', extracted: 4, modified: true }, STATS).text;
  assert.match(without, /Ctrl\+Z/);
  assert.doesNotMatch(without, /sauvegarde/);
  assert.match(without, /4 silence/);
  assert.match(R.describe({ ok: false, code: 'CANCELLED', modified: true, backupName: 'Copie' }, STATS).text, /repars de la sauvegarde « Copie »/);
});

test('decoupe reussie', () => {
  const r = R.describe(done({ backupName: 'Copie' }), STATS);
  assert.strictEqual(r.kind, 'ok');
  assert.match(r.text, /3 silences supprimés · 10,0 s retirées · 1:40 → 1:30/);
});

test('tout ce qui demande une verification est un avertissement', () => {
  const cases = [
    [{ mismatch: 2, mismatchNotes: ['V1 clip 2'] }, /V1 clip 2/],
    [{ linkSkipped: 5 }, /5 morceau/],
    [{ relinkFailed: 1 }, /1 morceau/],
    [{ lockedSkipped: ['A2'] }, /A2.*décalées/s],
    [{ marksLost: true }, /points d'entrée/]
  ];
  for (const [extra, expected] of cases) {
    const r = R.describe(done({ strays: ['V1 image 12'], ...extra }), STATS);
    assert.strictEqual(r.kind, 'warn', JSON.stringify(extra));
    assert.match(r.text, expected);
    assert.match(r.text, /V1 image 12/, 'coupes en trop signalées : ' + JSON.stringify(extra));
  }
});

test('J-Cut / L-Cut et autres modes', () => {
  assert.match(R.describe(done({ linksOff: true }), STATS).text, /ne sont pas reliés/);
  assert.match(R.describe(done({ mode: 'mute' }), STATS).text, /rendus muets/);
  assert.match(R.describe(done({ mode: 'delete_keep_spaces' }), STATS).text, /espaces laissés/);
  assert.match(R.describe(done({ mode: 'keep', razorDone: 1 }), STATS).text, /1 point de coupe posé/);
});
