// « Et maintenant ? » (docs/conception-aider-l-analyste.md, section 2) : ce qu'il reste à faire pour qu'un élément qu'on
// vient de créer serve à quelqu'un. Calculé dans le modèle, jamais retenu : ce qui est fait autrement compte comme fait.
// Module pur : ni écriture, ni état.
import { resoudre } from '../references.js';
import { ecransDuCycle } from './fiches-saisie.js';

const tab = (x) => (x === undefined || x === null ? [] : [].concat(x));
const objet = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const FICHIER = /^modules\/([^/]+)\/features\/([^/]+)\/(.+)\.json$/;
const nomLocal = (ref, module) => { if (typeof ref !== 'string') return null; const e = resoudre(ref, module); return e.module === module ? e.nom : null; };

// ---- Objet ---------------------------------------------------------------------------------------------------------

/** Objets d'un module qu'un écran montre : le sien, ceux de ses listes et de ses chiffres, et les lignes qu'une fiche contient. */
function objetsMontres(espace, module) {
  const vus = new Set();
  const suivre = (x) => { if (Array.isArray(x)) x.forEach(suivre); else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { if (k === 'entity') { const n = nomLocal(y, module); if (n) vus.add(n); } suivre(y); } };
  for (const [f, doc] of espace.fichiers) { const m = FICHIER.exec(f); if (m?.[1] === module && m[3].startsWith('screens/')) suivre(doc); }
  const entites = objet(espace.fichiers.get(`modules/${module}/domain.json`)?.entities);
  // Les lignes d'une fiche se saisissent et se lisent dans la sienne.
  for (const e of Object.values(entites)) for (const r of Object.values(objet(e?.relations))) if (r?.composition) { const n = nomLocal(r.target, module); if (n) vus.add(n); }
  return vus;
}
const rolesDe = (espace, module) => Object.entries(objet(espace.fichiers.get(`modules/${module}/roles.json`)?.roles));
const accesDe = (d) => (typeof d === 'string' ? d : d?.access);
const lisentObjet = (espace, module, nom) => rolesDe(espace, module).filter(([, r]) => ['read', 'write'].includes(accesDe(objet(r?.entities)[nom])));
const aDesLignes = (espace, module, nom) => [...espace.fichiers].some(([f, d]) => f.startsWith(`modules/${module}/data/`) && d?.entity === nom && d.rows?.length);
const estRelie = (espace, module, nom) => Object.entries(objet(espace.fichiers.get(`modules/${module}/domain.json`)?.entities)).some(([n, e]) => Object.values(objet(e?.relations)).some((r) => n === nom || nomLocal(r?.target, module) === nom));

function suitesDUnObjet(espace, { module, nom }) {
  const e = espace.fichiers.get(`modules/${module}/domain.json`)?.entities?.[nom];
  if (!e) return null;
  const roles = rolesDe(espace, module);
  const lisent = lisentObjet(espace, module, nom);
  return {
    titre: e.label?.singular ?? nom,
    suites: [
      { cle: 'ecrans', necessaire: true, fait: objetsMontres(espace, module).has(nom), titre: 'Créer sa liste et sa fiche', accompli: 'Il a ses écrans', detail: 'Sans écran, personne ne le voit. Le menu et les droits viennent avec.' },
      { cle: 'droits', necessaire: true, fait: lisent.length > 0, titre: 'Dire qui le lit et le tient à jour', accompli: `Lu par ${lisent.map(([n, r]) => `« ${r.label ?? n} »`).slice(0, 3).join(', ')}${lisent.length > 3 ? '…' : ''}`, detail: roles.length ? 'Sans droit, il reste invisible, même avec un écran.' : 'Ce module n\'a pas encore de rôle : créez-en un d\'abord.', roles: roles.map(([n, r]) => ({ nom: n, label: r?.label ?? n })) },
      { cle: 'donnees', fait: aDesLignes(espace, module, nom), titre: 'Ajouter des données d\'essai', accompli: 'Il a des données d\'essai', detail: 'Collez quelques lignes d\'un tableur pour l\'essayer avec du contenu.' },
      { cle: 'relier', facultatif: true, fait: estRelie(espace, module, nom), titre: 'Le relier à un autre objet', accompli: 'Il est relié', detail: 'Pour passer d\'une fiche à l\'autre.' },
    ],
  };
}

// ---- Bouton d'un cycle de vie --------------------------------------------------------------------------------------

/** Une transition que quelqu'un déclenche d'un bouton : ni le système, ni la décision d'un circuit. */
const aSonBouton = (w, t) => !t.system && !t.approval && !Object.values(objet(w.approvals)).some((c) => c?.onReject === t.id);
function suitesDUneTransition(espace, { module, fonctionnalite, cycle, nom }) {
  const w = espace.fichiers.get(`modules/${module}/features/${fonctionnalite}/${cycle}.json`);
  const t = tab(w?.transitions).find((x) => x?.id === nom);
  const entite = nomLocal(w?.entity, module);
  if (!t || !entite) return null;
  const ecrans = ecransDuCycle(espace, module, entite);
  const poses = ecrans.filter((e) => e.transitions.includes(nom));
  const roles = rolesDe(espace, module);
  const qui = tab(t.roles).map((r) => `« ${roles.find(([n]) => n === r)?.[1]?.label ?? r} »`);
  const bouton = aSonBouton(w, t);
  return {
    titre: t.label ?? nom,
    suites: [
      ...(bouton ? [{ cle: 'montrer', necessaire: true, fait: poses.length > 0, titre: 'Le montrer sur la fiche', accompli: `Montré sur ${poses.map((e) => `« ${e.titre} »`).join(' et ')}`, detail: ecrans.length ? 'Sans bouton à l\'écran, personne ne peut faire ce pas.' : 'Cet objet n\'a pas encore de fiche : créez-la d\'abord.', ecrans: ecrans.length, entite }] : []),
      ...(t.system || t.approval ? [] : [{ cle: 'qui', fait: qui.length > 0, titre: 'Dire qui peut s\'en servir', accompli: `Réservé à ${qui.join(', ')}`, detail: 'Pour l\'instant, toute personne qui peut modifier la fiche.', roles: roles.map(([n, r]) => ({ nom: n, label: r?.label ?? n })) }]),
      { cle: 'prevenir', facultatif: true, fait: tab(t.onComplete).some((a) => a?.notify), titre: 'Prévenir quelqu\'un', accompli: 'Quelqu\'un est prévenu', detail: 'Un message part quand le pas est franchi.' },
    ],
  };
}

/** Suites d'un élément : { titre, suites: [{ cle, titre, accompli, detail, fait, necessaire?, facultatif?, roles? }] } ; null pour une autre sorte. */
export function suitesDe(espace, element) {
  return element.sorte === 'entite' ? suitesDUnObjet(espace, element) : element.sorte === 'transition' ? suitesDUneTransition(espace, element) : null;
}

/**
 * Ce qui attend encore avant de servir, pour l'accueil : [{ element, titre, detail }]. Seulement le nécessaire : un objet
 * que rien ne montre et qui n'a aucune donnée, un bouton qu'aucun écran ne porte. Un objet qui a des données sans écran
 * (les exercices, les services) se remplit par une reprise : c'est un choix, pas un oubli.
 */
export function restes(espace) {
  const sortie = [];
  for (const module of tab(espace.fichiers.get('app.json')?.modules?.local).map((m) => (typeof m === 'string' ? m : m?.name))) {
    const montres = objetsMontres(espace, module);
    for (const [nom, e] of Object.entries(objet(espace.fichiers.get(`modules/${module}/domain.json`)?.entities))) {
      if (e?.referenceList || montres.has(nom) || aDesLignes(espace, module, nom)) continue;
      sortie.push({ element: { sorte: 'entite', module, nom }, titre: e?.label?.singular ?? nom, detail: 'Cet objet n\'a pas encore d\'écran.' });
    }
    for (const [f, w] of espace.fichiers) {
      const m = FICHIER.exec(f);
      if (m?.[1] !== module || m[3].includes('/') || w?.type !== 'workflow') continue;
      const entite = nomLocal(w.entity, module);
      if (!entite || !montres.has(entite)) continue;
      const poses = new Set(ecransDuCycle(espace, module, entite).flatMap((e) => e.transitions));
      for (const t of tab(w.transitions)) if (t?.id && aSonBouton(w, t) && !poses.has(t.id)) sortie.push({ element: { sorte: 'transition', module, fonctionnalite: m[2], cycle: m[3], nom: t.id }, titre: t.label ?? t.id, detail: 'Aucun écran ne montre ce bouton.' });
    }
  }
  return sortie;
}
