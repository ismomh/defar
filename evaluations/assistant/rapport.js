// Compte rendu d'une mesure du banc d'essai, et comparaison de deux mesures.
import { FORMAT_MESURE } from './banc.js';

const somme = (l) => l.reduce((a, b) => a + b, 0);
const moyenne = (l) => (l.length ? somme(l) / l.length : 0);
const nombre = (n, d = 1) => n.toFixed(d).replace('.', ',');

/** Les mesures demandées par la conception, sur des essais. */
export function resumer(essais) {
  const tenues = essais.flatMap((e) => e.attentes);
  return {
    essais: essais.length,
    reussis: essais.filter((e) => e.reussi).length,
    issues: essais.filter((e) => e.issueConforme).length,
    valides: essais.filter((e) => e.valide).length,
    attentes: tenues.filter((a) => a.tenue).length, attentesTotal: tenues.length,
    scenariosVerts: essais.filter((e) => e.valide && !e.scenariosRouges.length).length,
    horsPerimetre: somme(essais.map((e) => e.horsPerimetre.length)),
    refusees: somme(essais.map((e) => e.refusees)),
    tronquees: somme(essais.map((e) => e.tronquees)),
    tours: moyenne(essais.map((e) => e.tours ?? 0)),
    duree: moyenne(essais.map((e) => e.duree)),
    cout: moyenne(essais.map((e) => e.cout ?? 0)),
  };
}

const LIGNES = [
  ['Essais réussis', (r) => `${r.reussis} sur ${r.essais}`],
  ['Issue conforme', (r) => `${r.issues} sur ${r.essais}`],
  ['Modèle valide', (r) => `${r.valides} sur ${r.essais}`],
  ['Attentes tenues', (r) => `${r.attentes} sur ${r.attentesTotal}`],
  ['Scénarios existants verts', (r) => `${r.scenariosVerts} sur ${r.essais}`],
  ['Lignes hors périmètre', (r) => `${r.horsPerimetre}`],
  ['Propositions refusées', (r) => `${r.refusees}`],
  ['Réponses tronquées', (r) => `${r.tronquees}`],
  ['Tours par essai', (r) => nombre(r.tours)],
  ['Durée par essai (s)', (r) => nombre(r.duree, 0)],
  ['Coût par essai (USD)', (r) => nombre(r.cout, 2)],
];

export function decrireCondition(c = {}) {
  return [c.version ?? 'version inconnue', c.modele, `effort ${c.effort}`, c.operations === 'a-la-demande' ? 'opérations lues à la demande' : 'opérations servies d\'office'].filter(Boolean).join(', ');
}

/** Ce qui a manqué à un essai, en une ligne. */
export function manques(e) {
  return [
    ...(e.arret ? [e.arret] : []), ...(!e.issueConforme ? [`issue : ${e.issue}`] : []), ...(e.erreur ? [e.erreur] : []), ...(!e.intact ? ['le projet a été modifié sans l\'analyste'] : []),
    ...(e.valide ? e.attentes.filter((a) => !a.tenue).map((a) => `${a.libelle} : ${a.manque}`) : []),
    ...(e.scenariosRouges.length ? [`scénarios rouges : ${e.scenariosRouges.join(', ')}`] : []), ...(e.horsPerimetre.length ? [`hors périmètre : ${e.horsPerimetre.join(', ')}`] : []),
    ...(!e.reussi && e.attentesModifiees ? [`attentes de scénarios changées : ${e.attentesModifiees}`] : []),
  ].join(' ; ');
}

const tableau = (lignes) => { const [t, ...r] = lignes; return [t, t.map(() => '---'), ...r].map((l) => `| ${l.join(' | ')} |`).join('\n'); };

/** Une mesure, ou plusieurs côte à côte (Markdown). Des mesures aux essais différents ne se comparent que cas par cas. */
export function rapport(mesures) {
  for (const m of mesures) if (m?.format !== FORMAT_MESURE) throw new Error(`ce fichier n'est pas une mesure du banc d'essai (${FORMAT_MESURE})`);
  const resumes = mesures.map((m) => resumer(m.cas.flatMap((c) => c.essais)));
  const noms = mesures.map((_, i) => (mesures.length > 1 ? `Mesure ${i + 1}` : 'Mesure'));
  const cas = [...new Map(mesures.flatMap((m) => m.cas.map((c) => [c.id, c.titre])))];
  return [
    ...mesures.map((m, i) => `${noms[i]} : ${decrireCondition(m.condition)} ; ${m.date.slice(0, 10)}${m.depense !== undefined ? ` ; ${nombre(m.depense, 2)} USD dépensés sur ${m.coutMax}` : ''}${m.interrompue ? ' ; INTERROMPUE par le plafond' : ''}`),
    '', tableau([['', ...noms], ...LIGNES.map(([titre, f]) => [titre, ...resumes.map(f)])]),
    '', tableau([['Cas réussis', ...noms], ...cas.map(([id, titre]) => [titre, ...mesures.map((m) => { const e = m.cas.find((c) => c.id === id)?.essais ?? []; return e.length ? `${e.filter((x) => x.reussi).length} sur ${e.length}` : 'non joué'; })])]),
    ...mesures.flatMap((m, i) => { const rates = m.cas.flatMap((c) => c.essais.map((e, n) => [c, n, e])).filter(([, , e]) => !e.reussi); return rates.length ? ['', `${noms[i]}, essais non réussis :`, ...rates.map(([c, n, e]) => `- ${c.titre}, essai ${n + 1} : ${manques(e)}`)] : []; }),
  ].join('\n');
}
