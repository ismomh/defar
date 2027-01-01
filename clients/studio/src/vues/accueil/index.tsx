// Accueil : la prochaine étape, avec sa raison et son bouton ; la carte du projet ; ce qui a changé récemment, et par qui
// (docs/refonte-studio-defar.md, section 4.8). Un projet neuf garde le guide « Par où commencer ».
import { useQuery } from '@tanstack/react-query';
import { appelerStudio, PROJET_WEB } from '../../api/client';
import { adresseProjetWeb, useWeb } from '../../api/etat';
import { useIndex, useProjet, usePropositions } from '../../api/requetes';
import { Alerte, date, LienBouton, pluriel, Silhouette } from '../../atelier/base';
import { useLecture } from '../../atelier/saisie';
import { suivre } from '../../api/saisies';
import { useRestes } from '../../metier/Suites';
import { Icone } from '../../atelier/Icone';
import { Page } from '../../gabarits';
import { aFaire, etapesDeDepart, recents, type Etape, type EtapeDepart } from '../../metier/accueil';
import { useBrouillon } from '../changements/commun';
import { useScenarios } from '../scenarios/commun';
import { Carte } from './Carte';

function Prochaine({ etape, lecture, ensuite }: { etape: Etape | undefined; lecture: boolean; ensuite: Etape[] }) {
  return (
    <section className="prochaine" aria-labelledby="prochaine-titre" onClickCapture={(e) => { if (etape?.suivre && (e.target as HTMLElement).closest('a.bouton')) suivre(etape.suivre); }}>
      <div><p className="aide" id="prochaine-titre">{lecture ? 'Où en est le projet' : 'Prochaine étape'}</p>
        <h2>{etape?.titre ?? 'Rien n\'attend'}</h2>
        <p>{etape?.raison ?? (lecture ? 'Le projet est à jour.' : 'Le projet est à jour. Une modification sur une fiche ouvre un brouillon.')}</p></div>
      {etape && !(lecture && etape.ecrit) && <LienBouton href={etape.href} variante={lecture ? 'simple' : 'principal'}>{etape.geste}</LienBouton>}
      {ensuite.length > 0 && <p className="prochaine-suite">Aussi : {ensuite.map((e, i) => <span key={e.cle}>{i > 0 && ', '}<a href={e.href}>{e.titre.charAt(0).toLowerCase() + e.titre.slice(1)}</a></span>)}</p>}
    </section>
  );
}

const Guide = ({ etapes, sansBesoin, lecture }: { etapes: EtapeDepart[]; sansBesoin: boolean; lecture: boolean }) => {
  const faites = etapes.filter((e) => e.fait).length;
  return (
    <section aria-labelledby="depart-titre"><h2 id="depart-titre">Par où commencer</h2>
      <p className="aide">{faites ? `${pluriel(faites, 'étape faite', 'étapes faites')} sur ${etapes.length}.` : 'Le projet est vide. Voici dans quel ordre commencer.'} Tout s'enregistre dans le brouillon.</p>
      <ol className="depart">
        {sansBesoin && <li><Icone nom="besoin" /><div><a href="#/besoin">Écrire le besoin</a><small>Facultatif : ce que l'application doit permettre, en quelques phrases.</small></div></li>}
        {etapes.map((e) => <li key={e.cle} className={e.fait ? 'est-reussi' : undefined}><Icone nom={e.fait ? 'coche' : e.icone} /><div>{lecture ? e.titre : <a href={e.href}>{e.titre}</a>}<small>{e.fait ? `Fait : ${e.compte}` : e.detail}</small></div></li>)}
      </ol></section>
  );
};

/** Un projet jamais publié, parti d'un modèle ou d'un fichier : quoi relire. */
const Relire = ({ importe, cycle }: { importe: boolean; cycle: boolean }) => (
  <section aria-labelledby="depart-titre"><h2 id="depart-titre">Par où commencer</h2>
    <p className="aide">Le contenu {importe ? 'du fichier importé' : 'du modèle de départ'} est copié dans votre brouillon. Il est à vous : adaptez-le librement, puis publiez une première version.</p>
    <ol className="depart">
      <li><Icone nom="objets" /><div><a href="#/modele/objets">Relire les objets gérés</a><small>Renommez-les et ajustez leurs attributs.</small></div></li>
      <li>{cycle ? <><Icone nom="cycles" /><div><a href="#/modele/cycles">Relire le cycle de vie</a><small>Les états, et qui valide.</small></div></> : <><Icone nom="ecrans" /><div><a href="#/modele/ecrans">Relire les écrans</a><small>Ce que chacun voit et saisit.</small></div></>}</li>
      <li><Icone nom="droits" /><div><a href="#/modele/droits">Relire les droits</a><small>Qui voit et fait quoi dans l'application.</small></div></li>
    </ol></section>
);

function Recents() {
  const { data: propositions } = usePropositions();
  const { data: brouillon } = useBrouillon();
  const { data: projet } = useProjet();
  const versions = useQuery({ queryKey: ['web', 'versions'], queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/versions`), enabled: Boolean(PROJET_WEB) });
  if (!propositions || !brouillon) return null;
  const faits = recents({ propositions, brouillon, versions: (versions.data as any)?.versions ?? [], bon: projet?.bon, web: Boolean(PROJET_WEB) });
  if (!faits.length) return null;
  return (
    <section aria-labelledby="recents-titre"><h2 id="recents-titre">Changements récents</h2>
      <ul className="lignes">{faits.map((f) => <li key={f.cle}><a href={f.href}>{f.titre}</a><small className="sous-ligne">{[f.qui, date(f.quand)].filter(Boolean).join(' · ')}</small></li>)}</ul></section>
  );
}

export default function Accueil() {
  const w = useWeb();
  const { data: projet } = useProjet();
  const { data: index } = useIndex();
  const { data: propositions } = usePropositions();
  const { data: scenarios } = useScenarios();
  const { data: reste } = useRestes();
  const lecture = Boolean(useLecture());
  if (!projet || !index || (PROJET_WEB && !w)) return <Page large titre="Accueil"><Silhouette annonce="Lecture du projet…" /></Page>;
  const liste = scenarios && propositions ? aFaire({ projet, index, scenarios: scenarios.scenarios as any, propositions, web: w, lecture, restes: reste?.restes }) : null;
  const etapes = etapesDeDepart(projet, index);
  const neuf = Boolean(w && !w.version);
  const guide = !w?.archive && (etapes.some((e) => !e.fait) || (neuf && w?.depart === 'vide'));
  const cycle = index.modules.some((m) => (m.fonctionnalites ?? []).some((f) => f.cycles?.length));
  return (
    <Page large titre={projet.app.label ?? projet.app.nom ?? 'Projet'} phrase={neuf ? 'Nouveau projet, jamais publié.' : [index.modules.length === 1 ? `Module ${index.modules[0]!.label}` : pluriel(index.modules.length, 'module'), projet.app.version && `version ${projet.app.version}`].filter(Boolean).join(', ')}>
      {w?.archive && <Alerte titre="Ce projet est archivé"><p>Vous pouvez le lire, l'essayer et exporter ses versions. Pour le modifier, demandez à l'administrateur du studio de le rouvrir.</p></Alerte>}
      {liste ? <Prochaine etape={liste[0]} ensuite={liste.slice(1)} lecture={lecture} /> : <Silhouette annonce="Calcul de la prochaine étape…" lignes={3} />}
      {neuf && w?.depart !== 'vide' && !guide && !w?.archive ? <Relire importe={w?.depart === 'importe'} cycle={cycle} /> : guide && <Guide etapes={etapes} sansBesoin={!projet.besoin} lecture={lecture} />}
      <Carte />
      <Recents />
    </Page>
  );
}
