// Fiche d'un objet géré, dans l'ordre fixé (docs/refonte-studio-defar.md, section 4.2) : ses attributs et ses relations,
// ce qui le contrôle, qui y a droit, ce qui s'en sert, ses réglages.
import { useState } from 'react';
import { adresseDe, avecPanneau, avecVue } from '../../../../../src/studio/adresses.js';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { BoutonIcone, LienBouton, Ligne, LigneAjouter, Marque, Replie, Tableau, type Action } from '../../atelier/base';
import { confirmer, Propriete, useLecture } from '../../atelier/saisie';
import { ouvrirPanneau, useRoute } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { phraseContrainte, sensDe, texteDuSens, TYPES } from '../../metier/objets';
import { elementObjet, fenetre } from './commun';
import { adresseGenerer, Invitation } from './Invitation';
import { AjouterAttribut, AjouterContrainte, AjouterRelation } from './Formulaires';

const COMPORTEMENTS: [string, string, string, string][] = [
  ['audit', 'Garder qui a créé et modifié chaque fiche', 'auteur et date', 'Montrés sur la fiche de l\'application.'],
  ['softDelete', 'Garder les fiches supprimées', 'fiches supprimées gardées', 'Une fiche supprimée disparaît des listes, mais reste retrouvable.'],
  ['optimisticLock', 'Protéger contre deux modifications en même temps', 'modifications simultanées', 'La seconde personne est prévenue au lieu d\'écraser la première.'],
];

export const actionsDeLObjet = (f: TypeFiche, assistant: Action[], vers?: string): (Action | null)[] => [
  { libelle: 'Générer…', icone: 'plus', href: adresseGenerer(f.module!, f.nom!) },
  { libelle: 'Expliquer un droit', icone: 'info', href: adresseDe({ sorte: 'explication', objet: `${f.module}:${f.nom}` })! },
  ...assistant,
  f.attributs.length + f.relations.length > 1 ? { libelle: 'Régler plusieurs attributs…', icone: 'coche', faire: () => fenetre.poser({ sorte: 'plusieurs', element: elementObjet(f) }) } : null,
  { libelle: 'Renommer le nom technique…', icone: 'crayon', faire: () => fenetre.poser({ sorte: 'renommer', element: elementObjet(f), genre: 'entite', libelle: f.label! }) },
  { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer l'objet « ${f.label} » ?`, element: elementObjet(f), op: { op: 'supprimerEntite', module: f.module, entite: f.nom }, vers: vers ?? `#/modele/objets/${f.module}` }) },
];
const operation = (f: TypeFiche, changements: Record<string, unknown>) => ({ op: 'modifierEntite', module: f.module, entite: f.nom, changements });
export const modifierObjet = (f: TypeFiche) => (f.catalogue ? () => undefined : (faire: (v: any) => Record<string, unknown>) => (v: any) => operation(f, faire(v)));

export const typeLisible = (a: any) => TYPES.find(([t]) => t === a.type)?.[1] ?? String(a.type ?? '').replace(/^./, (c: string) => c.toUpperCase());

/** Attributs d'un objet : en tableau, avec l'ajout en une ligne. */
export function Attributs({ f, actif, compact }: { f: TypeFiche; actif?: string | null; compact?: boolean }) {
  const [ajoute, setAjoute] = useState(false);
  const fermee = useLecture() || f.catalogue;
  const ouvrir = (nom: string) => ouvrirPanneau({ sorte: 'membre', module: f.module, entite: f.nom, nom });
  const def = f.definition?.attributes ?? {};
  const journal = f.suivi?.suivie && !compact;
  const valeurs = (a: any) => (a.liste && a.liste.sorte !== 'reference' ? a.liste.valeurs.join(', ') : null);
  return (
    <Partie id="attributs" titre="Attributs" compte={f.attributs.length} estVide={!f.attributs.length && !ajoute} vide="Aucun attribut." ajouter={f.catalogue ? undefined : { libelle: 'Ajouter un attribut', faire: () => setAjoute(true) }}>
      {f.attributs.length > 0 && (
        <Tableau legende={`Attributs de ${f.label}`} origine="membre" lignes={f.attributs as any[]} cle={(a) => a.nom} actif={actif} ouvrir={(a) => ouvrir(a.nom)}
          pied={!fermee && !ajoute && <LigneAjouter faire={() => setAjoute(true)}>Ajouter un attribut…</LigneAjouter>}
          colonnes={[
            { cle: 'nom', titre: 'Attribut', cellule: (a) => a.label },
            { cle: 'type', titre: 'Type', large: true, cellule: (a) => <>{typeLisible(a)}{valeurs(a) && !compact && <small className="sous-ligne">{valeurs(a)}</small>}{def[a.nom]?.computed && <small> calculé</small>}{def[a.nom]?.sequence && <small> numéroté</small>}</> },
            { cle: 'obligatoire', titre: 'Obligatoire', cellule: (a) => (a.obligatoire ? 'Oui' : '') },
            ...(journal ? [{ cle: 'journal', titre: 'Au journal', cellule: (a: any) => (def[a.nom]?.computed || def[a.nom]?.renderOnly ? '' : def[a.nom]?.historyValues === false ? 'Dit seulement' : 'Avant et après') }] : []),
          ]} />
      )}
      {ajoute && <AjouterAttribut f={f} fermer={() => setAjoute(false)} />}
    </Partie>
  );
}

/** Relations d'un objet, chacune dite en une phrase. */
export function Relations({ f, actif }: { f: TypeFiche; actif?: string | null }) {
  const [ajoute, setAjoute] = useState(false);
  const fermee = useLecture() || f.catalogue;
  const def = f.definition?.relations ?? {};
  const moi = { label: f.label!, pluriel: f.definition?.label?.plural };
  const cible = (r: any) => String(r.vers ?? r.type?.split(' → ')[1] ?? r.label);
  return (
    <Partie id="relations" titre="Relations" compte={f.relations.length} estVide={!f.relations.length && !ajoute} vide="Aucun lien vers un autre objet." ajouter={f.catalogue ? undefined : { libelle: 'Ajouter une relation', faire: () => setAjoute(true) }}>
      {f.relations.length > 0 && (
        <Tableau legende={`Relations de ${f.label}`} origine="membre" lignes={f.relations as any[]} cle={(r) => r.nom} actif={actif} ouvrir={(r) => ouvrirPanneau({ sorte: 'membre', module: f.module, entite: f.nom, nom: r.nom })}
          pied={!fermee && !ajoute && <LigneAjouter faire={() => setAjoute(true)}>Ajouter une relation…</LigneAjouter>}
          colonnes={[
            { cle: 'nom', titre: 'Relation', cellule: (r) => r.label },
            { cle: 'vers', titre: 'Ce qu\'elle dit', large: true, cellule: (r) => (def[r.nom] ? texteDuSens(sensDe(def[r.nom]), moi, { label: cible(r) }) : cible(r)) },
            { cle: 'obligatoire', titre: 'Obligatoire', cellule: (r) => (r.obligatoire ? 'Oui' : '') },
          ]} />
      )}
      {ajoute && <AjouterRelation f={f} fermer={() => setAjoute(false)} />}
    </Partie>
  );
}

function Regles({ f }: { f: TypeFiche }) {
  const [ajoute, setAjoute] = useState(false);
  const fermee = useLecture();
  const contraintes: any[] = f.definition?.constraints ?? [];
  const regles = (f.regles ?? []).filter((r: any) => r.sorte === 'regle');
  const composer = (x: number | string) => `${adresseObjet(f)}?vue=composer&contrainte=${x}`;
  const retirer = (c: any, position: number) => void confirmer({ titre: `Retirer la contrainte « ${phraseContrainte(c, f) ?? c.message ?? 'condition particulière'} » ?`, verbe: 'Retirer', sansUtilise: true, element: elementObjet(f), op: { op: 'retirerContrainte', module: f.module, entite: f.nom, position, attendue: c } });
  return (
    <Partie id="regles" titre="Règles" compte={contraintes.length + regles.length} estVide={!contraintes.length && !regles.length && !ajoute} vide="Rien ne contrôle encore ce qui y est saisi." ajouter={{ libelle: 'Ajouter une contrainte', faire: () => setAjoute(true) }}>
      <ul className="lignes">
        {contraintes.map((c, i) => {
          const phrase = phraseContrainte(c, f);
          return (
            <li key={`${i}:${JSON.stringify(c)}`} className="ligne-regle">
              <div><p>{phrase ?? <>{c.message ?? 'Condition particulière'} {c.rule === 'expr' && <a href={composer(i)}>Composer</a>}</>}</p>
                {phrase && <Propriete seul label={`Message de la contrainte : ${phrase}`} valeur={c.message} requis={c.rule === 'unique'} invite="Message à l'utilisateur" op={(message) => ({ op: 'modifierContrainte', module: f.module, entite: f.nom, position: i, attendue: c, changements: { message } })} />}</div>
              {!fermee && <BoutonIcone petit nom={`Retirer : ${phrase ?? c.message ?? 'cette contrainte'}`} icone="corbeille" onPress={() => retirer(c, i)} />}
            </li>
          );
        })}
        {regles.map((r: any) => <li key={r.nom} className="ligne-regle"><div><p><LienElement element={{ sorte: 'regle', module: f.module, fonctionnalite: r.fonctionnalite, nom: r.nom }}>{r.texte}</LienElement> <Marque>{r.niveau === 'à implémenter' ? 'À développer' : 'Règle'}</Marque></p>{r.message && <p className="aide">{r.message}</p>}</div></li>)}
      </ul>
      {ajoute ? <><AjouterContrainte f={f} fermer={() => setAjoute(false)} /><p className="aide">Plusieurs conditions, un calcul, des lignes liées ? <a href={composer('nouvelle')}>Composer la contrainte</a></p></> : !fermee && contraintes.length + regles.length > 0 && <LigneAjouter faire={() => setAjoute(true)}>Ajouter une contrainte…</LigneAjouter>}
    </Partie>
  );
}

function Droits({ f }: { f: TypeFiche }) {
  const c = f.cloisonnement;
  const portees = new Map<string, any>((c?.roles ?? []).map((r: any) => [r.role, r]));
  const roles: any[] = f.acces?.length ? f.acces : c?.roles ?? [];
  const chemin = c?.etapes?.length ? [...c.etapes.map((x: any) => ({ ...x, par: x.membreLabel ?? x.membre })), ...(c.organisation ? [c.organisation] : [])] : [];
  return (
    <Partie id="droits" titre="Qui y a droit" compte={roles.length} estVide={!roles.length && !c} vide="Aucun rôle n'y accède encore. Les droits se donnent sur la page Droits.">
      {roles.length > 0 && <Tableau legende={`Rôles qui accèdent à ${f.label}`} lignes={roles} cle={(r) => r.role} colonnes={[
        { cle: 'role', titre: 'Rôle', cellule: (r) => <LienElement element={{ sorte: 'role', module: f.module, nom: r.role }}>{r.label}</LienElement> },
        { cle: 'acces', titre: 'Accès', large: !c, cellule: (r) => r.acces ?? '' },
        ...(c ? [{ cle: 'portee', titre: 'Dans quelles structures', large: true, cellule: (r: any) => `${portees.get(r.role)?.portee ?? 'aucune portée donnée'}${r.parLeParent ? ', par l\'objet qui le contient' : ''}` }] : []),
      ]} />}
      {c && <><p>{c.phrase}</p>{chemin.length > 0 && <ol className="chemin" aria-label="Chemin jusqu'à la structure">{chemin.map((x: any, i: number) => <li key={i}><LienElement element={{ sorte: 'entite', module: x.module, nom: x.entite }}>{x.label}</LienElement>{x.par && <small> par « {x.par} »</small>}</li>)}</ol>}</>}
    </Partie>
  );
}

function Reglages({ f }: { f: TypeFiche }) {
  const def = f.definition ?? {};
  const b = def.behaviors ?? {};
  const op = modifierObjet(f);
  const suivi = f.suivi ?? {};
  const actifs = COMPORTEMENTS.filter(([k]) => b[k] !== false).length + (suivi.suivie ? 1 : 0);
  const modifies = [def.referenceList && 'liste de référence', ...COMPORTEMENTS.filter(([k]) => b[k] === false).map(([, , court]) => `${court} : non`), suivi.suivie && 'trace des modifications'].filter(Boolean) as string[];
  const lecteurs = !suivi.suivie && suivi.lecteurs;
  return (
    <Partie id="reglages" titre="Réglages">
      <Replie titre="Comportements et noms" niveau={4} resume={`${actifs} ${actifs > 1 ? 'comportements actifs' : 'comportement actif'}${modifies.length ? ` · ${modifies.join(', ')}` : ''}`}>
        <div>
          <Propriete label="Au pluriel" valeur={def.label?.plural} requis op={op((plural) => ({ label: { plural } }))} />
          <Propriete label="Chaque fiche se nomme par" type="choix" valeur={typeof def.display === 'string' ? def.display : null} vide={def.display && typeof def.display !== 'string' ? 'Un calcul écrit par l\'assistant' : 'Aucun attribut'} options={f.attributs.map((a: any) => ({ valeur: a.nom, libelle: a.label }))} op={op((display) => ({ display }))} />
          {def.key ? <Ligne label="On la reconnaît par" aide="Ce champ est obligatoire et sans doublon. Il ne se change plus : les données déjà écrites s'en servent."><p>{f.attributs.find((a: any) => a.nom === def.key)?.label ?? def.key}</p></Ligne>
            : <Propriete label="On la reconnaît par" type="choix" valeur={null} vide="Rien de particulier" options={f.attributs.filter((a: any) => ['text', 'integer', 'date'].includes(def.attributes?.[a.nom]?.type) && !def.attributes[a.nom].multiline && !def.attributes[a.nom].computed && !def.attributes[a.nom].sequence).map((a: any) => ({ valeur: a.nom, libelle: a.label }))} op={op((key) => ({ key }))}
              aide="Il faut le dire pour livrer des données de référence avec l'application. Le champ choisi devient obligatoire, sans doublon, et ne se change plus ensuite." />}
          <Propriete label="Liste de référence" aide="Les utilisateurs de l'application en gèrent eux-mêmes les éléments, et les autres objets y choisissent." type="bascule" valeur={def.referenceList === true} op={op((v) => ({ referenceList: v || null }))} />
          {COMPORTEMENTS.map(([k, label, , aide]) => <Propriete key={k} label={label} aide={aide} type="bascule" valeur={b[k] !== false} op={op((v) => ({ behaviors: { [k]: v ? null : false } }))} />)}
          {suivi.parent && !b.history
            ? <Ligne label="Garder la trace des modifications"><p>Suivies avec <LienElement element={{ sorte: 'entite', module: f.module, nom: suivi.parent.nom }}>{suivi.parent.label}</LienElement>, qui le contient.</p></Ligne>
            : <Propriete label="Garder la trace des modifications" type="bascule" valeur={b.history === true} op={op((v) => ({ behaviors: { history: v || null } }))}
              aide={<>Qui a changé quoi, quand et en quelle qualité, avec les valeurs d'avant ; ses lignes comprises. Rien n'est effacé ensuite : à réserver aux objets qu'on contrôle.{lecteurs ? ` Les entrées déjà écrites restent en base mais ne se lisent plus : ${lecteurs > 1 ? `${lecteurs} rôles perdent` : 'un rôle perd'} cette lecture.` : ''}</>} />}
          <Ligne label="Nom technique"><p><code>{f.nom}</code></p></Ligne>
        </div>
      </Replie>
    </Partie>
  );
}

export function FicheObjet({ element }: { element: Element }) {
  const requete = useFiche(element);
  const r = useRoute();
  const module = useLibelleModule();
  const assistant = useActionsAide();
  const actif = r.panneau?.sorte === 'membre' && r.panneau.entite === element.nom ? r.panneau.nom : null;
  return (
    <SelonFiche requete={requete} retour="#/modele/objets">{(f) => {
      const op = modifierObjet(f);
      const schema = avecPanneau(avecVue(`#/modele/objets/${f.module}`, 'schema'), element) as string;
      const dependants = [...(f.relationsEntrantes ?? []).map((x: any) => ({ sorte: 'entite', module: x.module, nom: x.entite, label: x.label, relations: x.relations })), ...(f.utilisePar ?? [])];
      return (
        <Fiche element={element} nom={f.label!} sorte={f.catalogue ? `Objet du catalogue, en lecture · ${module(f.module)}` : `Objet · ${module(f.module)}`} etat={f.definition?.referenceList && <Marque>Liste de référence</Marque>} liste={{ href: `#/modele/objets/${f.module}`, libelle: 'Objets gérés' }}
          titre={f.catalogue ? f.label : <Propriete seul type="titre" label="Nom de l'objet" valeur={f.label} requis op={op((singular) => ({ label: { singular } }))} />}
          phrase={!f.catalogue && <Propriete seul type="zone" label="Description" valeur={f.definition?.description} invite="Dire ce que cet objet représente" op={op((description) => ({ description }))} />}
          principale={!f.catalogue && <><LienBouton href={schema} icone="schema">Voir dans le schéma</LienBouton><LienBouton href={adresseGenerer(f.module!, f.nom!)} icone="plus">Générer…</LienBouton></>} actions={f.catalogue ? undefined : actionsDeLObjet(f, assistant(element, f.label!))}>
          <Invitation f={f} />
          <Attributs f={f} actif={actif} />
          <Relations f={f} actif={actif} />
          {!f.catalogue && (
            <>
              <Partie id="cycle" titre="Cycle de vie" estVide={!f.cycles?.length} vide="Aucun : une fiche se crée et se modifie, sans étapes à suivre."><ul className="lignes">{(f.cycles ?? []).map((c: any) => <li key={c.nom}><LienElement element={{ sorte: 'cycle', module: f.module, fonctionnalite: c.fonctionnalite, nom: c.nom }}>{c.label}</LienElement></li>)}</ul></Partie>
              <Regles f={f} />
              <Droits f={f} />
            </>
          )}
          <Partie id="utilise" titre="Utilisé par" compte={dependants.length} estVide={!dependants.length} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={dependants} module={f.module} sujet={{ sorte: 'Objet', titre: f.label! }} /></Partie>
          {!f.catalogue && <Reglages f={f} />}
        </Fiche>
      );
    }}</SelonFiche>
  );
}
export const adresseObjet = (f: TypeFiche) => adresseDe(elementObjet(f))!;
