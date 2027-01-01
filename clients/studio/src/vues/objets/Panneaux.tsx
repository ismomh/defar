// Panneaux de détail d'un attribut, d'une relation, d'un objet et d'une liste de valeurs : les mêmes depuis une fiche,
// une autre page ou le schéma.
import { useState } from 'react';
import { ObligatoireSi } from '../../metier/condition/Obligatoire';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche } from '../../api/types';
import { Ligne, LigneAjouter, Replie, type Action } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer, Formulaire, Propriete, useLecture } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { adresseDePage, route } from '../../cadre/route';
import { Partie, SelonFiche } from '../../gabarits';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { valeursDuTexte } from '../../metier/noms';
import { NOMBRES, optionsDeType, PhraseDuSens, sensDe } from '../../metier/objets';
import { elementObjet, fenetre } from './commun';
import { actionsDeLObjet, Attributs, modifierObjet, Relations, typeLisible } from './Fiche';
import { Invitation } from './Invitation';
import { CreerListe } from './Formulaires';

// ---- Attribut et relation -----------------------------------------------------------------------------------------

/** Garder les valeurs au journal, ou dire seulement qu'elles ont changé (docs/conception-journal-probant.md, J4). */
const AuJournal = ({ f, d, op }: { f: Fiche; d: any; op: (faire: (v: any) => Record<string, unknown>) => (v: any) => any }) => (!f.suivi?.suivie || d.computed || d.renderOnly || d.composition || d.kind === 'oneToMany' ? null : (
  <Propriete label="Au journal des modifications" type="choix" valeur={d.historyValues === false ? false : null} vide="Avant et après" options={[{ valeur: false, libelle: 'Dire seulement qu\'il a changé' }]} op={op((historyValues) => ({ historyValues }))}
    aide="Dire seulement qu'il a changé convient à un texte qui peut contenir une raison personnelle : santé, famille, sanction." />
));

function ValeurParDefaut({ f, a, op }: { f: Fiche; a: any; op: (faire: (v: any) => Record<string, unknown>) => (v: any) => any }) {
  if (a.computed || a.sequence || ['file', 'image', 'reference'].includes(a.type)) return null;
  if (a.default !== null && typeof a.default === 'object') return <Ligne label="Valeur par défaut"><p>Calculée. Elle se modifie par l'assistant.</p></Ligne>;
  const commun = { label: 'Valeur par défaut', valeur: a.default ?? null, op: op((v) => ({ default: v })) };
  if (a.type === 'boolean') return <Propriete {...commun} type="choix" vide="Aucune" options={[{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }]} />;
  if (a.type === 'enum') {
    const codes = (f.listes ?? []).find((l: any) => l.nom === a.enum)?.valeurs ?? [];
    return codes.length ? <Propriete {...commun} type="choix" vide="Aucune" options={codes.map((c: any) => ({ valeur: c.code, libelle: c.label }))} /> : null;
  }
  return <Propriete {...commun} type={NOMBRES.includes(a.type) ? 'nombre' : a.type === 'date' ? 'date' : a.type === 'time' ? 'heure' : a.type === 'datetime' ? 'dateHeure' : 'texte'} invite="Aucune" />;
}

function CorpsAttribut({ f, nom, a, creer, fermer }: { f: Fiche; nom: string; a: any; creer: boolean; fermer: () => void }) {
  const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierAttribut', module: f.module, entite: f.nom, attribut: nom, changements: faire(v) });
  // Quitter une liste retire son nom : le type choisi le dit lui-même.
  const types = optionsDeType(f.listes).map((o) => ({ ...o, valeur: o.valeur.enum ? o.valeur : { ...o.valeur, enum: null } }));
  const actuel = a.type === 'enum' ? { type: 'enum', enum: a.enum } : { type: a.type, enum: null };
  const connu = types.some((o) => JSON.stringify(o.valeur) === JSON.stringify(actuel));
  const vu = f.attributs.find((x: any) => x.nom === nom);
  const listeLocale = a.type === 'enum' && typeof a.enum === 'string' && !a.enum.includes(':');
  const calcul = `${adresseDe(elementObjet(f))}?vue=composer&calcul=${encodeURIComponent(nom)}`;
  const texte = ['text', 'email', 'phone', 'url'].includes(a.type);
  const modifies = [a.readOnly && 'lecture seule', a.default !== undefined && 'valeur par défaut', a.maxLength && `${a.maxLength} caractères au plus`, a.multiline && 'plusieurs lignes', a.min !== undefined && 'minimum', a.max !== undefined && 'maximum', a.historyValues === false && 'valeurs tues au journal'].filter(Boolean) as string[];
  return (
    <>
      <div>
        <Propriete label="Libellé" valeur={a.label ?? vu?.label} requis op={op((label) => ({ label }))} />
        <Propriete label="Type" type="choix" valeur={actuel} options={connu ? types : [{ valeur: actuel, libelle: typeLisible(vu ?? a) }, ...types]} op={op((t) => t)} />
        {listeLocale && <Ligne label="Valeurs"><p><LienElement element={{ sorte: 'enumeration', module: f.module, nom: a.enum }}>{vu?.liste?.valeurs?.join(', ') || 'Voir la liste'}</LienElement></p></Ligne>}
        <Propriete label="Obligatoire" type="bascule" valeur={a.required === true} op={op((v) => ({ required: v || null }))} />
        {!a.required && !a.computed && !a.sequence && <ObligatoireSi f={f} nom={nom} label={a.label ?? vu?.label ?? nom} element={elementObjet(f)} />}
        {a.computed && <Ligne label="Calculé"><p>{(a.computed.description ?? 'Sa valeur se calcule').replace(/\.$/, '')}.{a.computed.toImplement && ' Un développeur doit l\'écrire.'} <a href={calcul}>{a.computed.toImplement ? 'Composer sans code' : 'Composer'}</a></p></Ligne>}
        {a.sequence && <Ligne label="Numéroté"><p>Son numéro s'attribue de lui-même. Il se règle dans les <a href="#/modele/automatismes">automatismes</a>.</p></Ligne>}
      </div>
      {creer && <><h3>Une liste pour cet attribut</h3><CreerListe element={elementObjet(f)} module={f.module!} pris={(f.listes ?? []).map((l: any) => l.nom)} libelle={a.label ?? vu?.label} attribut={{ entite: f.nom!, nom }} fermer={fermer} /></>}
      <Replie titre="Autres réglages" modifies={modifies}>
        <div>
          <ValeurParDefaut f={f} a={a} op={op} />
          <Propriete label="Lecture seule" aide="Rempli par défaut ou par le système, jamais par l'utilisateur." type="bascule" valeur={a.readOnly === true} op={op((v) => ({ readOnly: v || null }))} />
          {a.type === 'text' && !a.sequence && <Propriete label="Plusieurs lignes" type="bascule" valeur={a.multiline === true} op={op((v) => ({ multiline: v || null }))} />}
          {texte && !a.sequence && <Propriete label="Longueur maximale" type="nombre" valeur={a.maxLength} invite="Sans limite" op={op((v) => ({ maxLength: v }))} />}
          {NOMBRES.includes(a.type) && <><Propriete label="Minimum" type="nombre" valeur={a.min} invite="Aucun" op={op((v) => ({ min: v }))} /><Propriete label="Maximum" type="nombre" valeur={a.max} invite="Aucun" op={op((v) => ({ max: v }))} /></>}
          <AuJournal f={f} d={a} op={op} />
          {!a.computed && !a.sequence && nom !== f.definition?.key && !['file', 'image'].includes(a.type) && <Ligne label="Calculer sa valeur" aide="Personne ne la saisit plus."><p><a href={calcul}>Composer le calcul</a></p></Ligne>}
          <Ligne label="Nom technique"><p><code>{nom}</code></p></Ligne>
        </div>
      </Replie>
    </>
  );
}

function CorpsRelation({ f, nom, r }: { f: Fiche; nom: string; r: any }) {
  const vu = f.relations.find((x: any) => x.nom === nom);
  const cible = String(vu?.vers ?? vu?.type?.split(' → ')[1] ?? r.target);
  const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierRelation', module: f.module, entite: f.nom, relation: nom, changements: faire(v) });
  const plusieurs = r.kind === 'oneToMany' && !String(r.target).includes(':');
  return (
    <>
      <p><PhraseDuSens s={sensDe(r)} a={{ label: f.label!, pluriel: f.definition?.label?.plural }} b={{ label: cible }} />.</p>
      <div>
        <Propriete label="Libellé" valeur={r.label ?? vu?.label} requis op={op((label) => ({ label }))} />
        <Ligne label="Objet lié"><p>{vu?.cible ? <LienElement element={{ sorte: 'entite', module: vu.cible.module, nom: vu.cible.entite }}>{cible}</LienElement> : cible}</p></Ligne>
        <Propriete label="Obligatoire" type="bascule" valeur={r.required === true} op={op((v) => ({ required: v || null }))} />
        {(plusieurs || r.composition) && <Propriete label="Contenu dans la fiche" aide={`Créés et supprimés en même temps que « ${f.label} ».`} type="bascule" valeur={r.composition === true} op={op((v) => ({ composition: v || null }))} />}
        {r.composition && r.kind === 'oneToMany' && <Propriete label="Nombre de lignes au plus" aide="Obligatoire pour montrer ces lignes dans un document." type="nombre" valeur={r.maxItems} invite="Sans limite" op={op((v) => ({ maxItems: v }))} />}
      </div>
      <Replie titre="Autres réglages" modifies={[r.readOnly && 'lecture seule', r.default && 'valeur par défaut', r.historyValues === false && 'valeurs tues au journal'].filter(Boolean) as string[]}>
        <div>
          <Propriete label="Lecture seule" aide="Rempli par défaut ou par le système, jamais par l'utilisateur." type="bascule" valeur={r.readOnly === true} op={op((v) => ({ readOnly: v || null }))} />
          {r.default && <Ligne label="Valeur par défaut"><p>Calculée. Elle se modifie par l'assistant.</p></Ligne>}
          <AuJournal f={f} d={r} op={op} />
          <Ligne label="Nom technique"><p><code>{nom}</code></p></Ligne>
        </div>
      </Replie>
    </>
  );
}

export function PanneauMembre({ element }: { element: Element }) {
  const requete = useFiche(element);
  const [creer, setCreer] = useState(false);
  const assistant = useActionsAide();
  const fermee = useLecture();
  return (
    <SelonFiche requete={requete}>{(f) => {
      const nom = element.nom!;
      const a = f.definition?.attributes?.[nom];
      const r = f.definition?.relations?.[nom];
      const vu = [...f.attributs, ...f.relations].find((x: any) => x.nom === nom);
      const label = vu?.label ?? nom;
      if (!vu) return <Panneau sorte={`Attribut de ${f.label}`} titre={nom} element={element}><p>Cet attribut n'existe pas, ou n'existe plus.</p></Panneau>;
      if (!a && !r) return <Panneau sorte={`Objet du catalogue : ${f.label}`} titre={label} element={element}><p>{typeLisible(vu)}{vu.vers && `Lié à « ${vu.vers} »`}</p></Panneau>;
      const actions: (Action | null | false)[] = [
        ...assistant(element, `${label} (${f.label})`),
        a && a.type !== 'enum' && !a.computed && !a.sequence && !fermee && { libelle: 'Créer une liste pour cet attribut', icone: 'liste', faire: () => setCreer(true) },
        { libelle: 'Renommer le nom technique…', icone: 'crayon', faire: () => fenetre.poser({ sorte: 'renommer', element, genre: 'membre', libelle: label }) },
        { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer ${a ? 'l\'attribut' : 'la relation'} « ${label} » ?`, element: elementObjet(f), cible: element, vers: adresseDePage(route.lire()), op: a ? { op: 'supprimerAttribut', module: f.module, entite: f.nom, attribut: nom } : { op: 'supprimerRelation', module: f.module, entite: f.nom, relation: nom } }) },
      ];
      return <Panneau sorte={`${a ? 'Attribut' : 'Relation'} de ${f.label}`} titre={label} element={element} actions={actions}>{a ? <CorpsAttribut f={f} nom={nom} a={a} creer={creer} fermer={() => setCreer(false)} /> : <CorpsRelation f={f} nom={nom} r={r} />}</Panneau>;
    }}</SelonFiche>
  );
}

// ---- Objet --------------------------------------------------------------------------------------------------------

export function PanneauObjet({ element }: { element: Element }) {
  const requete = useFiche(element);
  const assistant = useActionsAide();
  const module = useLibelleModule();
  return (
    <SelonFiche requete={requete}>{(f) => (
      <Panneau sorte={`Objet · ${module(f.module)}`} titre={f.label!} element={element} actions={f.catalogue ? undefined : actionsDeLObjet(f, assistant(element, f.label!), adresseDePage(route.lire()))}>
        {!f.catalogue && <div><Propriete label="Nom" valeur={f.label} requis op={modifierObjet(f)((singular) => ({ label: { singular } }))} /><Propriete label="Description" type="zone" valeur={f.definition?.description} invite="Dire ce que cet objet représente" op={modifierObjet(f)((description) => ({ description }))} /></div>}
        <Invitation f={f} />
        <Attributs f={f} compact />
        <Relations f={f} />
      </Panneau>
    )}</SelonFiche>
  );
}

// ---- Liste de valeurs ---------------------------------------------------------------------------------------------

export const actionsDeLaListe = (f: Fiche, assistant: Action[], vers: string): (Action | null)[] => [
  ...assistant,
  { libelle: 'Supprimer…', icone: 'corbeille', danger: true, empeche: f.utilisePar?.length ? 'Elle sert encore : changez d\'abord le type des attributs qui l\'utilisent.' : null, faire: () => void confirmer({ titre: `Supprimer la liste « ${f.label} » ?`, element: { sorte: 'enumeration', module: f.module, nom: f.nom }, op: { op: 'supprimerEnumeration', module: f.module, enumeration: f.nom }, vers }) },
];
export function Valeurs({ f }: { f: Fiche }) {
  const [ajoute, setAjoute] = useState(false);
  const fermee = useLecture();
  const element = { sorte: 'enumeration', module: f.module, nom: f.nom };
  const valeurs: any[] = f.valeurs ?? [];
  return (
    <Partie id="valeurs" titre="Valeurs" compte={valeurs.length} ajouter={{ libelle: 'Ajouter une valeur', faire: () => setAjoute(true) }}>
      <ul className="lignes">{valeurs.map((v) => <li key={v.code}><Propriete seul label={`Libellé de la valeur ${v.code}`} valeur={v.label ?? v.code} requis op={(label) => ({ op: 'modifierValeurEnumeration', module: f.module, enumeration: f.nom, code: v.code, label })} /></li>)}</ul>
      {ajoute ? (
        <Formulaire sujet="Nouvelle valeur" element={element} depart={{ label: '' }} fermer={() => setAjoute(false)} enchainer="Ajouter et continuer" controler={(v) => ({ label: v.label.trim() ? null : 'Ce champ est obligatoire.' })}
          op={(v) => (fiche) => ({ op: 'ajouterValeurEnumeration', module: f.module, enumeration: f.nom, ...valeursDuTexte(v.label, (fiche?.valeurs ?? valeurs).map((x: any) => x.code))[0] })}>
          {({ v, poser, erreurs }) => <ChampTexte label="Libellé" requis valeur={v.label} erreur={erreurs.label} changer={(label) => poser({ label })} />}
        </Formulaire>
      ) : !fermee && <LigneAjouter faire={() => setAjoute(true)}>Ajouter une valeur…</LigneAjouter>}
      <p className="aide">Une valeur garde son code, et ne se retire pas : les données déjà saisies s'en servent.</p>
    </Partie>
  );
}
export function PanneauListe({ element }: { element: Element }) {
  const requete = useFiche(element);
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete}>{(f) => (
      <Panneau sorte="Liste de valeurs" titre={f.label!} element={element} actions={actionsDeLaListe(f, assistant(element, f.label!), adresseDePage(route.lire()))}>
        <Valeurs f={f} />
        {f.utilisePar && f.utilisePar.length > 0 && <Partie id="utilise-liste" titre="Utilisée par" compte={f.utilisePar.length}><UtilisePar lignes={f.utilisePar} module={f.module} /></Partie>}
      </Panneau>
    )}</SelonFiche>
  );
}
