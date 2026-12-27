// Icônes d'une entrée de menu de l'application, dites en mots.
import type { Option } from '../atelier/champs';

export const ICONES: Option[] = [
  ['home', 'Maison'], ['list-check', 'Liste à cocher'], ['file', 'Document'], ['folder', 'Dossier'], ['inbox', 'Bac de réception'], ['calendar', 'Calendrier'], ['clock', 'Horloge'], ['user', 'Personne'], ['users', 'Groupe'],
  ['building', 'Bâtiment'], ['box', 'Colis'], ['chart', 'Graphique'], ['grid', 'Grille'], ['mail', 'Enveloppe'], ['shield', 'Bouclier'], ['settings', 'Réglages'], ['search', 'Loupe'], ['check', 'Coche'], ['menu', 'Liste'], ['download', 'Téléchargement'],
].map(([valeur, libelle]) => ({ valeur, libelle: libelle! }));
