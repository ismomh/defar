#!/usr/bin/env node
// Contrôle d'un annuaire réel avant le pilote (docs/pilote-temps-1.md, section 2) : l'organigramme tient-il dans les
// hypothèses du modèle (docs/conception-cloisonnement.md, décision 3 ; DA-04) ?
//
// Il s'exécute sur le poste de la personne qui détient les fichiers, sans réseau, et n'écrit rien. Le compte rendu ne
// cite aucune valeur : des nombres et des numéros de ligne seulement. Il peut donc être recopié dans une
// conversation, ce que les fichiers ne peuvent pas (docs/usage-ia.md, niveau 3).
//
//   node scripts/verifier-annuaire.mjs <structures.csv> <agents.csv> [--encodage windows-1252] [--separateur ","]
//
// Colonnes attendues : celles des reprises « structures » et « agents » de examples/pilote-formulaires.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { lireFichier } from '../src/tableur/index.js';
import { dateSelonFormat } from '../src/tableur/conversions.js';

export const COLONNES = {
  structures: ['Code', 'Libellé', 'Niveau', 'Structure parente', 'Responsable'],
  agents: ['Matricule', 'Nom complet', 'Courriel', 'Structure', 'Fonction', 'Poste', "Date d'embauche", 'Prise de service'],
};
const NIVEAUX = ['Direction', 'Service', 'Site', 'Antenne', 'Unité'];

/** Lignes d'un fichier : [{ ligne, <colonne>: texte }]. Une erreur ne cite que des noms de colonnes attendues. */
function lire(octets, sorte, { encoding, separator }) {
  let lu;
  try {
    lu = lireFichier(octets, { format: 'csv', encoding, separator }, { colonnes: COLONNES[sorte] });
  } catch (e) {
    // Sans ligne d'en-tête, la première ligne lue est une donnée : un en-tête en double n'est jamais cité.
    throw new Error(`fichier des ${sorte} : ${e.code === 'colonne-en-double' ? 'deux en-têtes identiques, ou ligne d\'en-tête absente' : e.message}`);
  }
  const illisibles = lu.lignes.filter((l) => l.erreur).map((l) => l.numero);
  const rangees = lu.lignes.filter((l) => !l.erreur).map((l) => ({ ligne: l.numero, ...Object.fromEntries(COLONNES[sorte].map((c) => [c, l.cellules[c] ?? ''])) }));
  return { rangees, illisibles };
}

/** Contrôle les deux fichiers. Rend { effectifs, bloquants, aRegarder } : [{ texte, lignes }], sans aucune valeur. */
export function verifierAnnuaire(octetsStructures, octetsAgents, { encoding = 'utf-8', separator = ';' } = {}) {
  const s = lire(octetsStructures, 'structures', { encoding, separator });
  const a = lire(octetsAgents, 'agents', { encoding, separator });
  const bloquants = [];
  const aRegarder = [];
  const noter = (liste, texte, lignes) => { if (lignes.length) liste.push({ texte, lignes: lignes.map((l) => l.ligne ?? l) }); };
  const indexer = (rangees, cle) => {
    const parCle = new Map();
    const doublons = [];
    for (const r of rangees) {
      if (!r[cle]) continue;
      if (parCle.has(r[cle])) doublons.push(r); else parCle.set(r[cle], r);
    }
    return { parCle, doublons };
  };
  const structures = indexer(s.rangees, 'Code');
  const agents = indexer(a.rangees, 'Matricule');
  const parent = (x) => structures.parCle.get(x['Structure parente']);
  /** Chaîne des structures parentes, de la plus proche à la racine ; null si elle boucle. */
  const ascendance = (x) => {
    const chaine = [];
    const vues = new Set([x]);
    for (let p = parent(x); p; p = parent(p)) {
      if (vues.has(p)) return null;
      vues.add(p);
      chaine.push(p);
    }
    return chaine;
  };
  const lisibles = [...structures.parCle.values()];
  const personnes = [...agents.parCle.values()];

  noter(bloquants, 'Structures : ligne au mauvais nombre de colonnes', s.illisibles);
  noter(bloquants, 'Agents : ligne au mauvais nombre de colonnes', a.illisibles);
  noter(bloquants, 'Structures : code ou libellé vide', s.rangees.filter((x) => !x.Code || !x['Libellé']));
  noter(bloquants, 'Structures : code déjà employé plus haut', structures.doublons);
  noter(bloquants, `Structures : niveau vide ou inconnu (attendu : ${NIVEAUX.join(', ')})`, s.rangees.filter((x) => !NIVEAUX.includes(x.Niveau)));
  noter(bloquants, 'Structures : la structure parente n\'est pas dans le fichier', lisibles.filter((x) => x['Structure parente'] && !parent(x)));
  noter(bloquants, 'Structures : boucle dans les structures parentes', lisibles.filter((x) => ascendance(x) === null));
  noter(bloquants, 'Structures : le responsable n\'est pas dans le fichier des agents', lisibles.filter((x) => x.Responsable && !agents.parCle.has(x.Responsable)));
  noter(bloquants, 'Agents : matricule, nom ou structure vide', a.rangees.filter((x) => !x.Matricule || !x['Nom complet'] || !x.Structure));
  noter(bloquants, 'Agents : matricule déjà employé plus haut (une personne n\'a qu\'un rattachement)', agents.doublons);
  noter(bloquants, 'Agents : la structure n\'est pas dans le fichier des structures', personnes.filter((x) => x.Structure && !structures.parCle.has(x.Structure)));
  const dateFausse = (t) => t !== '' && !dateSelonFormat(t, 'DD/MM/YYYY');
  noter(bloquants, 'Agents : date illisible (attendu : JJ/MM/AAAA)', a.rangees.filter((x) => dateFausse(x["Date d'embauche"]) || dateFausse(x['Prise de service'])));

  const racines = lisibles.filter((x) => !x['Structure parente']);
  if (racines.length !== 1) aRegarder.push({ texte: `Structures sans parente : ${racines.length} (une seule attendue, la direction générale)`, lignes: racines.map((x) => x.ligne) });
  const niveaux = (x) => (ascendance(x) ?? []).map((p) => p.Niveau);
  noter(aRegarder, 'Antenne qui ne dépend d\'aucun site : la décision 3 (antennes sous leur site) ne tient pas pour elle', lisibles.filter((x) => x.Niveau === 'Antenne' && !niveaux(x).includes('Site')));
  noter(aRegarder, 'Site placé sous un autre site', lisibles.filter((x) => x.Niveau === 'Site' && niveaux(x).includes('Site')));
  noter(aRegarder, 'Structure à plus d\'un niveau sous son site : le contrôle du bénéficiaire de F3 est à étendre', lisibles.filter((x) => niveaux(x).indexOf('Site') > 0));
  noter(aRegarder, 'Structure sans responsable : ses agents dépendent du responsable de la structure parente', lisibles.filter((x) => !x.Responsable));
  noter(aRegarder, 'Structure dont le responsable est rattaché ailleurs', lisibles.filter((x) => agents.parCle.has(x.Responsable) && agents.parCle.get(x.Responsable).Structure !== x.Code));
  noter(aRegarder, 'Structure dont le responsable en dirige aussi une autre', lisibles.filter((x) => x.Responsable && lisibles.some((y) => y !== x && y.Responsable === x.Responsable)));
  // Même parcours que rh-socle:managerOf : premier responsable, en remontant, qui n'est pas la personne elle-même.
  const sansResponsable = personnes.filter((p) => {
    const sienne = structures.parCle.get(p.Structure);
    return sienne && ![sienne, ...(ascendance(sienne) ?? [])].some((x) => agents.parCle.has(x.Responsable) && x.Responsable !== p.Matricule);
  });
  noter(aRegarder, 'Agent sans aucun responsable au-dessus de lui (normal pour la seule tête de l\'organisation)', sansResponsable);
  noter(aRegarder, 'Agent sans fonction ou sans date d\'embauche : il ne pourra pas soumettre F2', personnes.filter((x) => !x.Fonction || !x["Date d'embauche"]));

  return {
    effectifs: { structures: s.rangees.length, agents: a.rangees.length, parNiveau: Object.fromEntries(NIVEAUX.map((n) => [n, lisibles.filter((x) => x.Niveau === n).length])) },
    bloquants, aRegarder,
  };
}

/** Compte rendu en texte, sans aucune valeur des fichiers. */
export function compteRendu({ effectifs, bloquants, aRegarder }) {
  const MAX = 20;
  const ligne = ({ texte, lignes }) => `  - ${texte} : ${lignes.length} (ligne${lignes.length > 1 ? 's' : ''} ${lignes.slice(0, MAX).join(', ') || '—'}${lignes.length > MAX ? '…' : ''})`;
  return [
    `Annuaire : ${effectifs.structures} structure(s), ${effectifs.agents} agent(s)`,
    `Niveaux : ${Object.entries(effectifs.parNiveau).map(([n, c]) => `${n} ${c}`).join(', ')}`,
    `À corriger avant la reprise : ${bloquants.length || 'rien'}`, ...bloquants.map(ligne),
    `À regarder : ${aRegarder.length || 'rien'}`, ...aRegarder.map(ligne),
    'Ce compte rendu ne contient ni nom, ni matricule, ni code : il peut être recopié tel quel.',
  ].join('\n');
}

function principal(args) {
  const option = (nom, defaut) => { const i = args.indexOf(nom); return i < 0 ? defaut : args.splice(i, 2)[1]; };
  const encoding = option('--encodage', 'utf-8');
  const separator = option('--separateur', ';');
  if (args.length !== 2) {
    console.error('Usage : node scripts/verifier-annuaire.mjs <structures.csv> <agents.csv> [--encodage windows-1252] [--separateur ","]');
    return 2;
  }
  try {
    const octets = args.map((chemin, i) => {
      try { return readFileSync(chemin); } catch { throw new Error(`${i ? 'fichier des agents' : 'fichier des structures'} introuvable ou illisible`); }
    });
    const bilan = verifierAnnuaire(...octets, { encoding, separator });
    console.log(compteRendu(bilan));
    return bilan.bloquants.length ? 1 : 0;
  } catch (e) {
    console.error(`Contrôle impossible : ${e.message}`);
    return 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = principal(process.argv.slice(2));
