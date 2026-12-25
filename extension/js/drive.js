/* FirstCut - boucle d'etapes commune aux outils.
 *
 * Un travail prepare dans Premiere (ADR, ADP, ADZ, ADB) avance par etapes : on
 * rend la main a Premiere entre deux, et le journal s'ecrit au fur et a mesure.
 * Si une etape plante, l'hote est quand meme cloture : c'est la qu'il remet le
 * ciblage des pistes et les points d'entree / sortie.
 */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) root.ADDrive = mod;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function pause(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  /**
   * @param {{ call: function, cancelled: function(): boolean, openJournal: function, log: function,
   *           stepMs: number, journalMs: number, now?: function(): number }} deps
   * @returns {function(string, function(object): void, string=): Promise<object>}
   */
  function create(deps) {
    var now = deps.now || Date.now;

    return function drive(prefix, onStep, backupName) {
      var journal = deps.openJournal();
      var written = 0; // lignes de l'hote deja ecrites pendant les etapes
      var nextMark = now() + deps.journalMs;

      function mark(st) {
        var t = now();
        if (st.finished || t < nextMark) return;
        nextMark = t + deps.journalMs;
        journal.add(['  ' + new Date().toLocaleTimeString('fr-FR') + '  ' + (st.phase || prefix) + ' ' + st.done + ' / ' + st.total]);
      }

      function step() {
        if (deps.cancelled()) return deps.call(prefix + '_cancel');
        return deps.call(prefix + '_step', [String(deps.stepMs)]).then(function (st) {
          if (!st.ok) return deps.call(prefix + '_cancel');
          var fresh = st.log || [];
          written += fresh.length;
          journal.add(fresh);
          mark(st);
          onStep(st);
          if (st.finished) return deps.call(prefix + '_finish');
          return pause(10).then(step);
        });
      }

      function closed(fin) {
        var lines = (fin.log || []).concat(fin.error ? ['erreur : ' + fin.error] : []);
        journal.add(lines.slice(written));
        deps.log(lines.concat(journal.file ? ['journal : ' + journal.file] : []));
        return fin;
      }

      function crashed(reason) {
        var e = reason instanceof Error ? reason : new Error(String(reason));
        journal.add(['INTERROMPU : ' + e.message]);
        return deps.call(prefix + '_cancel').then(closed, function () {
          return {};
        }).then(function (fin) {
          e.changed = fin.modified !== false; // sans reponse de l'hote, on suppose le pire
          e.backupName = fin.backupName || backupName || '';
          throw e;
        });
      }

      return step().then(closed).catch(crashed);
    };
  }

  return { create: create };
});
