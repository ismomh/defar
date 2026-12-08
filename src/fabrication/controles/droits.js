// Famille « droits » : matrice des droits par entité — chaque persona, chaque entité, chaque attribut,
// refus compris (métadonnées, liste, valeurs par défaut, création).
import { cheminDe, droitsSur, niveauMaximal, atteinteParComposition } from './contexte.js';

const aUnCircuit = (modele, ref) => modele.workflows.some((w) => w.entity === ref && Object.keys(w.approvals ?? {}).length > 0);

export async function controlerDroits({ modele, personas, entites, appel, noter, dire, reinitialiser }) {
  await reinitialiser();
  for (const persona of personas) {
    const meta = await appel('GET', '/api/meta/app', { persona: persona.id });
    noter('droits', `${persona.id} : les métadonnées de l'application sont servies`, meta.status === 200, `réponse : ${dire(meta)}`);
    for (const ref of entites) {
      const droits = droitsSur(modele, persona.module, ref);
      const e = modele.entities[ref];
      const servie = meta.corps?.entities?.[ref];
      // Une entité de composition se sert avec son parent, même sans droit propre (docs/contrat-api.md).
      const parComposition = !droits.length && atteinteParComposition(modele, persona.module, ref);
      const attendue = droits.length > 0 || parComposition;
      noter('droits', `${persona.id} : ${ref} ${attendue ? 'figure' : 'ne figure pas'} dans les métadonnées${parComposition ? ' (lignes d\'une composition)' : ''}`, Boolean(servie) === attendue);

      const liste = await appel('GET', cheminDe(ref), { persona: persona.id, requete: { size: 5 } });
      if (!droits.length) {
        noter('droits', `${persona.id} ne peut pas lister ${ref} (403)`, liste.status === 403, `réponse : ${dire(liste)}`);
      } else if (noter('droits', `${persona.id} peut lister ${ref}`, liste.status === 200, `réponse : ${dire(liste)}`)) {
        for (const [nom, m] of Object.entries(e.members)) {
          if (m.hidden) continue;
          const niveau = niveauMaximal(droits, nom);
          if (servie) {
            const sert = servie.members?.[nom];
            noter('droits', `${persona.id} : ${ref}.${nom} est ${niveau === 'none' ? 'absent des' : 'présent dans les'} métadonnées`, niveau === 'none' ? !sert : Boolean(sert));
            const modifiable = niveau === 'write' && !m.readOnly && !m.state && !(m.kind === 'attribute' && m.computed);
            if (sert) noter('droits', `${persona.id} : ${ref}.${nom} est annoncé en ${modifiable ? 'écriture' : 'lecture seule'}`, sert.access === (modifiable ? 'write' : 'read'), `annoncé : ${sert.access}`);
          }
          // Un approbateur voit en lecture tout l'enregistrement qu'il doit juger : l'absence ne se vérifie pas là.
          if (niveau === 'none' && !aUnCircuit(modele, ref)) {
            const fuite = (liste.corps.items ?? []).find((x) => Object.hasOwn(x, nom));
            noter('droits', `${persona.id} ne reçoit jamais ${ref}.${nom}`, !fuite, `présent dans l'enregistrement ${fuite?.id}`);
          }
        }
      }

      const peutCreer = droits.some((d) => d.create);
      const defauts = await appel('GET', `${cheminDe(ref)}/defaults`, { persona: persona.id });
      noter('droits', `${persona.id} ${peutCreer ? 'obtient' : 'n\'obtient pas'} les valeurs par défaut de ${ref}`, peutCreer ? defauts.status === 200 : defauts.status === 403, `réponse : ${dire(defauts)}`);
      // Une création vide : le droit se juge avant la validation.
      const creation = await appel('POST', cheminDe(ref), { persona: persona.id, corps: {} });
      if (peutCreer) noter('droits', `${persona.id} a le droit de créer ${ref} (la création vide n'est refusée que par la validation)`, [201, 422].includes(creation.status), `réponse : ${dire(creation)}`);
      else noter('droits', `${persona.id} ne peut pas créer ${ref} (403)`, creation.status === 403, `réponse : ${dire(creation)}`);
      if (creation.status >= 200 && creation.status < 300) await reinitialiser();
    }
  }
}
