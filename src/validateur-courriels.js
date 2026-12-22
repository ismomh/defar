// Courriels au validateur (docs/conception-courriels.md, C5 ; docs/validateur.md, « Courriels »), après les modules :
// courriel-revele-membre, un message au canal email, adressé à un rôle, cite un membre que ce rôle ne lit pas. Les
// messages sont rendus sans tenir compte des droits du destinataire ; hors de l'application, plus rien ne le rattrape.
import { pointeur } from './anomalies.js';
import { CANAL_COURRIEL, contenuTu } from './courriels.js';
import { niveauDuRole, suiteCachee, suivreChemin } from './validateur-documents.js';
import { cheminsDuModele } from './validateur-execution.js';

/** Rôles du module à qui les actions notify de ses circuits adressent chaque modèle : modèle → Set(rôles). */
function rolesParModele(v, m) {
  const roles = new Map();
  for (const { document: w } of v.etat(m).workflows ?? []) {
    for (const { notify } of (w.transitions ?? []).flatMap((t) => t.onComplete ?? [])) {
      if (typeof notify?.to?.role !== 'string' || !m.roles?.roles?.[notify.to.role]) continue;
      if (!roles.has(notify.template)) roles.set(notify.template, new Set());
      roles.get(notify.template).add(notify.to.role);
    }
  }
  return roles;
}

export function verifierCourriels(v) {
  if (contenuTu(v.app)) return; // le courriel ne cite rien
  for (const m of v.modules.values()) {
    if (!v.examinable(m.nom) || !m.notifications) continue;
    for (const [modele, roles] of rolesParModele(v, m)) {
      const def = m.notifications.notifications[modele];
      if (!def?.entity || !(def.channels ?? []).includes(CANAL_COURRIEL)) continue;
      for (const partie of ['subject', 'body']) {
        for (const chemin of new Set(cheminsDuModele(def[partie]))) {
          const { membres } = suivreChemin(v, m, def.entity, chemin);
          for (const role of roles) {
            const r = m.roles.roles[role];
            const cache = membres.find((x, i) => (i === 0 ? niveauDuRole(r, x.nomEntite, x.nom) === 'none' : suiteCachee(v, m, role, x)));
            if (cache) {
              v.avertissement('courriel-revele-membre', m.fichiers.notifications, pointeur('notifications', modele, partie),
                `le rôle « ${role} » reçoit par courriel « {{${chemin}}} », alors qu'il ne lit pas « ${cache.nomEntite}.${cache.nom} » (à « none », ou sans droit sur « ${cache.nomEntite} »)`);
            }
          }
        }
      }
    }
  }
}
