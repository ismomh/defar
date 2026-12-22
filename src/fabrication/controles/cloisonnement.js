// Famille « cloisonnement » : accès direct refusé à ce qu'une liste ne montre pas (lire, modifier,
// déclencher une transition, supprimer, et par les voies détournées : validations à blanc, éléments liés, conditions d'un
// écran) un enregistrement qu'un autre persona voit.
import { cheminDe, dire, parcourirEcran } from './contexte.js';

export async function controlerCloisonnement({ modele, personas, entites, appel, noter, reinitialiser, lister }) {
  await reinitialiser();
  for (const ref of entites) {
    const vus = new Map();
    for (const persona of personas) vus.set(persona.id, await lister(persona, ref));
    const tous = new Map();
    for (const items of vus.values()) for (const x of items ?? []) tous.set(x.id, x);
    for (const persona of personas) {
      const siens = vus.get(persona.id);
      const sansAcces = siens === null;
      const invisibles = [...tous.keys()].filter((id) => sansAcces || !siens.some((x) => x.id === id)).slice(0, 3);
      const attendu = sansAcces ? 403 : 404;
      for (const id of invisibles) {
        const transition = modele.workflows.find((w) => w.entity === ref)?.transitions[0]?.id;
        const relation = Object.entries(modele.entities[ref].members).find(([, m]) => m.kind === 'relation' && !m.hidden && ['oneToMany', 'manyToMany'].includes(m.relation))?.[0];
        // Conditions d'un écran que le persona ouvre : l'id du brouillon désigne un enregistrement (sans « when », il n'est pas lu).
        const fonctionnalites = new Set(persona.module.flatMap((r) => modele.moduleRoles[r]?.features ?? []));
        const ecran = Object.entries(modele.screens).find(([, s]) => s.entity === ref && fonctionnalites.has(s.feature) && parcourirEcran(s.content, { retenu: (_, corps) => Boolean(corps.when) }).length)?.[0];
        const essais = [
          ['GET', `${cheminDe(ref)}/${id}`, null, 'lire'],
          ['PATCH', `${cheminDe(ref)}/${id}`, {}, 'modifier'],
          ...(transition ? [['POST', `${cheminDe(ref)}/${id}/transitions/${transition}`, {}, `déclencher « ${transition} » sur`]] : []),
          ...(transition ? [['POST', `${cheminDe(ref)}/${id}/transitions/${transition}/validate`, {}, `valider à blanc « ${transition} » sur`]] : []),
          ['POST', `${cheminDe(ref)}/validate`, { id }, 'valider à blanc (corps avec id)'],
          ...(relation ? [['GET', `${cheminDe(ref)}/${id}/${relation}`, null, `lire « ${relation} » par`]] : []),
          ...(ecran ? [['POST', `/api/screens/${ecran.replace(':', '/')}/conditions`, { id }, `évaluer les conditions de ${ecran} sur`]] : []),
          ['DELETE', `${cheminDe(ref)}/${id}`, null, 'supprimer'],
        ];
        let ecrit = false;
        for (const [methode, chemin, corps, verbe] of essais) {
          const r = await appel(methode, chemin, { persona: persona.id, corps });
          noter(`${persona.id} ne peut pas ${verbe} un enregistrement de ${ref} qu'il ne voit pas (${attendu})`, r.status === attendu, `enregistrement ${tous.get(id)?._display ?? id} — réponse : ${dire(r)}`);
          if (r.status >= 200 && r.status < 300 && methode !== 'GET') ecrit = true;
        }
        // Une écriture passée à tort a changé les données : on repart du jeu d'essai, et les identifiants relevés ne valent plus.
        if (ecrit) { await reinitialiser(); break; }
      }
    }
  }
}
