/* FirstCut - bilan d'une decoupe, en clair.
 *
 * Module pur : il prend ce que rend l'hote (ADR_finish...) et rend le texte a
 * afficher. La regle qui compte : on n'ecrit « la timeline n'a pas ete modifiee »
 * que si l'hote le declare (modified === false), jamais par deduction.
 */
(function (root, factory) {
  var mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  if (root) root.ADCutReport = mod;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function p2(v) {
    return v < 10 ? '0' + v : '' + v;
  }

  function fmtDur(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    var s = Math.round(sec);
    var h = Math.floor(s / 3600);
    var m = Math.floor(s / 60) % 60;
    return (h ? h + ':' + p2(m) : '' + m) + ':' + p2(s % 60);
  }

  function fmtSec(sec) {
    return (Math.round(sec * 10) / 10).toFixed(1).replace('.', ',') + ' s';
  }

  /**
   * Etat de la timeline apres un arret, et comment revenir en arriere.
   * @param {{ modified?: boolean, backupName?: string }} fin
   * @returns {string}
   */
  function stateHint(fin) {
    if (fin.modified === false) return '\nLa timeline n\'a pas été modifiée.';
    return '\nLa timeline a été modifiée : ' +
      (fin.backupName ? 'repars de la sauvegarde « ' + fin.backupName + ' ».' : 'annule dans Premiere (Ctrl+Z).');
  }

  /** Coupes tombees a cote et laissees en place, ou ''. */
  function straysLine(fin) {
    return fin.strays && fin.strays.length ? '\nCoupe(s) en trop laissée(s) sur la timeline : ' + fin.strays.join(', ') + '.' : '';
  }

  function describeStop(fin) {
    var done = [];
    if (fin.extracted) done.push(fin.extracted + ' silence(s) retiré(s) en partant de la fin');
    if (fin.razorDone) done.push(fin.razorDone + ' coupe(s)');
    if (fin.removed) done.push(fin.removed + ' clip(s) retiré(s)');
    return {
      kind: 'error',
      text:
        (fin.code === 'CANCELLED' ? 'Découpe interrompue.' : 'Découpe arrêtée : ' + (fin.error || 'erreur inconnue')) +
        (done.length ? '\nDéjà fait : ' + done.join(', ') + '.' : '') +
        straysLine(fin) + stateHint(fin)
    };
  }

  function headline(fin, stats) {
    var pl = stats.count > 1 ? 's' : '';
    if (fin.mode === 'delete') {
      return stats.count + ' silence' + pl + ' supprimé' + pl + ' · ' + fmtSec(fin.removedSeconds) + ' retirées · ' +
        fmtDur(stats.totalSec) + ' → ' + fmtDur(stats.keptSec);
    }
    if (fin.mode === 'delete_keep_spaces') return stats.count + ' silence' + pl + ' retiré' + pl + ', espaces laissés en place.';
    if (fin.mode === 'mute') return stats.count + ' silence' + pl + ' rendu' + pl + ' muet' + pl + '.';
    var cuts = fin.razorDone > 1 ? 's' : '';
    return fin.razorDone + ' point' + cuts + ' de coupe posé' + cuts + '.';
  }

  /** Ce que l'utilisateur doit verifier apres une decoupe allee au bout. */
  function warnings(fin) {
    var out = '';
    if (fin.mismatch > 0) {
      out += '\nAttention : le contrôle final relève ' + fin.mismatch +
        ' écart(s) entre la timeline et le plan. Vérifie la synchronisation image / son.\n' +
        (fin.mismatchNotes || []).slice(0, 4).join('\n');
    }
    if (fin.linkSkipped) {
      out += '\nLiens interrompus : les liens image / son de ' + fin.linkSkipped + ' morceau(x) n\'ont pas été contrôlés ni rétablis.';
    }
    if (fin.relinkFailed) {
      out += '\nAttention : ' + fin.relinkFailed + ' morceau(x) n\'ont pas pu être reliés à leur son (voir le journal).';
    }
    if (fin.marksLost) out += '\nLes points d\'entrée et de sortie de la séquence n\'ont pas pu être remis comme avant : vérifie-les.';
    return out;
  }

  /**
   * Bilan d'une decoupe.
   * @param {object} fin  reponse de ADR_finish / ADR_cancel
   * @param {{ count: number, totalSec: number, keptSec: number }} stats
   * @returns {{ kind: 'ok'|'warn'|'error', text: string }}
   */
  function describe(fin, stats) {
    if (!fin.ok) return describeStop(fin);
    var warn = warnings(fin);
    var info = '';
    if (fin.relinked) info += '\nLiens image / son rétablis sur ' + fin.relinked + ' morceau' + (fin.relinked > 1 ? 'x' : '') + '.';
    if (fin.linksOff) info += '\nJ-Cut / L-Cut : image et son ne se coupent pas au même endroit, les morceaux ne sont pas reliés.';
    info += straysLine(fin);
    if (fin.backupName) info += '\nSauvegarde intacte dans le projet : « ' + fin.backupName + ' ».';
    if (fin.lockedSkipped && fin.lockedSkipped.length) {
      var line = 'Pistes verrouillées non touchées : ' + fin.lockedSkipped.join(', ') + '.';
      if (fin.mode === 'delete' && fin.removedSeconds > 0) {
        warn += '\n' + line + ' Elles n\'ont pas été raccourcies : elles sont maintenant décalées par rapport au reste.';
      } else info += '\n' + line;
    }
    return { kind: warn ? 'warn' : 'ok', text: (warn ? '' : 'Terminé. ') + headline(fin, stats) + warn + info };
  }

  return { describe: describe, stateHint: stateHint, straysLine: straysLine, fmtDur: fmtDur, fmtSec: fmtSec };
});
