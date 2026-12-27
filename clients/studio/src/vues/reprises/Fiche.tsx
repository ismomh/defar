// Fiche d'une reprise : chaque colonne du fichier sur une ligne, avec des valeurs d'essai et le champ qu'elle remplit,
// puis ce que donnerait le fichier d'essai, ligne par ligne. Ce qui manque est en tête.
import { useState, type ReactNode } from 'react';
import { useFiche, useProjet } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, Ligne, LigneAjouter, Marque, pluriel, Segmente, Tableau, type Action } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { changements } from '../../metier/droits';
import { LienElement, useActionAssistant, useLibelleModule, UtilisePar } from '../../metier/Liens';
import {
  bilan, changerAuteur, changerColonne, changerFormat, changerValeur, compter, DECIMALES, ENCODAGES, estNombre, EXISTANT, filtrer, geste, ISSUES, lectureDe, lignesDeColonnes, membresAFixer, membresRemplissables,
  MILLIERS, modifier, ongletDepart, SEPARATEURS, textesATraduire, textesDe, type LigneColonne, type Onglet,
} from '../../metier/reprises';
import { fenetre, useEssai } from './commun';

const vers = (module?: string) => `#/modele/reprises/${module}`;
const elementDe = (d: TypeFiche): Element => ({ sorte: 'reprise', module: d.module, nom: d.nom });

// ---- Correspondance -------------------------------------------------------------------------------------------------

function AjouterTraduction({ d, colonne, valeurs }: { d: TypeFiche; colonne: string; valeurs: any[] }) {
  const [texte, setTexte] = useState('');
  const [tour, setTour] = useState(0);
  const { saisir } = useSaisie(elementDe(d));
  if (useLecture()) return null;
  return (
    <div className="champs-cote" key={tour}>
      <ChampTexte label="Autre texte de l'ancien outil" valeur={texte} changer={setTexte} />
      <ChampChoix label="Donne" valeur={null} options={valeurs.map((x) => ({ valeur: x.code, libelle: x.label }))} changer={(code) => { if (texte.trim()) void saisir((f) => changerValeur(f ?? d, colonne, texte.trim(), code)).then(() => { setTexte(''); setTour((n) => n + 1); }); }} aide={texte.trim() ? undefined : 'Écrivez d\'abord le texte.'} />
    </div>
  );
}

/** Comment se lit une colonne : format des dates et des nombres, oui et non, traduction des valeurs d'une liste. */
function Lecture({ d, l }: { d: TypeFiche; l: LigneColonne }) {
  const c = l.liee;
  const resume = lectureDe(d, c);
  if (!resume) return null;
  const membre = d.membres.find((m: any) => m.nom === c.membre);
  const op = (cle: string, lire = (v: any): any => v) => (v: any) => (f?: TypeFiche) => changerFormat(f ?? d, c.entete, cle, lire(v));
  const textes = textesATraduire(l, membre);
  const aTraduire = textes.filter((t) => !t.code).length;
  return (
    <details className="lecture-colonne">
      <summary>{resume}{aTraduire > 0 && <Marque ton="modifie">{pluriel(aTraduire, 'texte')} à traduire</Marque>}</summary>
      <div>
        {c.type === 'date' && <Propriete label="Dates écrites" type="choix" valeur={c.formats.dateFormat ?? 'YYYY-MM-DD'} options={d.formatsDeDate.map((x: any) => ({ valeur: x.code, libelle: x.label }))} op={op('dateFormat')} />}
        {estNombre(c.type) && <><Propriete label="Décimales après" type="choix" valeur={c.formats.decimal ?? '.'} options={DECIMALES} op={op('decimal')} /><Propriete label="Milliers séparés par" type="choix" valeur={c.formats.thousands ?? ''} options={MILLIERS} op={op('thousands')} /></>}
        {c.type === 'boolean' && <><Propriete label="Veut dire oui" valeur={(c.formats.true ?? []).join(', ')} invite="Oui, X" op={op('true', textesDe)} /><Propriete label="Veut dire non" valeur={(c.formats.false ?? []).join(', ')} invite="Non" op={op('false', textesDe)} /></>}
        {membre?.valeurs && <>
          {textes.map((t) => <Propriete key={t.texte} label={`« ${t.texte} » donne`} type="choix" vide="Rien : à traduire" valeur={t.code} options={membre.valeurs.map((x: any) => ({ valeur: x.code, libelle: x.label }))} op={(code) => (f) => changerValeur(f ?? d, c.entete, t.texte, code)} />)}
          <AjouterTraduction d={d} colonne={c.entete} valeurs={membre.valeurs} />
        </>}
      </div>
    </details>
  );
}

const Exemples = ({ x }: { x: any }) => {
  const autres = x.distinctes - x.exemples.length;
  return <>{x.exemples.map((e: any) => e.valeur).join(' ; ')}{autres > 0 && ` et ${pluriel(autres, 'autre')}`}{x.vides > 0 && <small> {x.exemples.length > 0 && '· '}{pluriel(x.vides, 'ligne vide', 'lignes vides')}</small>}</>;
};
function Colonnes({ d, a }: { d: TypeFiche; a: any }) {
  const fermee = useLecture();
  const lignes = lignesDeColonnes(d, a?.inventaire);
  const avecFichier = a?.inventaire && !a.inventaire.illisible;
  const membres = membresRemplissables(d);
  return (
    <>
      {lignes.length ? <div className="correspondance"><Tableau legende="Ce que remplit chaque colonne du fichier" lignes={lignes} cle={(l) => l.entete} colonnes={[
        { cle: 'colonne', titre: 'Colonne du fichier', cellule: (l) => <>{l.entete}{avecFichier && !l.lue && <Marque ton="modifie">Absente du fichier d'essai</Marque>}</> },
        ...(avecFichier ? [{ cle: 'essai', titre: 'Valeurs d\'essai', cellule: (l: LigneColonne) => (l.lue ? <Exemples x={l.lue} /> : null) }] : []),
        { cle: 'membre', titre: 'Remplit', large: true, cellule: (l) => <><Propriete seul label={`Ce que remplit « ${l.entete} »`} type="choix" vide="Colonne ignorée" valeur={l.liee?.membre ?? null} options={membres} op={(v) => changerColonne(d, l.entete, v)} />{l.liee && <Lecture d={d} l={l} />}</> },
      ]} /></div> : <p className="aide">Déposez un fichier d'essai fictif : ses colonnes s'afficheront ici, à relier.</p>}
      {!fermee && <LigneAjouter faire={() => fenetre.poser({ sorte: 'lier', reprise: d })}>Lier une colonne absente du fichier d'essai…</LigneAjouter>}
    </>
  );
}

// ---- Essai ------------------------------------------------------------------------------------------------------------

function CompteRendu({ cr }: { cr: any }) {
  const { data: projet } = useProjet();
  const [choisi, setChoisi] = useState<Onglet | null>(null);
  const [colonne, setColonne] = useState<string | null>(null);
  if (cr.indisponible) return <Alerte titre="Pas de compte rendu"><p>{cr.indisponible}</p></Alerte>;
  const onglet = choisi ?? ongletDepart(cr);
  const parColonne = Object.entries<any>(cr.colonnes ?? {});
  // Une colonne corrigée n'a plus d'erreur : le filtre qu'on avait posé dessus ne cache pas le reste.
  const filtre = parColonne.some(([n]) => n === colonne) ? colonne : null;
  const lignes = filtrer(cr, onglet, filtre);
  return (
    <div className="compte-rendu">
      <p role="status"><Marque ton={cr.counts.rejected ? 'retire' : 'ajoute'}>{cr.counts.rejected ? 'À corriger' : 'Tout passe'}</Marque> {bilan(cr)}.</p>
      <p className="aide">Contrôle à blanc {projet?.brouillon ? 'sur le brouillon' : 'sur le projet'}, par {cr.personne.label}, refait après chaque modification. Rien n'est écrit.{cr.counts.warnings > 0 && ' Un avertissement n\'empêche pas de reprendre la ligne.'}</p>
      <div className="gestes">
        <Segmente label="Lignes du compte rendu" valeur={onglet} changer={setChoisi} options={([['rejected', 'Refusées'], ['warnings', 'Avertissements'], ['all', 'Toutes']] as [Onglet, string][]).map(([valeur, t]) => ({ valeur, libelle: `${t} (${compter(cr, valeur)})` }))} />
        {parColonne.length > 0 && <ChampChoix label="Colonne" labelCache valeur={filtre} vide="Toutes les colonnes" options={parColonne.map(([n, x]) => ({ valeur: n, libelle: n, detail: [x.errors && pluriel(x.errors, 'erreur'), x.warnings && pluriel(x.warnings, 'avertissement')].filter(Boolean).join(', ') }))} changer={setColonne} />}
      </div>
      {lignes.length ? <ul className="lignes" aria-label="Lignes du fichier">{lignes.slice(0, 200).map((l) => (
        <li key={l.line}><span>Ligne {l.line} <small>{ISSUES[l.outcome] ?? l.outcome}</small>{[...(l.errors ?? []).map((x: any) => ({ ...x, erreur: true })), ...(l.warnings ?? [])].map((x: any, i) => <span key={i} className="remarque">{x.column && <strong>{x.column} : </strong>}{x.message}{!x.erreur && ' (avertissement)'}</span>)}</span></li>
      ))}</ul> : <p className="aide">Aucune ligne ici.</p>}
      {lignes.length > 200 && <p className="aide">Et {pluriel(lignes.length - 200, 'autre ligne', 'autres lignes')}.</p>}
    </div>
  );
}
function Essai({ d, a, error, choisir }: { d: TypeFiche; a: any; error: unknown; choisir: (f: string) => void }) {
  const fermee = useLecture();
  const deposer = () => fenetre.poser({ sorte: 'fichier', module: d.module! });
  if (error) return <p className="aide">Essai impossible : {(error as Error).message}.</p>;
  if (!a) return <p className="aide" role="status">Contrôle à blanc du fichier d'essai…</p>;
  const f = a.fichiers.find((x: any) => x.nom === a.fichier);
  return (
    <>
      <p className="aide">Fichiers fictifs seulement : le vrai fichier n'entre jamais dans le studio.</p>
      {a.fichiers.length > 0 && <ChampChoix label="Fichier d'essai" valeur={a.fichier} options={a.fichiers.map((x: any) => ({ valeur: x.nom, libelle: x.nom, detail: x.tenu ? 'Tenu à l\'écart' : x.cite ? undefined : 'Aucun scénario de cette reprise ne le cite' }))} changer={choisir} />}
      {f?.tenu && <p><Marque>Tenu à l'écart</Marque> Seul un scénario tenu à l'écart le cite : vous le voyez, l'assistant ne le voit pas.</p>}
      {a.inventaire?.illisible && <Alerte ton="erreur" titre="Ce fichier ne se lit pas"><p>{a.inventaire.illisible}. Vérifiez l'encodage et le séparateur, dans les réglages de la reprise, ou déposez un autre fichier.</p></Alerte>}
      {a.inventaire && !a.inventaire.illisible && a.compteRendu && <CompteRendu key={a.fichier} cr={a.compteRendu} />}
      {!fermee && <LigneAjouter faire={deposer}>Déposer un fichier d'essai fictif…</LigneAjouter>}
    </>
  );
}

// ---- Règles de la reprise ------------------------------------------------------------------------------------------------

function Manques({ d, a }: { d: TypeFiche; a: any }) {
  const fermee = useLecture();
  const absentes: string[] = a?.inventaire?.manquantes ?? [];
  return <>
    {d.nonCouverts.length > 0 && <Alerte ton="attention" titre={`${pluriel(d.nonCouverts.length, 'champ obligatoire', 'champs obligatoires')} que rien ne remplit`}>
      <ul className="lignes">{d.nonCouverts.map((m: any) => <li key={m.nom}><span>{m.label}</span>{!fermee && m.type !== 'relation' && <Bouton petit variante="nu" onPress={() => fenetre.poser({ sorte: 'fixer', reprise: d, membre: m.nom })}>Fixer une valeur…</Bouton>}</li>)}</ul>
    </Alerte>}
    {absentes.length > 0 && <Alerte ton="attention" titre={`${pluriel(absentes.length, 'colonne liée', 'colonnes liées')} hors du fichier d'essai`}><p>{absentes.join(', ')}.</p></Alerte>}
  </>;
}
function Fixes({ d }: { d: TypeFiche }) {
  const fermee = useLecture();
  const { saisir } = useSaisie(elementDe(d));
  return <ul className="lignes">{d.constantes.map((c: any) => <li key={c.membre}><span>{c.phrase}</span>{!fermee && <Bouton petit variante="nu" aria-label={`Retirer la valeur fixe de « ${c.label} »`} onPress={() => void saisir(geste(d, 'retirerValeurFixe', { membre: c.membre }))}>Retirer</Bouton>}</li>)}</ul>;
}
function Reconnaitre({ d }: { d: TypeFiche }) {
  const def = d.definition ?? {};
  const remplis = d.membres.filter((m: any) => m.rempli);
  const auteurs = remplis.filter((m: any) => m.type === 'relation' && m.versUn);
  return (
    <div>
      <Propriete label="Une ligne se reconnaît par" type="choix" vide="La clé métier de l'objet" valeur={def.match?.[0] ?? null} options={remplis.filter((m: any) => m.type !== 'relation').map((m: any) => ({ valeur: m.nom, libelle: m.label }))} op={(v) => modifier(d, { match: v ? [v] : null })} />
      <Propriete label="Si l'enregistrement existe déjà" type="choix" valeur={def.onExisting ?? 'reject'} options={EXISTANT} op={(v) => modifier(d, { onExisting: v })} />
      {remplis.filter((m: any) => m.etat).map((m: any) => {
        const actuels: string[] = def.states?.[m.nom] ?? [];
        return <Propriete key={m.nom} label={`États admis de « ${m.label} »`} type="etiquettes" vide="Aucun" valeur={actuels} aide="Écrits tels quels, sans passer par une transition." options={m.valeurs.map((v: any) => ({ valeur: v.code, libelle: `${v.label}${m.attente?.includes(v.code) ? ' (attend une approbation)' : ''}` }))} op={(v) => changements(actuels, v, (etat) => geste(d, 'admettreEtat', { membre: m.nom, etat }), (etat) => geste(d, 'retirerEtat', { membre: m.nom, etat }))} />;
      })}
      <Propriete label="Circuits d'approbation en attente" type="choix" vide="Ne pas en ouvrir" valeur={def.openCircuits?.author ?? null} options={auteurs.map((m: any) => ({ valeur: m.nom, libelle: `Les ouvrir ; auteur d'origine : ${m.label}` }))} op={(v) => changerAuteur(d, v)} />
    </div>
  );
}
function Leves({ d }: { d: TypeFiche }) {
  const e = d.definition?.exempt ?? {};
  const possibles = [
    ...d.membres.filter((m: any) => m.notInPast && m.rempli).map((m: any) => ({ cle: `m:${m.nom}`, cible: { membre: m.nom }, libelle: `« ${m.label} » peut être dans le passé` })),
    ...d.reglesValidation.map((x: any) => ({ cle: `r:${x.nom}`, cible: { regle: x.nom }, libelle: `La règle « ${x.label} » ne s'applique pas` })),
  ];
  const actuels = [...(e.notInPast ?? []).map((m: string) => `m:${m}`), ...(e.rules ?? []).map((r: string) => `r:${r}`)];
  const cible = (cle: string) => possibles.find((p) => p.cle === cle)?.cible ?? (cle.startsWith('m:') ? { membre: cle.slice(2) } : { regle: cle.slice(2) });
  return (
    <div>
      {possibles.length > 0 && <Propriete label="Contrôles levés" type="etiquettes" vide="Aucun : tous s'appliquent" valeur={actuels} options={possibles.map((p) => ({ valeur: p.cle, libelle: p.libelle }))} op={(v) => changements(actuels, v, (c) => geste(d, 'exempterDeControle', cible(c)), (c) => geste(d, 'leverExemption', cible(c)))} />}
      <Propriete label="Corriger des enregistrements clos" type="zone" valeur={d.definition?.correctClosed?.reason} invite="Non. Écrivez un motif pour les corriger" op={(v) => modifier(d, { correctClosed: v ? { reason: v } : null })} />
      <Propriete label="Admettre une structure vide" type="bascule" valeur={d.definition?.unscoped === 'allow'} op={(v) => modifier(d, { unscoped: v ? 'allow' : null })} />
      <p className="aide">Ce qui est levé ici ne vaut que pendant la reprise, et paraît en réserve au bon de livraison.</p>
    </div>
  );
}
function QuiLaLance({ d }: { d: TypeFiche }) {
  const actuels = d.roles.filter((r: any) => r.autorise).map((r: any) => r.nom);
  const droit = (op: string) => (role: string) => ({ op, module: d.module, role, reprise: d.nom });
  return d.roles.length ? <Propriete label="Rôles" type="etiquettes" valeur={actuels} vide="Aucun : personne ne peut la lancer" options={d.roles.map((r: any) => ({ valeur: r.nom, libelle: r.label }))} op={(v) => changements(actuels, v, droit('autoriserReprise'), droit('retirerAutorisationDeReprise'))} />
    : <p className="aide">Ce module n'a pas encore de rôle. <a href={`#/modele/droits/${d.module}`}>Ouvrir ses droits</a></p>;
}

// ---- Fiche et panneau ----------------------------------------------------------------------------------------------------

const supprimer = (d: TypeFiche, element: Element): Action => ({ libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer la reprise « ${d.label} » ?`, element, op: { op: 'supprimerReprise', module: d.module, reprise: d.nom }, vers: vers(d.module) }) });

function Contenu({ d }: { d: TypeFiche }) {
  const [fichier, setFichier] = useState<string | null>(null);
  const { data: a, error, isPlaceholderData } = useEssai(d, fichier);
  const fixables = membresAFixer(d).length > 0;
  const fixer = () => fenetre.poser({ sorte: 'fixer', reprise: d, membre: null });
  return (
    <>
      <Manques d={d} a={a} />
      <Partie id="correspondance" titre="Colonnes du fichier" compte={d.colonnes.length}><Colonnes d={d} a={a} /></Partie>
      <Partie id="fixes" titre="Valeurs fixes" compte={d.constantes.length} estVide={!d.constantes.length} vide="Aucune : chaque valeur vient du fichier." ajouter={fixables ? { libelle: 'Fixer une valeur', faire: fixer } : undefined}>{d.constantes.length > 0 && <Fixes d={d} />}</Partie>
      <Partie id="essai" titre="Essai"><div aria-busy={isPlaceholderData || undefined} className="essai-reprise"><Essai d={d} a={a} error={error} choisir={setFichier} /></div></Partie>
      <Partie id="reconnaitre" titre="Existant et états"><Reconnaitre d={d} /></Partie>
    </>
  );
}

export function FicheReprise({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionAssistant();
  return (
    <SelonFiche requete={requete} retour="#/modele/reprises">{(d) => {
      const op = (cle: string) => (v: unknown) => modifier(d, { [cle]: v });
      const source = (cle: string) => (v: unknown) => modifier(d, { source: { [cle]: v } });
      const usages = d.utilisePar ?? [];
      const s = d.definition?.source ?? {};
      return (
        <Fiche large element={element} nom={d.label!} sorte={`Reprise de données · ${module(d.module)}`} liste={{ href: vers(d.module), libelle: 'Reprises de données' }}
          actions={[assistant(element, `Reprise ${d.label}`), { libelle: 'Changer le nom technique…', icone: 'crayon', faire: () => fenetre.poser({ sorte: 'renommer', reprise: element, libelle: d.label! }) }, supprimer(d, element)]}
          titre={<Propriete seul type="titre" label="Nom de la reprise" valeur={d.label} requis op={op('label')} />}
          phrase={<><Propriete seul type="zone" label="Description" valeur={d.definition?.description} invite="Dire d'où vient ce fichier" op={op('description')} /><p>Remplit {d.entite ? <LienElement element={{ sorte: 'entite', module: d.entite.module, nom: d.entite.nom }}>{d.entite.label}</LienElement> : 'un objet absent'} depuis un {d.source.phrase}{d.apres.length > 0 && <>, après {d.apres.map((x: any, i: number) => <span key={x.nom}>{i > 0 && ' et '}<LienElement element={{ sorte: 'reprise', module: d.module, nom: x.nom }}>{x.label}</LienElement></span>)}</>}.</p></>}>
          <Contenu key={`${d.module}:${d.nom}`} d={d} />
          <Partie id="qui" titre="Qui peut la lancer" compte={d.roles.filter((r: any) => r.autorise).length}><QuiLaLance d={d} /></Partie>
          <Partie id="leves" titre="Exceptions"><Leves d={d} /></Partie>
          <Partie id="utilise" titre="Utilisé par" compte={usages.length} estVide={!usages.length} vide="Rien dans le modèle ne s'en sert encore."><UtilisePar lignes={usages} module={d.module} sujet={{ sorte: 'Reprise de données', titre: d.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages">
            <Propriete label="Encodage du fichier" type="choix" valeur={s.encoding ?? 'utf-8'} options={ENCODAGES} op={source('encoding')} />
            <Propriete label="Séparateur" type="choix" valeur={s.separator ?? ','} options={SEPARATEURS} op={source('separator')} />
            <Propriete label="Ligne des titres" type="nombre" valeur={s.headerRow ?? 1} requis op={source('headerRow')} />
            <Ligne label="Nom technique"><p><code>{d.nom}</code></p></Ligne>
          </Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

export function PanneauReprise({ element }: { element: Element }) {
  const requete = useFiche(element);
  return (
    <SelonFiche requete={requete}>{(d) => (
      <Panneau sorte="Reprise de données" titre={d.label!} element={element} actions={[supprimer(d, element)]}>
        {d.description && <p>{d.description}</p>}
        <Ligne label="Remplit"><p>{d.entite?.label ?? '—'}</p></Ligne>
        <Ligne label="Colonnes liées"><p>{d.colonnes.map((c: any) => c.entete).join(', ') || 'Aucune'}</p></Ligne>
        {d.nonCouverts.length > 0 && <Alerte ton="attention" titre={`${pluriel(d.nonCouverts.length, 'champ obligatoire', 'champs obligatoires')} que rien ne remplit`}><p>{d.nonCouverts.map((m: any) => m.label).join(', ')}.</p></Alerte>}
        <QuiLaLance d={d} />
      </Panneau>
    )}</SelonFiche>
  );
}

export function ReprisesDuModule({ element, reprises, active }: { element: Element; reprises: { nom: string; label: string }[]; active: ReactNode }) {
  const requete = useFiche(element);
  const module = element.module!;
  return (
    <SelonFiche requete={requete} retour="#/modele/reprises">{(f) => {
      const fichiers: any[] = f.fichiersDImport ?? [];
      return (
        <Fiche element={element} nom={f.label!} sorte="Reprises du module" titre={f.label} liste={{ href: '#/modele/reprises', libelle: 'Reprises de données' }}>
          {active}
          <Partie id="liste" titre="Reprises" compte={reprises.length} estVide={!reprises.length} vide="Aucune : une reprise remplit un objet depuis un fichier de l'ancien outil, au démarrage." ajouter={{ libelle: 'Ajouter une reprise', faire: () => fenetre.poser({ sorte: 'creer', module }) }}>
            {reprises.length > 0 && <ul className="lignes">{reprises.map((x) => <li key={x.nom}><LienElement element={{ sorte: 'reprise', module, nom: x.nom }}>{x.label}</LienElement></li>)}</ul>}
          </Partie>
          <Partie id="fichiers" titre="Fichiers d'essai" compte={fichiers.length} estVide={!fichiers.length} vide="Aucun. Fichiers fictifs seulement : le vrai fichier n'entre jamais dans le studio." ajouter={{ libelle: 'Déposer un fichier d\'essai fictif', faire: () => fenetre.poser({ sorte: 'fichier', module }) }}>
            {fichiers.length > 0 && <ul className="lignes">{fichiers.map((x) => <li key={x.nom}><span>{x.nom} {!x.cite && <small>aucun scénario ne le cite</small>}</span></li>)}</ul>}
          </Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}
