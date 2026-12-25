/* FirstCut - signale quand Premiere ne repond plus aux scripts.
 *
 * Il arrive que Premiere garde un appel en attente sans rien afficher : le bouton
 * tourne alors sans fin. On surveille les seules lectures, qui repondent
 * normalement tout de suite. L'export audio, la sauvegarde et la coupe peuvent
 * durer des minutes en marchant tres bien : on ne dit rien pour eux.
 *
 * L'appel n'est ni annule ni relance : s'il finit par revenir, le travail reprend.
 */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) root.ADHostWatch = mod;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var QUICK_CALLS = ['ADR_getInfo', 'ADR_getLayout', 'ADZ_listClips', 'ADB_projectInfo'];

  /**
   * @param {{ call: function, onChange: function(boolean): void, delayMs: number,
   *           setTimer?: function, clearTimer?: function }} deps
   * @returns {function(string, string[]=): Promise<object>} meme signature que deps.call
   */
  function create(deps) {
    var setTimer = deps.setTimer || function (cb, ms) { return setTimeout(cb, ms); };
    var clearTimer = deps.clearTimer || function (id) { clearTimeout(id); };
    var late = 0; // appels en retard et toujours sans reponse

    return function watchedCall(fn, args) {
      var reply = deps.call(fn, args);
      if (QUICK_CALLS.indexOf(fn) < 0) return reply;

      var isLate = false;
      var timer = setTimer(function () {
        isLate = true;
        if (++late === 1) deps.onChange(true);
      }, deps.delayMs);

      function settled() {
        clearTimer(timer);
        if (isLate && --late === 0) deps.onChange(false);
      }

      return reply.then(function (res) {
        settled();
        return res;
      }, function (e) {
        settled();
        throw e;
      });
    };
  }

  return { create: create };
});
