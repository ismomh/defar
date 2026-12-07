// Moteurs d'IA du studio (docs/assistant.md, « Moteurs ») : le studio transmet la demande de l'analyste à
// un moteur, qui travaille par les outils de l'assistant et produit des propositions dans le registre du
// projet. Le moteur est remplaçable : tous ont la même interface.
//
//   moteur.nom, moteur.libelle
//   await moteur.disponibilite()  → { disponible, raison?, … }
//   await moteur.lancer({ demande, suite, brouillon, element, mode, conversation, dossier, catalogue, signal, evenement, limites })
//                                 → { reponse, cout (USD ou null), tours, avertissement? }
//
// `conversation` (« c3 ») est noté dans chaque proposition que le moteur enregistre (session ouverte avec
// cette option, ou serveur MCP lancé avec --conversation) : le studio n'attribue à la conversation que ses
// propositions.
//
// `evenement(e)` reçoit l'avancement : { type: 'info' | 'texte', texte }, { type: 'outil', outil, entree },
// { type: 'resultat', outil, erreur, resume }, { type: 'questions', questions }, { type: 'cout', cout }.
// `signal` (AbortSignal) arrête le moteur ; `limites.coutMax` plafonne la dépense quand le moteur la connaît.
import { moteurApi } from './api.js';
import { moteurClaudeCode } from './claude-code.js';
import { moteurSimule } from './simule.js';

export const MOTEURS = { 'claude-code': moteurClaudeCode, api: moteurApi, simule: moteurSimule };

/** Nom du moteur choisi : option, sinon DEFAR_MOTEUR, sinon « claude-code ». */
export const nomMoteurParDefaut = (nom) => nom ?? process.env.DEFAR_MOTEUR ?? 'claude-code';

/** Crée un moteur par son nom (options propres au moteur), ou rend tel quel un objet moteur. */
export function creerMoteurIA(nomOuMoteur, options = {}) {
  if (nomOuMoteur && typeof nomOuMoteur === 'object') return nomOuMoteur;
  const nom = nomMoteurParDefaut(nomOuMoteur);
  const fabrique = MOTEURS[nom === 'simulé' ? 'simule' : nom];
  if (!fabrique) throw new Error(`moteur inconnu : « ${nom} » (${Object.keys(MOTEURS).join(', ')})`);
  return fabrique(options);
}
