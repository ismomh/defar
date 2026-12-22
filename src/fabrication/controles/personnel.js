// Famille « personnel » : tâches et notifications ne sont servies qu'à la personne qu'elles concernent. Les transitions
// que les personas peuvent déclencher sont jouées une fois chacune, puis :
//  - les tâches de l'enregistrement sont exactement chez les personnes attendues (awaiting, POST /api/essai/observer) ;
//  - les compteurs (…/count) sont ceux des listes ;
//  - chacun ne voit que ses notifications, en liste comme une à une, et ne marque lue que les siennes (404 sinon).
import { cheminDe, dire } from './contexte.js';
import { valeursExigees } from './historique.js';

export async function controlerPersonnel({ modele, personas, appel, noter, reinitialiser, lister }) {
  const loginDe = (p) => String(p.login ?? p.id);
  const ids = (r) => (r.corps?.items ?? []).map((x) => x.id);
  const lire = (persona, chemin) => appel('GET', chemin, { persona: persona.id, requete: { size: 200 } });

  async function juger({ ref, x, quoi }) {
    const observe = await appel('POST', '/api/essai/observer', { corps: { entity: ref, id: x.id, paths: [] } });
    const attendus = new Set((observe.corps?.awaiting ?? []).map(String));
    const parties = (await appel('GET', '/api/essai/notifications', {})).corps?.items ?? [];
    const recues = new Map();
    for (const persona of personas) {
      const taches = await lire(persona, '/api/tasks');
      const sienne = (taches.corps?.items ?? []).some((t) => t.entity === ref && t.record?.id === x.id);
      const attendue = attendus.has(loginDe(persona));
      noter(`${quoi}, ${persona.id} ${attendue ? 'a' : 'n\'a pas'} de tâche sur l'enregistrement`, taches.status === 200 && sienne === attendue, `attendus : ${[...attendus].join(', ') || 'personne'} ; réponse : ${dire(taches)}`);
      const nombre = await appel('GET', '/api/tasks/count', { persona: persona.id });
      noter(`${quoi}, le compteur de tâches de ${persona.id} est le total de sa liste`, nombre.status === 200 && nombre.corps?.count === taches.corps?.total, `compteur : ${nombre.corps?.count}, liste : ${taches.corps?.total}`);

      const notifications = await lire(persona, '/api/notifications');
      recues.set(persona, new Set(ids(notifications)));
      const siennes = parties.filter((n) => String(n.to) === loginDe(persona) && (n.channels ?? ['inApp']).includes('inApp')).length;
      noter(`${quoi}, ${persona.id} reçoit ses notifications et elles seules (${siennes})`, notifications.status === 200 && notifications.corps?.total === siennes, `servies : ${notifications.corps?.total} ; réponse : ${dire(notifications)}`);
      const nonLues = await appel('GET', '/api/notifications/count', { persona: persona.id });
      noter(`${quoi}, le compteur de notifications de ${persona.id} est celui de ses non lues`, nonLues.status === 200 && nonLues.corps?.count === (notifications.corps?.items ?? []).filter((n) => !n.read).length, `compteur : ${nonLues.corps?.count}`);
    }
    const [destinataire, siennes] = [...recues].find(([, s]) => s.size) ?? [];
    if (!destinataire) return;
    const [id] = siennes;
    const marquer = (persona) => appel('POST', `/api/notifications/${id}/read`, { persona: persona.id });
    const etranger = [...recues].find(([, s]) => !s.has(id))?.[0];
    const lue = await appel('GET', `/api/notifications/${id}`, { persona: destinataire.id });
    noter(`${quoi}, ${destinataire.id} lit sa notification (200)`, lue.status === 200 && lue.corps?.id === id, `réponse : ${dire(lue)}`);
    if (etranger) {
      const vue = await appel('GET', `/api/notifications/${id}`, { persona: etranger.id });
      noter(`${quoi}, ${etranger.id} ne lit pas une notification de ${destinataire.id} (404)`, vue.status === 404, `réponse : ${dire(vue)}`);
      const r = await marquer(etranger);
      noter(`${quoi}, ${etranger.id} ne marque pas lue une notification de ${destinataire.id} (404)`, r.status === 404, `réponse : ${dire(r)}`);
    }
    const r = await marquer(destinataire);
    noter(`${quoi}, ${destinataire.id} marque lue sa notification (204)`, r.status === 204, `réponse : ${dire(r)}`);
  }

  for (const w of modele.workflows ?? []) {
    const ref = w.entity;
    const jouees = new Set();
    await reinitialiser();
    for (const persona of personas) {
      for (const x of (await lister(persona, ref)) ?? []) {
        for (const tid of x._allowed?.transitions ?? []) {
          const t = w.transitions.find((y) => y.id === tid);
          if (!t || jouees.has(tid)) continue;
          const valeurs = await valeursExigees(modele, modele.entities[ref], t, persona, lister);
          if (valeurs === null) continue;
          const corps = { _version: x._version, ...(Object.keys(valeurs).length ? { values: valeurs } : {}) };
          const r = await appel('POST', `${cheminDe(ref)}/${x.id}/transitions/${tid}`, { persona: persona.id, corps });
          if (r.status < 200 || r.status >= 300) continue;
          jouees.add(tid);
          await juger({ ref, x, quoi: `après « ${tid} » par ${persona.id} sur « ${x._display ?? x.id} » (${ref})` });
          await reinitialiser();
        }
      }
    }
  }
}
