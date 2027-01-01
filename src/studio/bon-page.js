// Page exportée d'un bon de livraison (maquette UX-A) : un seul fichier HTML, sans script, à joindre à un dossier ou à
// transmettre à qui n'a pas le studio. Les scénarios tenus à l'écart n'y figurent pas, même par leur nom : la page peut
// finir sous les yeux de qui écrit le code d'une règle.
import { CSS_REVUE, POLITIQUE, dateLisible, jetonsAtelier } from './revue.js';
import { CSS_WF_STATIQUE } from './wf-statique.js';

const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
const PASTILLES = { reussi: 'success', reserve: 'warning', echoue: 'error' };
const pastille = (etat, t) => `<span class="w-pastille est-${PASTILLES[etat] ?? 'neutral'}">${echapper(t)}</span>`;
const tableau = (entetes, lignes) => `<div class="w-table"><table><thead><tr>${entetes.map((h) => `<th scope="col">${echapper(h)}</th>`).join('')}</tr></thead><tbody>${lignes.map((l) => `<tr>${l.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/** Verdict d'un bon : [texte, état]. */
export function verdictDuBon(b) {
  if (b.verdict === 'non conforme') return ['Non conforme', 'echoue'];
  if (b.perime) return ['Périmé', 'reserve'];
  if (b.verdict === 'conforme') return ['Conforme', 'reussi'];
  return b.conforme ? ['Conforme avec réserves', 'reserve'] : ['Incomplet', 'reserve'];
}

/** Nom du fichier : bon-de-livraison-<version>.html (la version du manifeste, réduite à des caractères de nom de fichier). */
export const nomFichierBon = (version, extension = 'html') => `bon-de-livraison-${String(version ?? 'sans-version').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60)}.${extension}`;

/** Les noms des scénarios tenus à l'écart (`ecartes` : « module:id ») retirés d'un texte. */
function masquer(texte, ecartes) {
  let t = String(texte ?? '');
  for (const id of ecartes) t = t.split(id).join('scénario tenu à l\'écart');
  return t;
}

/** @param {{ bon: object, ecartes?: Iterable<string>, date: string }} e  `bon` : un bon décrit (decrireBon, bon.js) */
export function pageDuBon({ bon: b, ecartes = [], date }) {
  const { clair, sombre } = jetonsAtelier();
  // Du plus long au plus court : un identifiant peut en commencer un autre.
  const ids = [...ecartes].sort((x, y) => y.length - x.length);
  const texte = (t) => echapper(masquer(t, ids));
  const [verdict, etat] = verdictDuBon(b);
  const titre = `Bon de livraison · ${b.application ?? 'Application'}${b.version ? ` ${b.version}` : ''}`;
  const visibles = b.echecs?.lignes.filter((l) => !l.tenuAEcart) ?? [];
  const caches = (b.echecs?.lignes.length ?? 0) - visibles.length;
  const echecs = b.echecs ? `<h2>Ce qui a échoué</h2><p>${echapper(b.echecs.verification)}</p><ul class="r-resumes">${visibles.map((l) => `<li><strong>${texte(l.titre)}</strong>${l.detail ? `<br>${texte(l.detail)}` : ''}</li>`).join('')}${caches ? `<li>${echapper(`${pluriel(caches, 'scénario tenu à l\'écart', 'scénarios tenus à l\'écart')} en échec, sans détail ici.`)}</li>` : ''}</ul>` : '';
  const reserves = b.total ? `<h2>Réserves</h2><p class="r-petit">${echapper(`${pluriel(b.lues, 'lue')} sur ${b.total}. Une réserve marquée lue est comprise, pas résolue.`)}</p>${b.groupes.map((g) => `<h3>${echapper(g.titre)}</h3>${g.reserves.map((r) => `<article class="r-ligne"><p><strong>${texte(r.titre)}</strong> ${pastille(r.lue ? 'reussi' : 'reserve', r.lue ? 'Lue' : 'À lire')}</p>${r.explication ? `<p>${texte(r.explication)}</p>` : ''}${r.consequence ? `<p class="r-petit">${texte(r.consequence)}</p>` : ''}</article>`).join('')}`).join('')}` : '';
  const liste = (l) => `<ul class="r-resumes">${l.map((x) => `<li>${texte(x)}</li>`).join('')}</ul>`;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${POLITIQUE}">
<meta name="referrer" content="no-referrer">
<meta name="generator" content="studio defar">
<title>${echapper(titre)}</title>
<style>
:root {
  color-scheme: light dark;
  ${clair.join('\n  ')}
}
@media (prefers-color-scheme: dark) { :root {
  ${sombre.join('\n  ')}
} }
${CSS_REVUE}
${CSS_WF_STATIQUE}
</style>
</head>
<body>
<main class="r-page">
<h1>${echapper(titre)}</h1>
<p>${pastille(etat, verdict)} <span class="r-petit">${echapper(`Fabriqué le ${dateLisible(b.date)} · ${b.reference ? 'aperçu, sans application de production' : `cible ${b.cible}`} · page produite le ${dateLisible(date)}`)}</span></p>
${b.perime ? `<div class="w-alerte est-warning"><strong>Ce bon ne décrit plus le modèle.</strong> Il ne peut plus être signé.</div>` : ''}
${echecs}
<h2>Ce qui a été vérifié</h2>
${tableau(['Vérification', 'Ce que cela prouve', 'Résultat'], b.verifications.map((v) => [echapper(v.titre), echapper(v.preuve), pastille(v.etat, v.bilan)]))}
${reserves}
${b.structures ? `<h2>Qui voit quelles structures</h2>${tableau(['Rôle', 'Structures'], b.structures.lignes.map((l) => [echapper(l.role), echapper(l.texte)]))}` : ''}
${[['Règles à développer', b.parties.filter((p) => !p.catalogue)], ['Règles venues du catalogue', b.parties.filter((p) => p.catalogue)]].map(([titre, l]) => (l.length ? `<h2>${titre}</h2>${tableau(['Règle', 'Origine', 'Résultat'], l.map((p) => [echapper(p.label), echapper(p.detail), pastille(p.etat, p.texte)]))}` : '')).join('\n')}
<h2>Ce que ce bon ne couvre pas</h2>
${liste([...b.limites, ...b.autresLimites])}
${b.limitesCloisonnement.length ? `<h3>Limites du cloisonnement par structure</h3>${liste(b.limitesCloisonnement)}` : ''}
<h2>Signatures</h2>
${tableau(['Signataire', 'Ce qu\'il atteste', 'Signature'], b.signatures.map((s) => [echapper(s.titre), echapper(s.phrase), s.signe ? echapper(`${s.signe.nom}, le ${dateLisible(s.signe.date)}`) : 'Non signé']))}
<p class="r-petit">${echapper(`Empreinte du modèle : ${b.empreinte ?? 'aucune (modèle invalide)'}. La signature garde un nom, une date et cette empreinte. Elle ne remplace pas une signature électronique.`)}</p>
</main>
</body>
</html>
`;
}
