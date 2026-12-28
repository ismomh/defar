// Icônes d'une entrée de menu de l'application, dites en mots.
import type { Option } from '../atelier/champs';
import type { NomIcone } from '../atelier/Icone';

export const ICONES: Option[] = [
  ['home', 'Maison'], ['list-check', 'Liste à cocher'], ['file', 'Document'], ['folder', 'Dossier'], ['inbox', 'Bac de réception'], ['calendar', 'Calendrier'], ['clock', 'Horloge'], ['user', 'Personne'], ['users', 'Groupe'],
  ['building', 'Bâtiment'], ['box', 'Colis'], ['chart', 'Graphique'], ['grid', 'Grille'], ['mail', 'Enveloppe'], ['shield', 'Bouclier'], ['settings', 'Réglages'], ['search', 'Loupe'], ['check', 'Coche'], ['menu', 'Liste'], ['download', 'Téléchargement'],
].map(([valeur, libelle]) => ({ valeur, libelle: libelle! }));

/** Celles d'un bouton ou d'un indicateur : les mêmes, et quelques signes. */
export const ICONES_DE_BLOC: Option[] = [...ICONES, ...[
  ['plus', 'Plus'], ['edit', 'Crayon'], ['trash', 'Corbeille'], ['upload', 'Envoi'], ['warning', 'Attention'], ['bell', 'Cloche'], ['info', 'Information'], ['lock', 'Cadenas'], ['star', 'Étoile'], ['eye', 'Œil'], ['message', 'Message'], ['phone', 'Téléphone'], ['map-pin', 'Lieu'], ['share', 'Partage'], ['copy', 'Copie'],
].map(([valeur, libelle]) => ({ valeur, libelle: libelle! }))];

/** Son dessin dans le studio : le plus proche du jeu du studio, celui de l'application n'y est pas chargé. */
const DESSINS: Record<string, NomIcone> = {
  home: 'accueil', 'list-check': 'scenarios', file: 'documents', folder: 'regles', inbox: 'bac', calendar: 'calendrier', clock: 'automatismes', user: 'personne', users: 'membres',
  building: 'structures', box: 'objets', chart: 'graphique', grid: 'application', mail: 'courriel', shield: 'droits', settings: 'parametres', search: 'chercher', check: 'coche', menu: 'menu', download: 'reprises',
};
export const dessinDe = (icone: string | null | undefined): NomIcone => DESSINS[icone ?? ''] ?? 'menu';
