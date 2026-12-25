/* Montage express : la recette, sans Premiere ni navigateur. Lancer : node --test tests/*.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS = path.join(__dirname, '..', 'extension', 'js');
const D = require('../extension/js/detect.js');

/** Element de page factice : accepte tout, ne fait rien. */
function fakeElement() {
  const el = {
    style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} },
    appendChild() {}, setAttribute() {}, addEventListener() {}, querySelector: () => fakeElement()
  };
  return el;
}

const HOP = 0.005;
const FPS = 30;

/** Une seconde de parole, une de blanc, en alternance. */
function envelope(sec, level) {
  const peaks = new Float32Array(Math.round(sec / HOP));
  for (let i = 0; i < peaks.length; i++) peaks[i] = Math.floor(i * HOP) % 2 === 0 ? level : 0.0001;
  return { hopSec: HOP, peaks, durationSec: sec };
}

/**
 * Monte l'ecran Express avec un Premiere factice.
 * @returns {{ run: Function, calls: string[], plans: string[], result: Function, asked: string[] }}
 */
function setup(opts) {
  const o = { params: {}, fin: {}, stages: {}, fails: null, wav: envelope(20, 0.5), locked: false, answer: true, ...opts };
  const calls = [];
  const plans = [];
  const asked = [];
  const elements = {};
  const window = {
    ADDetect: D,
    ADPovPlan: require('../extension/js/povplan.js'),
    ADZoomPlan: require('../extension/js/zoomplan.js'),
    ADCutReport: require('../extension/js/cutreport.js'),
    ADWav: { readEnvelope: () => Promise.resolve(o.wav) },
    scrollTo() {}
  };
  const document = {
    getElementById: (id) => (elements[id] = elements[id] || fakeElement()),
    createElement: fakeElement,
    createTextNode: fakeElement
  };
  vm.runInNewContext(fs.readFileSync(path.join(JS, 'express.js'), 'utf8'), { window, document, setTimeout, Promise, Date, Math, console });
  const info = {
    appPath: '', appVersion: '26',
    sequence: { id: 's1', name: 'Rush', timebase: 254016000000 / FPS, fingerprint: 'f' },
    video: [{ index: 0, clips: 1, locked: false }, { index: 1, clips: 1, locked: o.locked }],
    audio: [{ index: 0, clips: 1, locked: false }]
  };
  const state = { info, busy: false, cancel: false, screen: 'tool', tool: 'express', step: 2 };
  const fin = { ok: true, mismatch: 0, mismatchNotes: [], removedSeconds: 10, log: [], ...o.fin };
  const ctx = {
    state, DEMO: false,
    store: {
      params: D.normalizeParams(o.params), pov: { cams: {}, wide: -1, thresholds: {} },
      zoom: { zooms: [{ from: 100, to: 110, duration: 0, ease: true }], freqMin: 1, freqMax: 1, minClipSec: 0 },
      express: { silences: true, pov: false, zoom: true, backup: true, ...o.stages }
    },
    call(fn) {
      calls.push(fn);
      if (fn === 'ADZ_listClips') {
        const clip = { i: 0, s: 0, e: 254016000000 * 5, motion: true };
        return Promise.resolve({ ok: true, tracks: o.clips ? [{ index: 0, clips: [clip] }] : [] });
      }
      return Promise.resolve({ ok: true });
    },
    drive(prefix, onStep) {
      calls.push(prefix + '_drive');
      onStep({ ok: true, phase: 'done', done: 1, total: 1, finished: true });
      if (o.fails) return Promise.reject(Object.assign(new Error('Premiere a planté'), o.fails));
      return Promise.resolve(fin);
    },
    alignEnvelope: D.alignEnvelope,
    confirmLocked() {
      asked.push('locked');
      return Promise.resolve(!o.locked || o.answer);
    },
    refresh: () => Promise.resolve(true),
    seqFrame: () => ({ fps: FPS, inFrame: 0, outFrame: 600, endFrame: 600, inValid: false, outValid: false }),
    findWavPreset: () => 'x.epr', tempDir: () => 'tmp', p2: String,
    N: () => ({ path, fs: { writeFileSync: (f, t) => plans.push(t), unlinkSync() {} } }),
    show() {}, setBusy(b) { state.busy = b; }, updateUi() {}, setProgress() {}, hideProgress() {}, banner() {},
    log() {}, saveSettings() {}, writeLogFile: () => ''
  };
  const X = window.ADExpress;
  X.init(ctx);
  return {
    calls, plans, asked,
    result: () => elements['x-result'],
    run: () => X.validate([{ startFrame: 0, endFrame: 600 }], 'all', [0]).then(() => X.run())
  };
}

test('temoin : la recette va au bout quand tout est juste', async () => {
  const x = setup();
  await x.run();
  assert.match(x.result().className, /ok/, x.result().textContent);
  assert.ok(x.calls.includes('ADZ_listClips'));
});

test('un ecart au controle final arrete la recette avant l\'etape suivante', async () => {
  const x = setup({ fin: { mismatch: 3, mismatchNotes: ['V1 clip 2 : debut 1 s au lieu de 2 s'] } });
  await x.run();
  assert.match(x.result().className, /error/);
  assert.match(x.result().textContent, /écart/);
  assert.ok(!x.calls.includes('ADZ_listClips'), 'Zoom ne doit pas partir');
});

test('l\'etape applique ce que l\'ecran affiche, pas le mode laisse dans Silences', async () => {
  for (const [saved, applied] of [['mute', 'delete'], ['keep', 'delete'], ['delete', 'delete'], ['delete_keep_spaces', 'delete_keep_spaces']]) {
    const x = setup({ params: { silences: saved } });
    await x.run();
    assert.match(x.plans[0], new RegExp('^mode=' + applied + '$', 'm'), saved);
  }
});

test('export audio tronque : la recette s\'arrete sans rien couper', async () => {
  const x = setup({ wav: envelope(12, 0.5) });
  await x.run();
  assert.match(x.result().className, /error/);
  assert.ok(!x.calls.includes('ADR_drive'));
});

test('export audio muet : la recette ne supprime pas toute la timeline', async () => {
  const x = setup({ wav: { hopSec: HOP, peaks: new Float32Array(20 / HOP), durationSec: 20 } });
  await x.run();
  assert.match(x.result().className, /error/);
  assert.ok(!x.calls.includes('ADR_drive'));
});

test('pistes verrouillees : on demande avant, et un refus ne touche a rien', async () => {
  const x = setup({ locked: true, answer: false });
  await x.run();
  assert.deepStrictEqual(x.asked, ['locked']);
  assert.ok(!x.calls.includes('ADR_drive'));
});

test('une timeline deja modifiee n\'est jamais annoncee comme intacte', async () => {
  const cases = [
    { fin: { ok: false, code: 'UNDO_UNEXPECTED', error: 'arret', modified: true } },
    { fails: { changed: true, backupName: 'Copie' } },
    { stages: { silences: false }, clips: true, fin: { ok: false, code: 'CANCELLED', applied: 2, modified: true } }
  ];
  for (const c of cases) {
    const x = setup(c);
    await x.run();
    assert.match(x.result().className, /error/);
    assert.doesNotMatch(x.result().textContent, /pas été modifiée/, JSON.stringify(c));
    assert.match(x.result().textContent, /a été modifiée/, JSON.stringify(c));
  }
});

test('un arret avant tout changement est annonce comme tel', async () => {
  const x = setup({ fin: { ok: false, code: 'RAZOR_FAILED', error: 'arret', modified: false } });
  await x.run();
  assert.match(x.result().textContent, /n'a pas été modifiée/);
});

test('liens non retablis et coupes en trop apparaissent dans le bilan', async () => {
  const x = setup({ fin: { relinkFailed: 3, strays: ['V1 image 12'] } });
  await x.run();
  assert.match(x.result().textContent, /3 lien/);
  assert.match(x.result().textContent, /V1 image 12/);
});
