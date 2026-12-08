// Famille « cloisonnement » : accès direct refusé à ce qu'une liste ne montre pas (lire, modifier,
// déclencher une transition, supprimer un enregistrement qu'un autre persona voit).
import { cheminDe } from './contexte.js';

export async function controlerCloisonnement({ modele, personas, entites, appel, noter, dire, reinitialiser, lister }) {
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
        const essais = [
          ['GET', `${cheminDe(ref)}/${id}`, null, 'lire'],
          ['PATCH', `${cheminDe(ref)}/${id}`, {}, 'modifier'],
          ...(transition ? [['POST', `${cheminDe(ref)}/${id}/transitions/${transition}`, {}, `déclencher « ${transition} » sur`]] : []),
          ['DELETE', `${cheminDe(ref)}/${id}`, null, 'supprimer'],
        ];
        let ecrit = false;
        for (const [methode, chemin, corps, verbe] of essais) {
          const r = await appel(methode, chemin, { persona: persona.id, corps });
          noter('cloisonnement', `${persona.id} ne peut pas ${verbe} un enregistrement de ${ref} qu'il ne voit pas (${attendu})`, r.status === attendu, `enregistrement ${tous.get(id)?._display ?? id} — réponse : ${dire(r)}`);
          if (r.status >= 200 && r.status < 300 && methode !== 'GET') ecrit = true;
        }
        // Une écriture passée à tort a changé les données : on repart du jeu d'essai, et les identifiants relevés ne valent plus.
        if (ecrit) { await reinitialiser(); break; }
      }
    }
  }
}
