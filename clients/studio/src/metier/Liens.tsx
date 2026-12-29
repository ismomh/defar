// Liens entre éléments du modèle : ouverts dans le panneau de la page quand ils y ont leur contenu, sinon sur leur page.
// « Utilisé par » et « Qui y a droit » s'écrivent ici, une fois pour toutes les fiches.
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { adresseDe } from '../../../../src/studio/adresses.js';
import { message, useWeb } from '../api/etat';
import { useIndex } from '../api/requetes';
import type { Element, ProjetWeb } from '../api/types';
import { pluriel, type Action } from '../atelier/base';
import { aUnPanneau } from '../cadre/Panneau';
import { aller, ouvrirPanneau } from '../cadre/route';
import { confierALAssistant } from './assistant';
import { demandePourAgent } from './revue';
import { Schema, useVueSchema, type LienSchema, type NoeudSchema } from '../schema';
import { tailleDe } from '../schema/taille';

/** Seuls les champs qui désignent l'élément : une ligne de « Utilisé par » en porte d'autres. */
const designation = ({ sorte, module, nom, fonctionnalite, entite, cycle, circuit, role, vue }: Element): Element => Object.fromEntries(Object.entries({ sorte, module, nom, fonctionnalite, entite, cycle, circuit, role, vue }).filter(([, v]) => v !== undefined)) as Element;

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

/** « Demander à l'assistant » : il s'ouvre à côté de la page, avec cet élément pour cible. null s'il n'est pas offert à cette personne. */
export function useActionAssistant(): (e: Element, libelle: string) => Action | null {
  const w = useWeb();
  return (e, libelle) => (w && !w.assistant ? null : { libelle: 'Demander à l\'assistant', icone: 'assistant', faire: () => confierALAssistant({ cible: { element: designation(e), libelle }, suite: false }) });
}

/** Copie un texte pour l'agent ; à défaut de presse-papiers, le montre. */
async function copier(texte: string, suite: string) {
  try {
    await navigator.clipboard.writeText(texte);
    message.poser({ ton: 'succes', titre: 'Demande copiée', texte: suite });
  } catch { message.poser({ ton: 'attention', titre: 'La copie n\'est pas permise ici', texte: 'Sélectionnez la demande ci-dessous et copiez-la vous-même.', detail: { titre: 'Demande à copier', texte } }); }
}
/** Copie une demande prête à coller dans l'agent de la personne. */
async function copierPourMonAgent(w: ProjetWeb, e: Element, libelle: string, demande = '') {
  const adresse = adresseDe(designation(e));
  const texte = demandePourAgent({ projet: w.libelle, id: w.id, libelle, adresse: adresse ? `${location.origin}/p/${w.id}/${adresse}` : `${location.origin}/p/${w.id}/`, demande });
  await copier(texte, 'Collez-la dans votre agent, puis dites ce que vous voulez. Sa proposition arrivera dans « Changements », et c\'est vous qui déciderez.');
}
/** Copier un texte tel quel pour l'agent de la personne ; null si elle n'en a pas connecté. */
export function useCopieDemande(): ((texte: string, suite: string) => Promise<void>) | null {
  const w = useWeb();
  return w?.agent === 'connecte' ? copier : null;
}
/** Copier une demande déjà rédigée pour l'agent de la personne ; null si elle n'en a pas connecté. */
export function useCopieAgent(): ((e: Element, demande: string) => void) | null {
  const w = useWeb();
  return w?.agent === 'connecte' ? (e, demande) => void copierPourMonAgent(w, e, 'Besoin', demande) : null;
}
/** Les aides offertes sur un élément : l'assistant du studio, et l'agent que la personne a connecté (ou peut connecter). */
export function useActionsAide(): (e: Element, libelle: string) => Action[] {
  const w = useWeb();
  const assistant = useActionAssistant();
  return (e, libelle) => {
    const a = assistant(e, libelle);
    return [...(a ? [a] : []), ...(w?.agent === 'connecte' ? [{ libelle: 'Demander à mon agent', icone: 'copier' as const, faire: () => void copierPourMonAgent(w, e, libelle) }] : w?.agent ? [{ libelle: 'Connecter mon agent…', icone: 'copier' as const, href: '/agents' }] : [])];
  };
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
const sortesDe = (lignes: LigneUtilise[]) => [...new Set(lignes.map((l) => l.sorte))].sort((a, b) => Object.keys(SORTES).indexOf(a) - Object.keys(SORTES).indexOf(b));

/** Largeur d'un bloc du schéma d'impact, et espace entre deux. */
const BLOC = { largeur: 280, sujet: 208, ecart: 90, entre: 24 };
/** Schéma d'impact : l'élément au milieu, ce qui en dépend de part et d'autre, un bloc par sorte. En lecture seule. */
export function dessinDImpact(lignes: LigneUtilise[], sujet: Sujet, detailDe: (l: LigneUtilise) => string): { noeuds: NoeudSchema[]; liens: LienSchema[]; hauteur: number } {
  const cotes = [0, 0]; // hauteur déjà prise à droite, puis à gauche
  const groupes = sortesDe(lignes).map((s) => {
    const toutes = lignes.flatMap((l, i) => (l.sorte === s ? [{ id: String(i), texte: String(l.label ?? l.nom), detail: detailDe(l).split(' · ')[0] || undefined }] : []));
    const reste = toutes.length - PLIAGE;
    const n: NoeudSchema = { id: s, titre: SORTES[s] ?? s, sorte: 'Utilisé par', detail: reste > 0 ? `${toutes.length}, dont ${PLIAGE} montrés` : String(toutes.length), lignes: toutes.slice(0, PLIAGE), ...(reste > 0 ? { toutes } : {}), largeur: BLOC.largeur };
    const gauche = cotes[1]! < cotes[0]!;
    n.place = { x: gauche ? -BLOC.largeur - BLOC.ecart : BLOC.sujet + BLOC.ecart, y: cotes[Number(gauche)]! };
    cotes[Number(gauche)]! += tailleDe(n).height + BLOC.entre;
    return { n, gauche };
  });
  const haut = Math.max(...cotes) - BLOC.entre;
  for (const { n, gauche } of groupes) n.place!.y += (haut - (cotes[Number(gauche)]! - BLOC.entre)) / 2; // chaque côté centré
  const centre: NoeudSchema = { id: '@sujet', titre: sujet.titre, detail: sujet.sorte, sorte: sujet.sorte, largeur: BLOC.sujet };
  centre.place = { x: 0, y: (haut - tailleDe(centre).height) / 2 };
  return {
    noeuds: [centre, ...groupes.map((g) => g.n)], hauteur: haut,
    liens: groupes.map(({ n, gauche }) => ({ id: `vers-${n.id}`, source: gauche ? n.id : '@sujet', cible: gauche ? '@sujet' : n.id, sansFleche: true, phrase: `Dépendent de « ${sujet.titre} » : ${n.titre.toLowerCase()}, ${n.detail}` })),
  };
}

export interface Sujet { sorte: string; titre: string }
/** Ce qui dépend d'un élément, par sorte, chacun en lien ; une longue liste se déplie. Avec `sujet`, un schéma au choix. */
export function UtilisePar({ sujet, ...p }: { lignes: LigneUtilise[]; module?: string; sujet?: Sujet }) {
  const { vue, choix } = useVueSchema('impact', 'liste');
  if (!sujet || p.lignes.length < 2) return <ListeDesUsages {...p} />;
  return <><div className="choix-impact">{choix}</div>{vue === 'schema' ? <Impact {...p} sujet={sujet} /> : <ListeDesUsages {...p} />}</>;
}

function Impact({ lignes, module, sujet }: { lignes: LigneUtilise[]; module?: string; sujet: Sujet }) {
  const nomDuModule = useLibelleModule();
  const [actif, setActif] = useState<string | null>(null);
  const { titre, sorte } = sujet;
  const dessin = useMemo(() => dessinDImpact(lignes, { titre, sorte }, (l) => detail(l, module, nomDuModule)), [lignes, titre, sorte, module]); // eslint-disable-line react-hooks/exhaustive-deps
  const ouvrir = (i: string) => { const e = designation(lignes[Number(i)]!); const vers = adresseDe(e); if (aUnPanneau(e)) ouvrirPanneau(e); else if (vers) aller(vers); };
  return (
    <Schema nom={`Ce qui dépend de ${titre}`} cle={`impact:${sorte}:${module ?? ''}:${titre}`} noeuds={dessin.noeuds} liens={dessin.liens} actif={actif} ouvrirNoeud={setActif} ouvrirLigne={(_n, l) => ouvrir(l)} hauteur={Math.min(680, Math.max(320, dessin.hauteur + 110))}
      legende={<span>{pluriel(lignes.length, 'élément en dépend', 'éléments en dépendent')}. Une ligne ouvre l'élément.</span>} />
  );
}

function ListeDesUsages({ lignes, module }: { lignes: LigneUtilise[]; module?: string }) {
  const nomDuModule = useLibelleModule();
  const [ouverts, setOuverts] = useState<string[]>([]);
  const groupes = sortesDe(lignes);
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
