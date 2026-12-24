// Panneau d'historique de l'aperçu « Ce que verra l'utilisateur » (docs/conception-documents.md, section 11,
// « Studio », et étape 9 de la section 12 ; docs/studio.md, « Historique dans l'aperçu »).
//
// L'historique d'un enregistrement ne s'écrit qu'aux actes (src/execution/historique.js) : le jeu d'essai, que
// lisent les écrans de l'aperçu, n'en a pas. Le panneau joue donc un scénario ordinaire (jamais tenu à l'écart) qui
// crée un enregistrement de l'entité de l'écran, sur un moteur de référence neuf, comme l'aperçu d'un document, puis
// lit le journal de cet enregistrement tel que le persona de l'aperçu le lit (GET …/_history, mêmes droits que la
// fiche). Les entrées sont dites en phrases, comme le panneau « Historique » du client web
// (clients/web/src/ecrans/Historique.tsx), avec les libellés et les personnes figés à l'acte.
import { resoudre } from '../references.js';
import { creerFormat } from '../maquettes/format.js';
import { jouerPuisLire } from '../approbation.js';
import { personasDuJeuDEssai, scenariosQuiCreent } from './fiche-document.js';

/** Entrées lues au plus (une page de l'API, TAILLE_MAXIMALE de src/execution/historique.js). */
const ENTREES_AU_PLUS = 200;

const enListe = (l) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et de ${l.at(-1)}`);
const ISSUES_D_ETAPE = { approved: 'approuvée', rejected: 'rejetée', skipped: 'passée (non requise)' };
const ISSUES_DE_CIRCUIT = { approved: 'approuvé', rejected: 'rejeté', cancelled: 'annulé' };

/** Libellé d'une entité du modèle résolu (singulier), sa référence à défaut. */
export const libelleDeLEntite = (modele, ref) => {
  const l = modele.entities?.[ref]?.label;
  return (l && typeof l === 'object' ? l.singular : l) ?? ref;
};

/** L'entité (référence « module:Entité » du modèle résolu) a-t-elle un cycle de vie ? */
export const aUnHistorique = (modele, ref) => Boolean(ref) && (modele.workflows ?? []).some((w) => w.entity === ref);

/**
 * Choix du panneau pour une entité « module:Entité » : les scénarios ordinaires qui en créent un enregistrement, les
 * personas du jeu d'essai, et le choix proposé d'office (le premier scénario, son premier enregistrement nommé).
 */
export function choixDeLHistorique(espace, ref) {
  const [module, nom] = String(ref).split(':');
  const entite = resoudre(`${module}:${nom}`, module);
  const scenarios = scenariosQuiCreent(espace, entite);
  const premier = scenarios[0] ?? null;
  return { scenarios, personas: personasDuJeuDEssai(espace), parDefaut: premier ? { scenario: premier.id, enregistrement: premier.enregistrements[0] } : null };
}

/** Phrase d'une entrée servie, avec ses libellés figés (même texte que le client web). */
export function phraseDeLEntree(entree, voisines = []) {
  switch (entree.kind) {
    case 'created':
      // Création par une reprise de données : la reprise et l'état écrit (sans transition).
      if (entree.source === 'import') return `Créée par reprise « ${entree.importLabel ?? entree.import ?? ''} »${entree.toLabel ?? entree.to ? ` : état ${entree.toLabel ?? entree.to}` : ''}`;
      return 'Création';
    case 'transition':
      return `« ${entree.transitionLabel ?? entree.transition} » : ${entree.fromLabel ?? entree.from} → ${entree.toLabel ?? entree.to}`;
    case 'migrated':
      return `Mise à jour de l'application : l'état « ${entree.fromLabel ?? entree.from} » devient « ${entree.toLabel ?? entree.to} »`;
    case 'step': {
      const circuit = entree.circuitLabel ? ` (${entree.circuitLabel})` : '';
      return `Étape « ${entree.stepLabel ?? entree.step ?? `n° ${entree.rank}`} »${circuit} ${ISSUES_D_ETAPE[entree.outcome] ?? entree.outcome ?? ''}`.trim();
    }
    case 'closed': {
      const libelle = entree.circuitLabel ?? voisines.find((e) => e.kind === 'step' && e.run === entree.run && e.circuitLabel)?.circuitLabel;
      const nom = libelle ? `« ${libelle} » ` : '';
      if (entree.closedBy === 'deleted') return `Circuit ${nom}annulé : l'enregistrement est supprimé`;
      if (entree.closedBy === 'update') return `Circuit ${nom}annulé : l'application a été mise à jour`;
      return `Circuit ${nom}clos : ${ISSUES_DE_CIRCUIT[entree.outcome] ?? entree.outcome ?? ''}`;
    }
    default:
      return String(entree.kind ?? '');
  }
}

/**
 * Entrées servies par l'API, dites pour la page : { sorte, issue?, phrase, valeurs: ["Libellé : valeur"], par, le }.
 * Les valeurs sont mises en forme comme dans les maquettes (src/maquettes/format.js), l'instant dans le fuseau de
 * l'application.
 */
export function entreesEnClair(modele, ref, entrees) {
  const format = creerFormat(modele.app?.locale, modele.enums);
  const membres = modele.entities[ref]?.members ?? {};
  return entrees.map((e) => ({
    sorte: e.kind,
    ...(e.outcome ? { issue: e.outcome } : {}),
    phrase: phraseDeLEntree(e, entrees),
    valeurs: Object.entries(e.values ?? {}).map(([nom, v]) => {
      const m = membres[nom] ?? {};
      const texte = format.valeur(v, m);
      return texte === '' ? null : `${m.label ?? nom} : ${texte}`;
    }).filter(Boolean),
    par: `${e.by?.label ?? ''}${e.onBehalfOf ? `, en remplacement de ${e.onBehalfOf.label}` : ''}`,
    ...(e.roles?.length ? { qualite: `en qualité de ${enListe(e.roles.map((r) => r.label))}` } : {}),
    le: format.instant(e.at),
  }));
}

/**
 * Historique d'un enregistrement de l'entité `ref` nommé par le scénario, à la fin de ce scénario, tel que le lit le
 * persona : { ok: true, entrees, total } ou { ok: false, raison }. `execution` : { modele, essai, ressources,
 * implementations } (le contexte de l'aperçu partagé, src/studio/apercu.js).
 */
export async function historiqueALaFinDuScenario(execution, { entite: ref, scenario, enregistrement, persona }) {
  const { modele } = execution;
  if (!modele.entities?.[ref]) return { ok: false, raison: `l'objet « ${ref} » n'existe pas dans le modèle résolu` };
  if (!aUnHistorique(modele, ref)) return { ok: false, raison: `l'objet « ${libelleDeLEntite(modele, ref)} » n'a pas de cycle de vie : il n'a pas d'historique` };
  const qui = execution.essai?.personas?.[persona]?.label ?? persona;
  const r = await jouerPuisLire(execution, { scenario, enregistrement, persona }, async (instance, appel) => {
    if (instance.entity && instance.entity !== ref) throw new Error(`l'enregistrement « ${enregistrement} » du scénario n'est pas un « ${libelleDeLEntite(modele, ref)} »`);
    const h = await appel('GET', `/api/data/${ref.replace(':', '/')}/${instance.id}/_history`, { persona, requete: { size: ENTREES_AU_PLUS } });
    if (h.status === 404 || h.status === 403) {
      // Un enregistrement supprimé n'a plus d'historique lisible (404, docs/contrat-api.md, « Historique ») : ce
      // n'est pas une question de droits. L'observation du jeu d'essai, sans contrôle de droits, le distingue.
      const o = await appel('POST', '/api/essai/observer', { corps: { entity: ref, id: instance.id, paths: [] } });
      if (o.status < 400 && o.corps?.exists === false) throw new Error(`l'enregistrement « ${enregistrement} » est supprimé à la fin du scénario : son historique n'est plus lisible (contrat d'API)`);
      throw new Error(`${qui} ne lit pas cet enregistrement à la fin du scénario, donc pas son historique (${h.status})`);
    }
    if (h.status >= 400) throw new Error(`l'historique n'est pas lu pour ${qui} (${h.status}${h.corps?.title ? ` : ${h.corps.title}` : ''})`);
    return h.corps;
  });
  if (!r.ok) return r;
  const { items = [], total = items.length } = r.valeur ?? {};
  return { ok: true, entrees: entreesEnClair(modele, ref, items), total };
}
