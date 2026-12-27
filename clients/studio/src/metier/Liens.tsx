// Liens entre éléments du modèle : ouverts dans le panneau de la page quand ils y ont leur contenu, sinon sur leur page.
// « Utilisé par » et « Qui y a droit » s'écrivent ici, une fois pour toutes les fiches.
import { useState, type MouseEvent, type ReactNode } from 'react';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { CLE_CIBLE_ASSISTANT } from '../../../../src/studio/refonte.js';
import { useWeb } from '../api/etat';
import { useIndex } from '../api/requetes';
import type { Element } from '../api/types';
import type { Action } from '../atelier/base';
import { aUnPanneau } from '../cadre/Panneau';
import { aller, ouvrirPanneau } from '../cadre/route';

/** Seuls les champs qui désignent l'élément : une ligne de « Utilisé par » en porte d'autres. */
const designation = ({ sorte, module, nom, fonctionnalite, entite, cycle, circuit, vue }: Element): Element => Object.fromEntries(Object.entries({ sorte, module, nom, fonctionnalite, entite, cycle, circuit, vue }).filter(([, v]) => v !== undefined)) as Element;

export function LienElement({ element, children, origine }: { element: Element; children: ReactNode; origine?: string }) {
  const e = designation(element);
  const href = adresseDe(e);
  if (!href) return <>{children}</>;
  // Un clic ordinaire ouvre le panneau ; un clic avec une touche (nouvel onglet) suit l'adresse.
  const ouvrir = (ev: MouseEvent) => { if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button || !aUnPanneau(e)) return; ev.preventDefault(); ouvrirPanneau(e); };
  return <a href={href} onClick={ouvrir} data-origine={origine}>{children}</a>;
}

export function useLibelleModule() {
  const { data } = useIndex();
  return (nom?: string) => data?.modules.find((m) => m.nom === nom)?.label ?? nom ?? '';
}

/** Entrée « Demander à l'assistant » du menu Actions, si l'assistant est offert à cette personne. */
export function useActionAssistant(): (e: Element, libelle: string) => Action | null {
  const w = useWeb();
  return (e, libelle) => (w && !w.assistant ? null : {
    libelle: 'Demander à l\'assistant', icone: 'assistant',
    faire: () => { try { sessionStorage.setItem(CLE_CIBLE_ASSISTANT, JSON.stringify({ ...designation(e), libelle })); } catch { /* la page s'ouvre sans cible */ } aller('#/assistant'); },
  });
}

const SORTES: Record<string, string> = {
  entite: 'Objets', cycle: 'Cycles de vie', ecran: 'Écrans', regle: 'Règles', role: 'Rôles', roleApplicatif: 'Rôles de l\'application', automatisme: 'Automatismes', abonnement: 'Réactions', evenement: 'Événements', notification: 'Messages',
  parametre: 'Paramètres', document: 'Documents', reprise: 'Reprises de données', approbation: 'Approbation du rendu', fonctionnalite: 'Fonctionnalités', module: 'Modules', application: 'Application', exigence: 'Besoin', hypothese: 'Hypothèses',
  scenario: 'Scénarios', donnees: 'Données', jeuEssai: 'Jeu d\'essai', provenance: 'Provenance',
};
const CAUSES: Record<string, string> = {
  chemin: 'un de ses attributs', colonne: 'colonne', tri: 'tri', valeurs: 'valeurs', expression: 'condition', 'expression-regles': 'condition', regle: 'règle', 'cle-regle': 'règle', 'appel-regle': 'règle', 'parametres-regle': 'paramètre de règle',
  membre: 'un de ses attributs', 'cle-membre': 'un de ses attributs', role: 'rôle', 'role-qualifie': 'rôle', 'cle-role': 'rôle', parametre: 'paramètre', 'cle-parametre': 'paramètre', transition: 'bouton de transition', ecran: 'lien vers l\'écran',
  fonctionnalite: 'fonctionnalité accordée', modele: 'modèle d\'écran', scenario: 'scénario', element: 'dépendance', 'element-qualifie': 'dépendance', 'cle-element': 'point d\'extension', 'cle-element-qualifie': 'point d\'extension',
  liste: 'type d\'un attribut', etats: 'états', 'liste-parametre': 'valeurs permises', document: 'document', 'cle-document': 'document', reprise: 'reprise', 'cle-reprise': 'reprise',
};
const PLIAGE = 8;

export interface LigneUtilise extends Element { label?: any; causes?: any; via?: any; transitions?: any; attributs?: any; relations?: any }
function detail(l: LigneUtilise, module: string | undefined, nomDuModule: (n?: string) => string): string {
  const noms = (x: any[]) => x.map((a) => `« ${a.label ?? a.nom} »`).join(', ');
  const parts = [
    l.sorte === 'exigence' ? 'réalisée par cet élément' : l.sorte === 'scenario' ? 'le vérifie' : null,
    l.attributs?.length ? `par ${noms(l.attributs)}` : l.relations?.length ? `par ${noms(l.relations)}`
      : ['exigence', 'scenario'].includes(l.sorte) ? null : [...new Set((l.causes ?? []).map((c: string) => (c === 'transition' && l.transitions?.length ? `${CAUSES[c]} ${noms(l.transitions)}` : c === 'ecran' && l.sorte === 'fonctionnalite' ? 'entrée de menu' : CAUSES[c])).filter(Boolean))].join(', '),
    l.via?.length ? `via la règle ${noms(l.via)}` : null,
    l.module && l.module !== module && l.sorte !== 'module' ? nomDuModule(l.module) : null,
  ];
  return parts.filter(Boolean).join(' · ');
}
/** Ce qui dépend d'un élément, par sorte, chacun en lien ; une longue liste se déplie. */
export function UtilisePar({ lignes, module }: { lignes: LigneUtilise[]; module?: string }) {
  const nomDuModule = useLibelleModule();
  const [ouverts, setOuverts] = useState<string[]>([]);
  const groupes = [...new Set(lignes.map((l) => l.sorte))].sort((a, b) => Object.keys(SORTES).indexOf(a) - Object.keys(SORTES).indexOf(b));
  return (
    <dl className="groupes">
      {groupes.map((s) => {
        const tous = lignes.filter((l) => l.sorte === s);
        const vus = ouverts.includes(s) ? tous : tous.slice(0, PLIAGE);
        return (
          <div key={s}><dt>{SORTES[s] ?? s}</dt>
            <dd><ul>{vus.map((l, i) => { const d = detail(l, module, nomDuModule); return <li key={i}><LienElement element={l}>{l.label ?? l.nom}</LienElement>{d && <small> {d}</small>}</li>; })}</ul>
              {tous.length > vus.length && <button type="button" className="lien-bouton" onClick={() => setOuverts((o) => [...o, s])}>Voir les {tous.length - vus.length} autres</button>}</dd></div>
        );
      })}
    </dl>
  );
}
