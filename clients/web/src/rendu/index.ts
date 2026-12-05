// Registre des composants d'écran : le vocabulaire wf (« wf-heading » s'écrit « heading ») et les
// ajouts de la plateforme (field, tableaux et listes liés, boutons d'opération et de transition).
import { createElement } from 'react';
import { Bouton } from './Bouton';
import { Champ } from './Champ';
import { colonnesLiees } from '../modele/modele';
import type { Composant } from './noeuds';
import { enregistrer } from './Rendu';
import * as s from './statiques';
import { ListeDeDonnees, TableauDeDonnees } from './Tableau';

const Tableau = ({ c }: { c: Composant }) => createElement(colonnesLiees(c) ? TableauDeDonnees : s.TableauStatique, { c });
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
  // saisie sans bind
  input: s.SaisieLibre,
  select: s.ListeLibre,
  checkbox: s.CaseLibre,
  radio: s.RadioLibre,
  switch: s.InterrupteurLibre,
  // information
  badge: s.Pastille,
  alert: s.Alerte,
  toast: s.Message,
  note: s.Note,
  kpi: s.Indicateur,
  empty: s.Vide,
  stepper: s.Etapes,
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
