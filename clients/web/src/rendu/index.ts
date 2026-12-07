// Registre des composants d'écran : le vocabulaire wf (« wf-heading » s'écrit « heading ») et les
// ajouts de la plateforme (field, tableaux et listes liés, boutons d'opération et de transition).
import { createElement, lazy, Suspense } from 'react';
import { Skeleton } from 'antd';
import { estAgrege, GraphiqueAgrege, IndicateurAgrege, TableauAgrege } from './Agregat';
import { Bouton } from './Bouton';
import { Champ } from './Champ';
import { colonnesLiees } from '../modele/modele';
import type { Composant } from './noeuds';
import { enregistrer } from './Rendu';
import * as s from './statiques';
import { GraphiqueStatique } from './Graphique';
import { ListeDeDonnees, TableauDeDonnees } from './Tableau';

/** Tableau : agrégé (measure), lié aux données (bind) ou écrit dans l'écran. */
const Tableau = ({ c }: { c: Composant }) => createElement(estAgrege(c) ? TableauAgrege : colonnesLiees(c) ? TableauDeDonnees : s.TableauStatique, { c });
const Indicateur = ({ c }: { c: Composant }) => createElement(estAgrege(c) ? IndicateurAgrege : s.Indicateur, { c });
const GraphiqueDEcran = ({ c }: { c: Composant }) => createElement(estAgrege(c) ? GraphiqueAgrege : GraphiqueStatique, { c });
/** Composant de saisie wf : relié à un attribut par bind, il devient un champ du modèle. */
const saisie = (Libre: (p: { c: Composant }) => ReturnType<typeof createElement>) => ({ c }: { c: Composant }) =>
  createElement(typeof c.attributs.bind === 'string' && c.attributs.bind !== '' ? Champ : Libre, { c });
const Liste = ({ c }: { c: Composant }) => createElement(colonnesLiees(c) ? ListeDeDonnees : s.ListeStatique, { c });

// Composants lourds et propres à un modèle d'écran : chargés à la demande, la première fois qu'un écran
// en contient un (le reste du client n'en paie pas le poids).
const CalendrierDiffere = lazy(() => import('./Calendrier'));
const AssistantDiffere = lazy(() => import('./Assistant'));
const differe = (Dessin: typeof CalendrierDiffere) => ({ c }: { c: Composant }) =>
  createElement(Suspense, { fallback: createElement(Skeleton, { active: true, paragraph: { rows: 6 } }) }, createElement(Dessin, { c }));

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
