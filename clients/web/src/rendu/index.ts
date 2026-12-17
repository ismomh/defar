// Registre des composants d'écran : le vocabulaire wf (« wf-heading » s'écrit « heading ») et les
// ajouts de la plateforme (field, tableaux et listes liés, boutons d'opération et de transition).
import { createElement, lazy, Suspense } from 'react';
import { Skeleton } from 'antd';
import { Bouton } from './Bouton';
import { Champ } from './Champ';
import { colonnesLiees } from '../modele/modele';
import type { Composant } from './noeuds';
import { enregistrer } from './Rendu';
import * as s from './statiques';
import { ListeDeDonnees, TableauDeDonnees } from './Tableau';

// Composants lourds ou propres à un modèle d'écran : chargés à la demande, la première fois qu'un écran
// en contient un (le reste du client n'en paie pas le poids). Agrégats et graphiques (dessin SVG) forment
// un morceau, le calendrier et l'assistant chacun le leur.
type Dessin = (p: { c: Composant }) => ReturnType<typeof createElement>;
const agregats = () => import('./Agregat');
const TableauAgrege = lazy(() => agregats().then((m) => ({ default: m.TableauAgrege as Dessin })));
const IndicateurAgrege = lazy(() => agregats().then((m) => ({ default: m.IndicateurAgrege as Dessin })));
const GraphiqueAgrege = lazy(() => agregats().then((m) => ({ default: m.GraphiqueAgrege as Dessin })));
const GraphiqueStatique = lazy(() => import('./Graphique').then((m) => ({ default: m.GraphiqueStatique as Dessin })));
const CalendrierDiffere = lazy(() => import('./Calendrier'));
const AssistantDiffere = lazy(() => import('./Assistant'));
const attente = (lignes: number) => createElement(Skeleton, { active: true, paragraph: { rows: lignes } });
const differe = (D: ReturnType<typeof lazy<Dessin>> | typeof CalendrierDiffere, lignes = 6) => ({ c }: { c: Composant }) =>
  createElement(Suspense, { fallback: attente(lignes) }, createElement(D, { c }));

/** Un composant agrégé porte une mesure (measure) : il est calculé par GET …/aggregate. */
const estAgrege = (c: Composant): boolean => Object.hasOwn(c.attributs, 'measure');

/** Tableau : agrégé (measure), lié aux données (bind) ou écrit dans l'écran. */
const TableauAgregeDiffere = differe(TableauAgrege);
const IndicateurAgregeDiffere = differe(IndicateurAgrege, 1);
const GraphiqueAgregeDiffere = differe(GraphiqueAgrege);
const GraphiqueStatiqueDiffere = differe(GraphiqueStatique);
const Tableau = ({ c }: { c: Composant }) => createElement(estAgrege(c) ? TableauAgregeDiffere : colonnesLiees(c) ? TableauDeDonnees : s.TableauStatique, { c });
const Indicateur = ({ c }: { c: Composant }) => createElement(estAgrege(c) ? IndicateurAgregeDiffere : s.Indicateur, { c });
const GraphiqueDEcran = ({ c }: { c: Composant }) => createElement(estAgrege(c) ? GraphiqueAgregeDiffere : GraphiqueStatiqueDiffere, { c });
/** Composant de saisie wf : relié à un attribut par bind, il devient un champ du modèle. */
const saisie = (Libre: (p: { c: Composant }) => ReturnType<typeof createElement>) => ({ c }: { c: Composant }) =>
  createElement(typeof c.attributs.bind === 'string' && c.attributs.bind !== '' ? Champ : Libre, { c });
const Liste = ({ c }: { c: Composant }) => createElement(colonnesLiees(c) ? ListeDeDonnees : s.ListeStatique, { c });


enregistrer({
  // ajouts de la plateforme
  field: Champ,
  button: Bouton,
  table: Tableau,
  list: Liste,
  // structure
  heading: s.Titre,
  row: s.Ligne,
  columns: s.Colonnes,
  col: s.Colonne,
  card: s.Carte,
  tabs: s.Onglets,
  tab: s.ContenuSeul,
  accordion: s.Accordeon,
  modal: s.Fenetre,
  drawer: s.Fenetre,
  // saisie : champ du modèle avec bind, saisie de maquette sans
  input: saisie(s.SaisieLibre),
  select: saisie(s.ListeLibre),
  checkbox: saisie(s.CaseLibre),
  radio: saisie(s.RadioLibre),
  segmented: saisie(s.SegmenteLibre),
  switch: saisie(s.InterrupteurLibre),
  // information
  badge: s.Pastille,
  alert: s.Alerte,
  toast: s.Message,
  note: s.Note,
  kpi: Indicateur,
  chart: GraphiqueDEcran,
  empty: s.Vide,
  stepper: s.Etapes,
  calendar: differe(CalendrierDiffere),
  wizard: differe(AssistantDiffere),
  // une étape ne se dessine qu'à l'intérieur de son assistant
  step: s.ContenuSeul,
  progress: s.Progression,
  timeline: s.Chronologie,
  dropdown: s.Menu,
  breadcrumb: s.FilDAriane,
  avatar: s.Portrait,
  placeholder: s.ZoneReservee,
  icon: s.Icone,
  // maquette pure : la coquille de l'application tient lieu de navigation et de squelette
  layout: s.ContenuSeul,
  device: s.ContenuSeul,
  marker: s.ContenuSeul,
  states: s.Variantes,
  state: s.ContenuSeul,
  nav: s.Rien,
  sidebar: s.Rien,
  toolbar: s.Rien,
  specs: s.Rien,
  flow: s.Rien,
});

export { Contenu, composantsConnus } from './Rendu';
