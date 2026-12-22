// Famille « exclusions » (docs/conception-exclusion-approbateurs.md, décision 13) : personnes écartées des
// approbateurs d'un circuit (excludeApprovers), en boîte noire. Le jeu d'essai est rechargé avec une ligne de plus
// (given), dans l'état d'où part la transition à approuver, dont la relation citée désigne tour à tour chaque
// persona ; le chargement ouvre le circuit. Un persona approbateur quand la ligne désigne quelqu'un d'autre :
//  - n'est plus attendu quand elle le désigne, n'a ni tâche ni canDecide, et son accord est refusé (403, ou 404 si
//    la ligne ne lui est plus visible : cas d'un rôle qui ne lit que les demandes en attente de sa décision) ;
//  - laisse alors l'étape en attente, jamais passée, même s'il en était le seul approbateur.
// Seuls les approbateurs attendus dès l'ouverture se contrôlent (ceux de la première étape d'un circuit séquentiel, de
// toutes en parallèle) ; les attendus se déduisent du modèle et du jeu d'essai, jamais du moteur de référence.
import { cheminDe, dire } from './contexte.js';
import { lignesDuJeu } from './rattachements.js';

const NOM = 'controle-exclusion';
const TEXTES = new Set(['text', 'string', 'longText']);
const NOMBRES = new Set(['integer', 'decimal', 'amount', 'percent']);

/** Une ligne de l'entité dans l'état donné, d'après une ligne du jeu d'essai, sinon remplie d'office ; ou null. */
export function ligneDeBase(modele, jeu, ref, champEtat, etat, nomDeLigne = NOM) {
  const { members, key } = modele.entities[ref];
  const modeleDeLigne = jeu.lignes(ref)[0];
  const ligne = structuredClone(modeleDeLigne ?? {});
  for (const [nom, m] of Object.entries(members)) {
    const obligatoire = (m.required || nom === key) && m.default === undefined && !m.computed;
    if (m.sequence) delete ligne[nom];
    else if (m.kind === 'attribute' && (nom === key || m.unique) && TEXTES.has(m.type) && (obligatoire || ligne[nom] !== undefined)) ligne[nom] = 'CTRL-EXCLUSION'.slice(0, m.maxLength ?? 99);
    else if (ligne[nom] !== undefined || !obligatoire || nom === champEtat) continue;
    else if (m.kind === 'relation') {
      const cible = m.composition ? null : jeu.lignes(m.target)[0]?.[modele.entities[m.target]?.key];
      if (cible === undefined || cible === null) return null;
      ligne[nom] = ['manyToOne', 'oneToOne'].includes(m.relation) ? cible : [cible];
    } else if (TEXTES.has(m.type)) ligne[nom] = 'Contrôle'.slice(0, m.maxLength ?? 99);
    else if (m.type === 'date') ligne[nom] = '2030-01-15';
    else if (m.type === 'datetime') ligne[nom] = '2030-01-15T09:00';
    else if (NOMBRES.has(m.type)) ligne[nom] = m.min ?? 1;
    else if (m.type === 'boolean') ligne[nom] = false;
    else return null;
  }
  return { ...ligne, _ref: nomDeLigne, [champEtat]: etat };
}

export async function controlerExclusions({ modele, essai, personas, appel, noter, reinitialiser }) {
  const { entity: entitePersonnes, login } = modele.app?.auth?.user ?? {};
  const jeu = lignesDuJeu(modele, essai);
  for (const w of modele.workflows ?? []) {
    for (const t of w.transitions.filter((x) => w.approvals?.[x.approval]?.excludeApprovers)) {
      const circuit = w.approvals[t.approval];
      for (const relation of circuit.excludeApprovers) {
        const sujet = `${w.entity}, circuit « ${circuit.label ?? t.approval} », ${relation}`;
        const impossible = (detail) => noter(`${sujet} : l'exclusion se joue sur le jeu d'essai`, false, detail);
        const base = ligneDeBase(modele, jeu, w.entity, w.stateField, t.from[0]);
        const cle = modele.entities[entitePersonnes]?.key;
        const fiches = new Map(personas.map((p) => [p.id, jeu.lignes(entitePersonnes).find((l) => String(l[login]) === String(p.login ?? p.id))?.[cle]]));
        const connus = personas.filter((p) => fiches.get(p.id) !== undefined);
        if (!base) { impossible(`ajoutez au jeu d'essai une ligne de ${w.entity}`); continue; }

        /** Charge la ligne qui désigne le persona ; rend l'identifiant et les personnes attendues. */
        const charger = async (persona) => {
          const { refs } = await reinitialiser({ given: [{ entity: w.entity, rows: [{ ...base, [relation]: fiches.get(persona.id) }] }] });
          const { id } = refs[NOM];
          const vu = await appel('POST', '/api/essai/observer', { corps: { entity: w.entity, id, paths: [] } });
          return { id, attendus: (vu.corps?.awaiting ?? []).map(String) };
        };
        const consulter = (persona, id) => appel('GET', `${cheminDe(w.entity)}/${id}`, { persona: persona.id });
        const lire = async (persona, id) => (await consulter(persona, id)).corps;
        const parPersona = new Map();
        try {
          for (const p of connus) parPersona.set(p, (await charger(p)).attendus);
        } catch (e) {
          impossible(`${e.message} ; ajoutez au jeu d'essai une ligne de ${w.entity} qui se charge dans l'état ${t.from[0]}`);
          continue;
        }
        const nomme = (p) => String(p.login ?? p.id);
        // Approbateurs quand la ligne désigne quelqu'un d'autre : [persona, cet autre].
        const approbateurs = connus.map((p) => [p, connus.find((q) => q !== p && parPersona.get(q).includes(nomme(p)))]).filter(([, q]) => q);
        if (!approbateurs.length) {
          impossible('aucun persona n\'est approbateur dès l\'ouverture du circuit : donnez-en un au jeu d\'essai');
          continue;
        }
        for (const [p, autre] of approbateurs) {
          const temoin = await lire(p, (await charger(autre)).id);
          noter(`${sujet} : ${p.id} peut décider quand la ligne désigne ${autre.id}`, temoin?._approval?.canDecide === true, `canDecide : ${JSON.stringify(temoin?._approval?.canDecide)}`);
          const { id, attendus } = await charger(p);
          const vue = await consulter(p, id);
          const x = vue.corps;
          const taches = await appel('GET', '/api/tasks', { persona: p.id });
          const tache = (taches.corps?.items ?? []).some((y) => y.record?.id === id);
          noter(`${sujet} : ${p.id}, que la ligne désigne, n'est pas attendu (ni tâche, ni canDecide)`,
            !attendus.includes(nomme(p)) && taches.status === 200 && !tache && x?._approval?.canDecide !== true,
            `attendus : ${attendus.join(', ') || 'personne'} ; tâche : ${tache} ; canDecide : ${JSON.stringify(x?._approval?.canDecide)}`);
          // Étapes que le persona aurait à décider : jamais passées. Une désignation par règle ne se déduit pas du modèle.
          const siennes = circuit.steps.map((s, i) => ({ s, i })).filter(({ s }) => !s.when && (p.module.includes(s.approver?.role) || (s.approver?.user !== undefined && String(s.approver.user) === nomme(p))));
          if (siennes.length && x?._approval?.steps) {
            const statuts = siennes.map(({ i }) => x._approval.steps[i]?.status);
            noter(`${sujet} : l'étape de ${p.id}, que la ligne désigne, attend et n'est pas passée`, !statuts.includes('skipped'), `étapes : ${statuts.join(', ')}`);
          }
          const r = await appel('POST', `${cheminDe(w.entity)}/${id}/transitions/${t.id}`, { persona: p.id, corps: {} });
          const attendu = vue.status === 404 ? 404 : 403;
          noter(`${sujet} : l'accord de ${p.id}, que la ligne désigne, est refusé (${attendu})`, r.status === attendu, `réponse : ${dire(r)}`);
        }
      }
    }
  }
}
