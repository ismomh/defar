// Bon de livraison (docs/fabrication.md) : ce qui a été vérifié, par quoi, avec quel résultat — et ce
// qui ne l'a pas été. Il remplace la relecture du code : c'est lui qu'on signe.
import { primitivesEnMarkdown } from './bon-primitives.js';
import { capacitesEnMarkdown } from './bon-capacites.js';
import { parametresEnMarkdown } from './bon-parametres.js';
import { cloisonnementEnMarkdown } from './bon-cloisonnement.js';
import { courrielsEnMarkdown } from './bon-courriels.js';
import { historiqueEnMarkdown } from './bon-historique.js';
import { journalEnMarkdown } from './bon-journal.js';
import { actionsGroupeesEnMarkdown } from './bon-actions-groupees.js';
import { remplacementsEnMarkdown } from './bon-remplacements.js';
import { documentsEnMarkdown } from './bon-documents.js';
import { miseAJourEnMarkdown } from './bon-mise-a-jour.js';
import { repriseEnMarkdown } from './bon-reprise.js';

const MARQUES = { réussi: '✔', échoué: '✘', 'non exécuté': '—' };
const duree = (ms) => (ms === undefined ? '' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const cellule = (texte) => String(texte ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
const scenarios = (liste) => (liste.length ? liste.map((s) => `${s.ok === null ? '—' : s.ok ? '✔' : '✘'} ${s.id}`).join('<br>') : '—');
const elements = (liste) => (liste?.length ? liste.map((e) => `\`${e}\``).join('<br>') : '—');

/** Le bon de livraison en Markdown. */
export function bonEnMarkdown(bon) {
  const l = [];
  const app = bon.application;
  l.push(`# Bon de livraison — ${app ? `${app.label} ${app.version}` : 'application inconnue'}`);
  l.push('');
  l.push('| | |');
  l.push('|---|---|');
  l.push(`| Verdict | **${bon.verdict[0].toUpperCase()}${bon.verdict.slice(1)}** |`);
  l.push(`| Date | ${bon.date} |`);
  l.push(`| Cible | ${cellule(bon.cible.nom)}${bon.cible.description ? ` — ${cellule(bon.cible.description)}` : ''} |`);
  if (bon.modele) {
    l.push(`| Modèle | ${bon.modele.entites} entités, ${bon.modele.ecrans} écrans, ${bon.modele.regles} règles, ${bon.modele.workflows} workflow(s), ${bon.modele.scenarios} scénarios, ${bon.modele.partiesAImplementer} partie(s) à implémenter |`);
    l.push(`| Empreinte du modèle | \`${bon.modele.empreinte}\` |`);
    if (bon.modele.capacites) l.push(`| Format du modèle | ${bon.modele.format} — capacités requises : ${bon.modele.capacites.map((c) => `\`${c}\``).join(', ') || 'aucune'} ; ${bon.modele.minuteurs} minuteur(s), ${bon.modele.services} service(s) |`);
  }
  l.push(`| Fabrique | ${bon.fabrique.nom} ${bon.fabrique.version} |`);
  l.push('');

  l.push('## Ce qui a été vérifié');
  l.push('');
  l.push('| Rang | Contrôle | Résultat | Durée |');
  l.push('|---|---|---|---|');
  for (const r of bon.rangs) l.push(`| ${r.rang} | ${cellule(r.titre)} | ${MARQUES[r.statut]} ${r.statut}${r.resume ? ` — ${cellule(r.resume)}` : ''} | ${duree(r.duree)} |`);
  l.push('');
  const rang4 = bon.rangs.find((r) => r.rang === 4 && r.details?.familles);
  if (rang4) {
    l.push('Contrôles dérivés du modèle, par famille :');
    l.push('');
    for (const [famille, f] of Object.entries(rang4.details.familles)) l.push(`- ${famille} : ${f.reussis} sur ${f.total}`);
    l.push('');
  }
  const enEchec = bon.rangs.filter((r) => r.echecs?.length);
  if (enEchec.length) {
    l.push('### Échecs');
    l.push('');
    for (const r of enEchec) {
      l.push(`Rang ${r.rang} — ${r.titre} :`);
      l.push('');
      for (const e of r.echecs.slice(0, 50)) l.push(`- ${e}`);
      if (r.echecs.length > 50) l.push(`- … et ${r.echecs.length - 50} autre(s)`);
      l.push('');
    }
  }

  l.push('## Parties à implémenter');
  l.push('');
  if (!bon.ilots.length) {
    l.push(bon.rangs.find((r) => r.rang === 5)?.statut === 'non exécuté' ? 'Non vérifiées : le rang 5 n\'a pas été exécuté.' : 'Aucune : tout le comportement de l\'application vient du modèle.');
  } else {
    l.push('Le seul code propre à l\'application. Un scénario tenu à l\'écart n\'est pas montré à qui écrit l\'implémentation.');
    l.push('');
    l.push('| Élément | Usage | Écrite par | Scénarios | Scénarios tenus à l\'écart | Verdict |');
    l.push('|---|---|---|---|---|---|');
    for (const i of bon.ilots) {
      const relecture = i.provenance?.relecture?.par ? `, relue par ${i.provenance.relecture.par}${i.provenance.relecture.date ? ` (${i.provenance.relecture.date.slice(0, 10)})` : ''}` : '';
      const auteur = i.provenance ? `${i.provenance.auteur ?? 'non consigné'}${i.provenance.date ? ` (${i.provenance.date.slice(0, 10)})` : ''}${relecture}` : i.verdict === 'fournie par la plateforme' ? 'la plateforme' : i.fichiers.length ? 'non consigné' : '—';
      l.push(`| \`${i.element}\` | ${i.usage} | ${cellule(auteur)} | ${scenarios(i.scenarios)} | ${scenarios(i.scenariosEcartes)} | ${i.verdict} |`);
    }
    l.push('');
    l.push('Empreintes des implémentations :');
    l.push('');
    for (const i of bon.ilots) for (const f of i.fichiers) l.push(`- \`${f.fichier}\` : \`${f.empreinte}\``);
  }
  l.push('');

  if (bon.capacites) l.push(...capacitesEnMarkdown(bon));
  if (bon.primitives) l.push(...primitivesEnMarkdown(bon.primitives));
  if (bon.parametres) l.push(...parametresEnMarkdown(bon.parametres));
  if (bon.cloisonnement) l.push(...cloisonnementEnMarkdown(bon.cloisonnement));
  if (bon.historique) l.push(...historiqueEnMarkdown(bon.historique));
  if (bon.journal) l.push(...journalEnMarkdown(bon.journal));
  if (bon.actionsGroupees) l.push(...actionsGroupeesEnMarkdown(bon.actionsGroupees));
  if (bon.remplacements) l.push(...remplacementsEnMarkdown(bon.remplacements));
  if (bon.courriels) l.push(...courrielsEnMarkdown(bon.courriels));
  if (bon.documents) l.push(...documentsEnMarkdown(bon.documents));
  if (bon.reprise) l.push(...repriseEnMarkdown(bon.reprise));
  if (bon.miseAJour) l.push(...miseAJourEnMarkdown(bon.miseAJour));

  if (bon.exigences) {
    l.push('## Exigences du besoin');
    l.push('');
    const couvertes = bon.exigences.filter((e) => e.verdict === 'couverte').length;
    l.push(`${couvertes} exigence(s) couverte(s) sur ${bon.exigences.length}. Une exigence est couverte quand au moins un scénario qui la vérifie réussit sur la cible, et qu'aucun n'échoue ; des scénarios verts ne prouvent que ce qu'ils testent.${bon.tracabilite?.rang === 1 ? ' **L\'application n\'a pas joué les scénarios : les résultats ci-dessous sont ceux du moteur de référence (rang 1).**' : ''}`);
    l.push('');
    l.push('| Exigence | Réalisée par | Scénarios | Verdict |');
    l.push('|---|---|---|---|');
    for (const e of bon.exigences) {
      const verts = e.scenarios.filter((s) => s.ok === true).length;
      const verdict = e.verdict === 'couverte' ? `couverte par ${verts} scénario(s) vert(s)` : e.controles ? `${e.verdict} par un scénario (${e.controles} contrôle(s) du rang 4 réussis sur ce qui la réalise)` : e.verdict;
      l.push(`| **${e.id}** ${cellule(e.texte)}${e.note ? `<br>_${cellule(e.note)}_` : ''} | ${elements(e.elements)} | ${scenarios(e.scenarios)} | ${verdict} |`);
    }
    l.push('');
  }
  if (bon.hypotheses) {
    l.push('## Hypothèses à confirmer');
    l.push('');
    const aConfirmer = bon.hypotheses.filter((h) => h.statut === 'à confirmer').length;
    l.push(bon.hypotheses.length
      ? `${aConfirmer} hypothèse(s) à confirmer sur ${bon.hypotheses.length}, prises pendant le cadrage ; chacune non confirmée est une réserve. Les hypothèses confirmées et rejetées figurent aussi, pour mémoire (une hypothèse rejetée encore mise en œuvre est une réserve).`
      : 'Aucune hypothèse n\'est consignée.');
    l.push('');
    if (bon.hypotheses.length) {
      l.push('| Hypothèse | Prise par | Exigences | Statut | Tenue par |');
      l.push('|---|---|---|---|---|');
      for (const h of bon.hypotheses) l.push(`| **${h.id}** ${cellule(h.texte)} | ${h.origine} | ${h.exigences.join(', ') || '—'} | ${h.statut}${h.motif ? ` (${cellule(h.motif)})` : ''} | ${scenarios(h.scenarios)} |`);
      l.push('');
    }
  }

  l.push('## Réserves');
  l.push('');
  if (bon.reserves.length) for (const r of bon.reserves) l.push(`- ${r}`);
  else l.push('Aucune.');
  l.push('');

  l.push('## Hors du champ de cette vérification');
  l.push('');
  for (const h of bon.horsChamp) l.push(`- ${h}`);
  l.push('');

  l.push('## Signatures');
  l.push('');
  l.push('| Rôle | Nom | Date | Signature |');
  l.push('|---|---|---|---|');
  l.push('| Analyste — le modèle et ses scénarios disent ce qui est attendu | | | |');
  l.push('| Responsable applicatif — mise en production | | | |');
  l.push('');
  return l.join('\n');
}
