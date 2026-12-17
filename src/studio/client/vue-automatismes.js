// Studio, client : vue « Automatismes » du groupe « Modèle » (docs/conception-primitives.md, 9.4), en liste et
// fiche : chaque traitement planifié ou service externe lu par sa phrase, recomposée par la plateforme (échéance,
// enregistrements, ce que font les abonnements), le JSON de l'élément en dépliant ; dans le résumé d'un module,
// la phrase de chacun et les réactions aux événements de ses cycles de vie.
import { echapper, pluriel } from './commun.js';
import { route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, fonctionnalitesAvec, lienElement, ligneObjet, listeEtFiche,
  moduleIndex, modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { moduleCourant } from './vue-objets.js';

const aDesAutomatismes = (m) => fonctionnalitesAvec(m, 'automatismes').length > 0;

export function fichesAutomatismes(r) {
  const e = r.element;
  if (e?.sorte === 'automatisme') return [{ sorte: 'automatisme', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom }];
  const m = moduleCourant(r, aDesAutomatismes);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueAutomatismes() {
  const r = route();
  const [ouvert] = fichesAutomatismes(r);
  const groupes = modulesIndex().filter(aDesAutomatismes).map((m) => {
    const lignes = fonctionnalitesAvec(m, 'automatismes').flatMap((f) => f.automatismes.map((a) => ({
      html: ligneObjet({ element: { sorte: 'automatisme', module: m.nom, fonctionnalite: f.nom, nom: a.nom }, titre: a.label, detail: `${a.type} · ${f.label}`, actif: ouvert?.sorte === 'automatisme' && ouvert.module === m.nom && ouvert.fonctionnalite === f.nom && ouvert.nom === a.nom }),
    })));
    return { cle: m.nom, titre: m.label, nombre: String(lignes.length), lignes };
  });
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'automatismes', titre: 'Automatismes', compte: pluriel(total, 'automatisme', 'automatismes'), groupes, ouvert: moduleCourant(r, aDesAutomatismes),
    vide: '<wf-empty title="Aucun automatisme" icon="clock">Le modèle ne décrit ni traitement planifié ni service externe.</wf-empty>',
  });
  return listeEtFiche('automatismes', colonne, detailAutomatismes(r, ouvert), 'Fiche de l\'automatisme');
}

function detailAutomatismes(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="clock">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'automatisme') return selonFiche(f, ficheAutomatisme);
  const fiche = ficheDe(f);
  const ok = fiche && !fiche.erreur ? fiche : {};
  const elements = (ok.automatismes ?? []).map((a) => `<li data-automatisme-module="${echapper(`${f.module}:${a.fonctionnalite}:${a.nom}`)}">${lienElement({ sorte: 'automatisme', module: f.module, fonctionnalite: a.fonctionnalite, nom: a.nom }, a.label)} <span class="studio-petit">${echapper(a.typeLabel)}</span><p class="studio-phrase" data-phrase>${echapper(a.phrase)}</p></li>`).join('');
  const reactions = (ok.reactions ?? []).map((x) => `<li data-reaction="${echapper(`${f.module}:${x.id}`)}">${echapper(x.phrase)}</li>`).join('');
  const contenu = `${elements ? `<h3>Automatismes du module</h3><ul class="studio-liens studio-automatismes" data-automatismes-module>${elements}</ul>` : (fiche ? '<p class="studio-petit">Ce module ne décrit ni traitement planifié ni service externe.</p>' : '')}
${reactions ? `<h3>Réactions aux événements</h3><ul class="studio-regles" data-reactions>${reactions}</ul>` : ''}
<p class="studio-petit">Phrases recomposées par la plateforme à partir du modèle (déclencheur, événement, abonnements, réactions) ; la description technique est celle que lisent le moteur et les cibles.</p>`;
  return resumeModule(f.module, fiche, contenu);
}

function ficheAutomatisme(a) {
  const element = { sorte: 'automatisme', module: a.module, fonctionnalite: a.fonctionnalite, nom: a.nom, libelle: a.label };
  const fct = moduleIndex(a.module)?.fonctionnalites.find((x) => x.nom === a.fonctionnalite)?.label ?? a.fonctionnalite;
  return `<div class="studio-fiche" data-modele-automatisme="${echapper(`${a.module}:${a.fonctionnalite}:${a.nom}`)}">
${enteteFiche(a.label, echapper(`${a.typeLabel} · ${fct}`), boutonProposer(element))}
<p class="studio-phrase" data-phrase>${echapper(a.phrase)}</p>
${a.description ? `<p class="studio-petit">${echapper(a.description)}</p>` : ''}
<details class="studio-technique"><summary>${echapper(`Description technique (fichier ${a.nom}.json)`)}</summary><pre><code>${echapper(a.document)}</code></pre></details>
${blocUtilisePar(a.utilisePar)}
</div>`;
}
