// Fiche et panneau d'une règle : ce qu'elle dit en phrase, son message, qui s'en sert. Jamais de formule à écrire.
import { useFiche } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Ligne, LienBouton, type Action } from '../../atelier/base';
import { confirmer, Propriete } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { phraseDeLExpression } from '../../../../../src/studio/phrase-condition.js';
import { LienCondition } from '../../metier/condition/LienCondition';
import { adresseComposer, elementRegle, NIVEAUX, parametre, seCompose, surParametre, USAGES, type Membre, type Usage } from '../../metier/regles';

const operation = (f: TypeFiche, changements: Record<string, unknown>) => ({ op: 'modifierRegle', module: f.module, regle: f.nom, changements });
const retour = (f: TypeFiche) => `#/modele/regles/${f.module}/${f.fonctionnalite}`;
const supprimer = (f: TypeFiche): Action => ({ libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer la règle « ${f.label} » ?`, element: elementRegle(f), cible: elementRegle(f), op: { op: 'supprimerRegle', module: f.module, regle: f.nom }, vers: retour(f) }) });

/** Ce que dit la règle : une phrase, une règle de la bibliothèque et ses paramètres, un texte à développer. */
/** Usages dont la condition s'écrit en une phrase. */
const SE_DIT = new Set(['condition', 'validation', 'filter']);
function CeQuElleDit({ f }: { f: TypeFiche }) {
  const def = f.definition ?? {};
  const membres: Membre[] = f.membres ?? [];
  const p = def.expr === undefined ? null : phraseDeLExpression(def.expr) as { refuse: boolean } | null;
  return (
    <>
      {def.toImplement && <Propriete label="Ce que fait la règle" type="zone" requis valeur={def.description} aide="Écrit pour un développeur : ce qu'elle regarde, et quand elle est vraie." op={(description) => operation(f, { description })} />}
      {typeof def.rule === 'string' && f.appelee && <>
        <Ligne label="Règle de la bibliothèque" aide={f.appelee.description}><p>{f.appelee.label}</p></Ligne>
        {f.appelee.params.map((x: any) => { const c = parametre(f.appelee, x, membres, f.rolesModule ?? []); return <Propriete key={x.nom} label={c.label} type="choix" valeur={c.lire(def.with)} options={c.options} vide={x.requis ? undefined : 'Aucun'} op={(v) => (g) => surParametre(g ?? f, x.nom, v === null ? null : c.ecrire(v))} />; })}
      </>}
      {def.expr !== undefined && <Ligne label={['computation', 'approver'].includes(f.usage) ? 'Le calcul' : 'La condition'}><p>{f.phrase ?? 'Une expression du modèle'}</p>
        {p && f.cible && SE_DIT.has(f.usage) && <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage={f.usage} entite={f.cible.module === f.module ? f.cible.entite : `${f.cible.module}:${f.cible.entite}`} element={elementRegle(f)} actuelle={f.nom} si={p.refuse ? 'Refuser si' : f.usage === 'validation' ? 'Accepter seulement si' : `« ${f.label} » : vraie si`} oui={p.refuse ? 'La fiche est refusée' : f.usage === 'validation' ? 'La fiche est acceptée' : 'La condition est vraie'} />}
      </Ligne>}
      {seCompose(f) && <p><LienBouton href={adresseComposer(elementRegle(f))} icone="regles">{def.toImplement ? 'Composer sans code' : def.expr !== undefined ? 'Composer et essayer' : 'Ajouter des conditions'}</LienBouton></p>}
      {(['validation', 'condition'].includes(def.usage) || def.message !== undefined) && <Propriete label="Message quand elle n'est pas respectée" valeur={def.message} requis={def.usage === 'validation'} op={(message) => operation(f, { message })} />}
      <Ligne label="À quoi elle sert"><p>{USAGES[f.usage as Usage] ?? f.usage ?? '—'}</p></Ligne>
      {f.cible && <Ligne label="Porte sur l'objet"><p><LienElement element={{ sorte: 'entite', module: f.cible.module, nom: f.cible.entite }}>{f.cible.label}</LienElement></p></Ligne>}
    </>
  );
}
const Utilise = ({ f }: { f: TypeFiche }) => <Partie id="utilise" titre="Utilisée par" compte={f.utilisePar?.length ?? 0} estVide={!f.utilisePar?.length} vide={f.usage === 'validation' ? 'Elle s\'applique d\'office à son objet, partout.' : 'Rien encore : choisissez-la dans une condition.'}><UtilisePar lignes={f.utilisePar ?? []} module={f.module} sujet={{ sorte: 'Règle', titre: f.label ?? f.nom! }} /></Partie>;
const NomTechnique = ({ f }: { f: TypeFiche }) => <><Ligne label="Comment elle est faite"><p>{NIVEAUX[f.niveau] ?? f.niveau ?? '—'}</p></Ligne><Ligne label="Nom technique"><p><code>{f.nom}</code></p></Ligne></>;

export function FicheRegle({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/regles">{(f) => (
      <Fiche element={element} nom={f.label!} sorte={`Règle · ${module(f.module)}`} liste={{ href: retour(f), libelle: f.fonctionnaliteLabel ?? 'Fonctionnalité' }}
        titre={<Propriete seul type="titre" label="Nom de la règle" valeur={f.label} requis op={(label) => operation(f, { label })} />}
        phrase={<>{!f.definition?.toImplement && <Propriete seul type="zone" label="Description" valeur={f.definition?.description} invite="Dire à quoi sert cette règle" op={(description) => operation(f, { description })} />}<p className="aide">Rangée dans <a href={retour(f)}>{f.fonctionnaliteLabel ?? f.fonctionnalite}</a>.</p></>}
        actions={[...assistant(element, `Règle ${f.label}`), supprimer(f)]}>
        <Partie id="dit" titre="Ce qu'elle dit"><CeQuElleDit f={f} /></Partie>
        <Utilise f={f} />
        <Partie id="reglages" titre="Réglages"><NomTechnique f={f} /></Partie>
      </Fiche>
    )}</SelonFiche>
  );
}
export function PanneauRegle({ element }: { element: Element }) {
  const requete = useFiche(element);
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete}>{(f) => (
      <Panneau sorte={`Règle de ${f.fonctionnaliteLabel ?? f.fonctionnalite}`} titre={f.label!} element={element} actions={[...assistant(element, `Règle ${f.label}`), supprimer(f)]}>
        <div><Propriete label="Nom" valeur={f.label} requis op={(label) => operation(f, { label })} /><CeQuElleDit f={f} /></div>
        <Utilise f={f} />
      </Panneau>
    )}</SelonFiche>
  );
}
