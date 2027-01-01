// Créations de la page des objets : on demande le nom, le reste a une valeur par défaut et se règle ensuite.
import { useState } from 'react';
import { adresseDe, avecPanneau } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import { ficheConnue, perimer, useFiche, useIndex } from '../../api/requetes';
import type { Element, Fiche, Operation } from '../../api/types';
import { Alerte, Bouton, Silhouette } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte, ChoixPhrases, lireTexte } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire } from '../../atelier/saisie';
import { aller, route } from '../../cadre/route';
import { useMagasin } from '../../magasin';
import { SelonFiche } from '../../gabarits';
import { ChoisirPlusieurs } from '../../metier/ChoisirPlusieurs';
import { useLibelleModule } from '../../metier/Liens';
import { auPluriel, MESSAGE_MEMBRE, MESSAGE_TYPE, MOTIF_MEMBRE, MOTIF_TYPE, nomDeChamp, nomDObjet, valeursDuTexte } from '../../metier/noms';
import { CONTRAINTE_VIDE, contrainteDe, definitionDuSens, fautesDeContrainte, NOMBRES, optionsDeMembre, optionsDeType, PhraseDuSens, REGLES, type SaisieContrainte, type Sens } from '../../metier/objets';
import { attributsVises, reglagesDAttributs, reglerAttributs, type ReglageDAttribut } from '../../metier/plusieurs';
import { proposer } from '../../metier/proposer';
import { elementObjet, fenetre, fermerFenetre, nomsPris, useSchemaObjets } from './commun';

const requis = (v: string) => (v.trim() ? null : 'Ce champ est obligatoire.');

// ---- Objet --------------------------------------------------------------------------------------------------------

/** Ouvre un objet créé là où l'on est : dans le panneau du schéma, sinon sur sa fiche. */
function ouvrirObjet(e: Element) {
  const r = route.lire();
  aller(r.schema || !r.element || r.element.sorte === 'module' ? avecPanneau(r.adresse, e) as string : adresseDe(e)!);
}
/** Définition d'un objet neuf : un premier attribut le nomme, le reste s'ajoute ensuite. */
export function definirObjet(singular: string, plural: string, premier: string) {
  const champ = nomDeChamp(premier);
  return { label: { singular, plural }, display: champ, attributes: { [champ]: { type: 'text', label: premier.trim(), required: true } } };
}
export function CreerObjet({ module, dansLeSchema }: { module: string; dansLeSchema?: boolean }) {
  const { data: index } = useIndex();
  const pris = index?.modules.find((m) => m.nom === module)?.entites?.map((e) => e.nom) ?? [];
  const nom = (v: { nom: string }) => nomDObjet(v.nom, pris);
  return (
    <Formulaire sujet="Nouvel objet" element={{ sorte: 'module', module }} depart={{ nom: '', pluriel: '', premier: 'Libellé' }} bouton="Créer l'objet" fermer={fermerFenetre}
      controler={(v) => ({ nom: requis(v.nom), premier: requis(v.premier) })}
      op={(v) => ({ op: 'ajouterEntite', module, entite: nom(v), definition: definirObjet(v.nom.trim(), v.pluriel.trim() || auPluriel(v.nom), v.premier) })}
      apres={(v) => {
        const e = { sorte: 'entite', module, nom: nom(v) };
        requestAnimationFrame(() => { if (dansLeSchema) ouvrirObjet(e); else aller(adresseDe(e)!); });
      }}>
      {({ v, poser, erreurs }) => (
        <>
          <ChampTexte label="Nom" requis valeur={v.nom} erreur={erreurs.nom} invite="Demande d'achat" changer={(x) => poser({ nom: x })} />
          <ChampTexte label="Au pluriel" valeur={v.pluriel} invite={v.nom.trim() ? auPluriel(v.nom) : 'Demandes d\'achat'} changer={(x) => poser({ pluriel: x })} aide="Laissez vide si la proposition convient." />
          <ChampTexte label="Premier attribut" requis valeur={v.premier} erreur={erreurs.premier} changer={(x) => poser({ premier: x })} aide="Un texte obligatoire, qui nomme chaque fiche. Les autres s'ajoutent ensuite." />
        </>
      )}
    </Formulaire>
  );
}

// ---- Attribut -----------------------------------------------------------------------------------------------------

const NOUVELLE = { nouvelle: true };
/** Saisie d'un attribut en une ligne : nom, type, obligatoire. */
export function AjouterAttribut({ f, fermer }: { f: Fiche; fermer: () => void }) {
  const listes = f.listes ?? [];
  // « Texte long » se choisit d'emblée, comme depuis un tableau collé.
  const types = [...optionsDeType(listes).flatMap((o: any) => (o.valeur.type === 'text' ? [o, { valeur: { type: 'text', multiline: true }, libelle: 'Texte long' }] : [o])), { valeur: NOUVELLE, libelle: 'Nouvelle liste de valeurs…' }];
  type V = { label: string; type: any; requis: boolean; valeurs: string };
  return (
    <Formulaire<V> sujet="Nouvel attribut" element={elementObjet(f)} depart={{ label: '', type: { type: 'text' }, requis: false, valeurs: '' }} fermer={fermer} enchainer="Ajouter et continuer"
      controler={(v) => ({ label: requis(v.label), valeurs: v.type.nouvelle && !valeursDuTexte(v.valeurs).length ? 'Écrivez au moins une valeur.' : null })}
      op={(v) => (fiche) => {
        const de = fiche ?? f;
        const attribut = nomDeChamp(v.label, nomsPris(de));
        const definition = { label: v.label.trim(), ...(v.requis ? { required: true } : {}) };
        if (!v.type.nouvelle) return { op: 'ajouterAttribut', module: f.module, entite: f.nom, attribut, definition: { ...v.type, ...definition } };
        const enumeration = nomDObjet(v.label, (de.listes ?? []).map((l: any) => l.nom));
        return { operations: [
          { op: 'ajouterEnumeration', module: f.module, enumeration, label: v.label.trim(), valeurs: valeursDuTexte(v.valeurs) },
          { op: 'ajouterAttribut', module: f.module, entite: f.nom, attribut, definition: { type: 'enum', enum: enumeration, ...definition } },
        ] };
      }}>
      {({ v, poser, erreurs }) => (
        <>
          <div className="rangee">
            <ChampTexte label="Nom de l'attribut" requis valeur={v.label} erreur={erreurs.label} invite="Date de début" changer={(label) => poser({ label })} />
            <ChampChoix label="Type" valeur={v.type} options={types} changer={(type) => poser({ type })} />
            <Case label="Obligatoire" valeur={v.requis} changer={(x) => poser({ requis: x })} />
          </div>
          {v.type.nouvelle && <ChampTexte label="Valeurs, une par ligne" type="zone" requis valeur={v.valeurs} erreur={erreurs.valeurs} invite={'Avion\nTrain\nVoiture'} changer={(valeurs) => poser({ valeurs })} aide="Pour suivre l'avancement d'une fiche (brouillon, soumise, validée), créez plutôt un cycle de vie." />}
        </>
      )}
    </Formulaire>
  );
}

// ---- Relation -----------------------------------------------------------------------------------------------------

/** Relation de `f` vers un objet, et son retour quand il en faut un. `module` : celui de l'objet visé. */
export function operationsDeRelation(f: Fiche, o: { nom: string; label: string; pluriel: string; module: string }, v: { sens: Sens; label: string; requis: boolean }): Operation[] {
  const label = v.label.trim() || (v.sens === 'un' || v.sens === 'seul' ? o.label : o.pluriel);
  const relation = nomDeChamp(label, nomsPris(f));
  const definition: Record<string, unknown> = { ...definitionDuSens(v.sens), target: o.module === f.module ? o.nom : `${o.module}:${o.nom}`, label, ...(v.requis ? { required: true } : {}) };
  // Les lignes d'un objet cloisonné par structure le suivent par leur relation vers lui, qui doit donc être déclarée.
  const inverse = v.sens === 'contient' && f.cloisonnement ? nomDeChamp(f.label!) : null;
  return [
    { op: 'ajouterRelation', module: f.module, entite: f.nom, relation, definition: { ...definition, ...(inverse ? { inverse } : {}) } },
    ...(inverse ? [{ op: 'ajouterRelation', module: f.module, entite: o.nom, relation: inverse, definition: { kind: 'manyToOne', target: f.nom, label: f.label, inverse: relation } }] : []),
  ];
}
/** « Relier » deux objets : des phrases, pas des cardinalités. Vers un autre module, ce qui manque part en proposition. */
export function AjouterRelation({ f, cible, fermer }: { f: Fiche; cible?: string; fermer: () => void }) {
  const { data } = useSchemaObjets(f.module!);
  const { data: index } = useIndex();
  if (!data) return <Silhouette lignes={3} annonce="Lecture des objets…" />;
  const objets = data.modules.flatMap((m) => m.objets.map((o) => ({ ...o, m, cle: `${m.module}:${o.nom}` })));
  const options = objets.map((o) => ({ valeur: o.cle, libelle: o.label, ...(o.m.module === f.module ? {} : { detail: o.m.label }) }));
  type V = { cible: string | null; sens: Sens; label: string; requis: boolean; lecture: boolean };
  // Qui voit cet objet sans voir celui qu'on lui relie : pour lui, le choix resterait vide.
  const lecteursDe = (cle: string): string[] => objets.find((o) => o.cle === cle)?.lecteurs ?? [];
  const sansLecture = (v: V): string[] => { const o = vise(v); return o && o.m.module === f.module && v.sens !== 'contient' ? lecteursDe(`${f.module}:${f.nom}`).filter((r) => !(o.lecteurs ?? []).includes(r)) : []; };
  const nomDuRole = (r: string) => index?.modules.find((m) => m.nom === f.module)?.roles?.find((x) => x.nom === r)?.label ?? r;
  const vise = (v: V) => objets.find((o) => o.cle === v.cible);
  const nomPropose = (v: V) => { const o = vise(v); return o ? (v.sens === 'un' || v.sens === 'seul' ? o.label : o.pluriel) : ''; };
  const manque = (v: V) => { const o = vise(v); return o ? { module: Boolean(o.m.aDeclarer), objet: Boolean(o.aExposer) } : { module: false, objet: false }; };
  const incomplet = (v: V) => { const x = manque(v); return x.module || x.objet; };
  const moi = { label: f.label!, pluriel: f.definition?.label?.plural };
  const operation = (v: V, fiche: Fiche) => { const o = vise(v)!; return [...operationsDeRelation(fiche, { ...o, module: o.m.module }, v), ...(v.lecture ? sansLecture(v).map((role) => ({ op: 'modifierDroits', module: f.module, role, entite: o.nom, acces: 'read' })) : [])]; };
  const proposer = async (v: V) => {
    if (!incomplet(v)) return false;
    const o = vise(v)!;
    const x = manque(v);
    const operations: Operation[] = [
      ...(x.objet ? [{ op: 'exporter', module: o.m.module, genre: 'entite', element: o.nom, acces: 'read' }] : []),
      ...(x.module ? [{ op: 'ajouterDependance', module: f.module, dependance: o.m.module, ...(o.m.version ? { version: o.m.version } : {}) }] : []),
      ...operation(v, ficheConnue(elementObjet(f)) ?? f),
    ];
    const demande = `Relier « ${f.label} » à « ${o.label} » du module « ${o.m.label} »`;
    const p = await appeler('POST', '/api/propositions', { demande, perimetre: [...new Set([f.module, ...(x.objet ? [o.m.module] : [])])].map((module) => ({ module })), operations: operations.map((op) => ({ ...op, pourquoi: demande })) });
    void perimer();
    requestAnimationFrame(() => aller(`#/propositions/${p.id}`));
    return true;
  };
  return (
    <Formulaire<V> sujet="Nouvelle relation" element={elementObjet(f)} depart={{ cible: cible ?? null, sens: 'un', label: '', requis: false, lecture: true }} fermer={fermer} bouton={(v) => (incomplet(v) ? 'Préparer la proposition' : 'Relier')}
      controler={(v) => ({ cible: v.cible ? null : 'Choisissez l\'objet à relier.' })} envoyer={proposer}
      op={(v) => (fiche) => ({ operations: operation(v, fiche ?? f) })}>
      {({ v, poser, erreurs }) => {
        const o = vise(v);
        const x = manque(v);
        const ailleurs = o && o.m.module !== f.module;
        const phrases: Sens[] = ['un', 'plusieurs', 'contient', 'seul'];
        return (
          <>
            {cible && o ? <p>De <strong>{f.label}</strong> vers <strong>{o.label}</strong>{ailleurs && <>, du module « {o.m.label} »</>}.</p>
              : <ChampChoix label="Objet à relier" requis valeur={v.cible} erreur={erreurs.cible} options={options} changer={(c) => poser({ cible: c, ...(v.sens === 'contient' && !String(c).startsWith(`${f.module}:`) ? { sens: 'un' } : {}) })} />}
            {o && (
              <>
                <ChoixPhrases label="Ce qui les relie" valeur={v.sens} changer={(sens) => poser({ sens })} options={phrases.map((s) => ({ valeur: s, phrase: <PhraseDuSens s={s} a={moi} b={o} />, empeche: s === 'contient' && ailleurs ? 'Possible dans un même module seulement.' : null }))} />
                <ChampTexte label="Nom de la relation" valeur={v.label} invite={nomPropose(v)} changer={(label) => poser({ label })} aide={`Ce qu'on lira sur une fiche de « ${f.label} ». Laissez vide si la proposition convient.`} />
                <Case label="Obligatoire" valeur={v.requis} changer={(r) => poser({ requis: r })} />
                {sansLecture(v).length > 0 && <Case label={`Laisser ${sansLecture(v).map((r) => `«\u00a0${nomDuRole(r)}\u00a0»`).join(', ')} consulter «\u00a0${o.pluriel}\u00a0» : sans cela, ce choix resterait vide`} valeur={v.lecture} changer={(lecture) => poser({ lecture })} />}
                {incomplet(v) && <Alerte ton="attention" titre="Il manque un accord entre les deux modules"><p>{[x.objet && `« ${o.label} » n'est pas mis à disposition par le module « ${o.m.label} »`, x.module && `ce module ne déclare pas qu'il se sert de « ${o.m.label} »`].filter(Boolean).join(', et ')}. Tout sera préparé en une proposition, que vous relirez avant de l'accepter.</p></Alerte>}
              </>
            )}
          </>
        );
      }}
    </Formulaire>
  );
}

// ---- Contrainte ---------------------------------------------------------------------------------------------------

/** Phrase guidée : « Date de fin » « vient après » « Date de début ». */
export function AjouterContrainte({ f, fermer }: { f: Fiche; fermer: () => void }) {
  const membres = optionsDeMembre(f);
  const attribut = (n: string | null) => (n ? f.definition?.attributes?.[n] : null);
  return (
    <Formulaire<SaisieContrainte> sujet="Nouvelle contrainte" element={elementObjet(f)} depart={CONTRAINTE_VIDE} fermer={fermer} controler={fautesDeContrainte}
      op={(v) => ({ op: 'ajouterContrainte', module: f.module, entite: f.nom, contrainte: contrainteDe(v, f) })}>
      {({ v, poser, erreurs }) => {
        const cond = attribut(v.condition);
        const valeurs = cond?.type === 'boolean' ? [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }]
          : cond?.type === 'enum' ? ((f.listes ?? []).find((l: any) => l.nom === cond.enum)?.valeurs ?? []).map((x: any) => ({ valeur: x.code, libelle: x.label ?? x.code })) : null;
        return (
          <>
            <div className="rangee">
              <ChampChoix label="Attribut" requis valeur={v.champ} erreur={erreurs.champ} options={membres} changer={(champ) => poser({ champ })} />
              <ChampChoix label="Contrainte" valeur={v.regle} options={REGLES} changer={(regle) => poser({ regle })} />
              {v.regle === 'between' ? <><ChampTexte label="Minimum" requis valeur={v.min} erreur={erreurs.min} changer={(min) => poser({ min })} /><ChampTexte label="Maximum" requis valeur={v.max} erreur={erreurs.max} changer={(max) => poser({ max })} /></>
                : v.regle === 'requiredIf' ? <ChampChoix label="Attribut de la condition" requis valeur={v.condition} erreur={erreurs.condition} options={membres} changer={(condition) => poser({ condition, valeur: '' })} />
                  : <ChampChoix label={v.regle === 'unique' ? 'Avec' : 'Autre attribut'} valeur={v.avec} erreur={erreurs.avec} vide={v.regle === 'unique' ? undefined : 'Aucun, une valeur'} options={membres} changer={(avec) => poser({ avec })} />}
            </div>
            {v.regle === 'requiredIf' && v.condition && (
              <div className="rangee">
                <ChampChoix label="Comparaison" valeur={v.egal} options={[{ valeur: true, libelle: 'est' }, { valeur: false, libelle: 'n\'est pas' }]} changer={(egal) => poser({ egal })} />
                {valeurs?.length ? <ChampChoix label="Valeur" requis valeur={v.valeur === '' ? null : v.valeur} erreur={erreurs.valeur} options={valeurs} changer={(valeur) => poser({ valeur })} /> : <ChampTexte key={v.condition} label="Valeur" requis valeur={String(v.valeur)} erreur={erreurs.valeur} type={NOMBRES.includes(cond?.type) ? 'nombre' : 'texte'} changer={(valeur) => poser({ valeur })} />}
              </div>
            )}
            {!v.avec && ['after', 'before', 'greaterThan', 'lessThan'].includes(v.regle) && <ChampTexte label="Valeur" valeur={String(v.valeur)} erreur={erreurs.valeur} type={attribut(v.champ)?.type === 'date' ? 'date' : 'texte'} changer={(valeur) => poser({ valeur })} />}
            <ChampTexte label="Message à l'utilisateur" requis={v.regle === 'unique'} valeur={v.message} erreur={erreurs.message} invite="La date de fin doit suivre la date de début" changer={(message) => poser({ message })} />
          </>
        );
      }}
    </Formulaire>
  );
}

// ---- Listes de valeurs --------------------------------------------------------------------------------------------

/** Nouvelle liste ; avec `attribut`, elle devient aussitôt son type. */
export function CreerListe({ element, module, pris, attribut, libelle = '', fermer, ouvrir }: { element: Element; module: string; pris: string[]; attribut?: { entite: string; nom: string }; libelle?: string; fermer: () => void; ouvrir?: boolean }) {
  return (
    <Formulaire sujet="Nouvelle liste de valeurs" element={element} depart={{ label: libelle, valeurs: '' }} bouton="Créer la liste" fermer={fermer}
      controler={(v) => ({ label: requis(v.label), valeurs: valeursDuTexte(v.valeurs).length ? null : 'Écrivez au moins une valeur.' })}
      ouvrir={ouvrir ? (v) => ({ sorte: 'enumeration', module, nom: nomDObjet(v.label, pris) }) : undefined}
      op={(v) => {
        const enumeration = nomDObjet(v.label, pris);
        const liste: Operation = { op: 'ajouterEnumeration', module, enumeration, label: v.label.trim(), valeurs: valeursDuTexte(v.valeurs) };
        return attribut ? { operations: [liste, { op: 'modifierAttribut', module, entite: attribut.entite, attribut: attribut.nom, changements: { type: 'enum', enum: enumeration } }] } : liste;
      }}>
      {({ v, poser, erreurs }) => (
        <>
          <ChampTexte label="Nom de la liste" requis valeur={v.label} erreur={erreurs.label} invite="Moyen de transport" changer={(label) => poser({ label })} />
          <ChampTexte label="Valeurs, une par ligne" type="zone" requis valeur={v.valeurs} erreur={erreurs.valeurs} invite={'Avion\nTrain\nVoiture'} changer={(valeurs) => poser({ valeurs })} aide="Pour suivre l'avancement d'une fiche (brouillon, soumise, validée), créez plutôt un cycle de vie." />
        </>
      )}
    </Formulaire>
  );
}

// ---- Renommage ----------------------------------------------------------------------------------------------------

/** Nom technique : son changement se voit d'abord à blanc, car il touche tout ce qui le cite. */
function Renommer({ element, genre, libelle }: { element: Element; genre: 'entite' | 'membre'; libelle: string }) {
  const [nom, setNom] = useState(element.nom!);
  const [erreur, setErreur] = useState<string | null>(null);
  const objet = genre === 'entite' ? element : { sorte: 'entite', module: element.module, nom: element.entite };
  const voir = () => {
    const lu = lireTexte(nom, { requis: true, motif: genre === 'entite' ? MOTIF_TYPE : MOTIF_MEMBRE, messageMotif: genre === 'entite' ? MESSAGE_TYPE : MESSAGE_MEMBRE });
    if (lu.erreur || lu.valeur === element.nom) { setErreur(lu.erreur ?? 'C\'est déjà son nom.'); return; }
    const r = route.lire();
    const neuf = { ...element, nom: lu.valeur };
    const enPanneau = r.panneau && JSON.stringify(r.panneau) === JSON.stringify(element) && !(r.element && adresseDe(r.element) === adresseDe(objet));
    fermerFenetre();
    void confirmer({ titre: `Renommer « ${libelle} » en ${lu.valeur} ?`, verbe: 'Renommer', danger: false, element: objet, ...(genre === 'membre' ? { cible: element } : {}), vers: enPanneau ? avecPanneau(r.adresse, neuf) as string : adresseDe(neuf)!, op: { op: 'renommer', module: element.module, genre, ...(genre === 'membre' ? { entite: element.entite } : {}), ancien: element.nom, nouveau: lu.valeur } });
  };
  return (
    <form className="formulaire" noValidate onSubmit={(e) => { e.preventDefault(); voir(); }}>
      <ChampTexte focus label="Nom technique" requis valeur={nom} erreur={erreur} changer={setNom} aide="Il change partout où il est cité. Le libellé, lui, se modifie sur la fiche." />
      <div className="gestes"><Bouton type="submit" variante="principal">Voir ce qui change</Bouton><Bouton variante="nu" onPress={fermerFenetre}>Annuler</Bouton></div>
    </form>
  );
}

export function Relier({ source, cible }: { source: Element; cible?: string }) {
  const { data } = useFiche(source);
  return data ? <AjouterRelation f={data} cible={cible} fermer={fermerFenetre} /> : <Silhouette lignes={3} />;
}
/** Fenêtre ouverte par la page, une à la fois. */
/** Un même réglage pour plusieurs attributs : une proposition, une ligne par attribut. */
function ReglerPlusieurs({ f }: { f: Fiche }) {
  return (
    <Formulaire<{ reglage: ReglageDAttribut; noms: string[] }> sujet="Réglage de plusieurs attributs" element={elementObjet(f)} depart={{ reglage: 'obligatoire', noms: [] }} fermer={fermerFenetre} bouton="Préparer la proposition"
      controler={(v) => ({ noms: reglerAttributs(f, v.reglage, v.noms).operations.length ? null : 'Cochez au moins un attribut.' })}
      op={() => ({ operations: [] })}
      envoyer={async (v) => { const p = reglerAttributs(f, v.reglage, v.noms); await proposer(p.demande, p.perimetre, p.operations, { fermer: fermerFenetre }); return true; }}>
      {({ v, poser, erreurs }) => <>
        <ChampChoix label="Réglage" valeur={v.reglage} options={reglagesDAttributs(f)} changer={(reglage) => poser({ reglage })} />
        <ChoisirPlusieurs legende="Attributs et relations" candidats={attributsVises(f, v.reglage)} choisis={v.noms} erreur={erreurs.noms} changer={(noms) => poser({ noms })} />
        <p className="aide">Rien n'est encore écrit : la proposition se relit ligne à ligne.</p>
      </>}
    </Formulaire>
  );
}

export function Fenetres({ schema }: { schema: boolean }) {
  const o = useMagasin(fenetre);
  const module = useLibelleModule();
  const { data: index } = useIndex();
  const vise = useFiche(o?.sorte === 'plusieurs' ? o.element : null);
  // Une carte se montre dans le dessin, pas dans une fenêtre.
  if (!o || o.sorte === 'lie' || o.sorte === 'nommer' || ('carte' in o && o.carte)) return null;
  if (o.sorte === 'objet') return <Fenetre titre={`Nouvel objet${(index?.modules.length ?? 0) > 1 ? ` du module « ${module(o.module)} »` : ''}`} fermer={fermerFenetre}><CreerObjet module={o.module} dansLeSchema={schema} /></Fenetre>;
  if (o.sorte === 'relation') return <Fenetre titre="Relier deux objets" fermer={fermerFenetre}><Relier source={o.source} cible={o.cible} /></Fenetre>;
  if (o.sorte === 'plusieurs') return <Fenetre titre={`Régler plusieurs attributs${vise.data ? ` de « ${vise.data.label} »` : ''}`} fermer={fermerFenetre}><SelonFiche frais requete={vise}>{(f) => <ReglerPlusieurs f={f} />}</SelonFiche></Fenetre>;
  return <Fenetre titre={`Renommer « ${o.libelle} »`} fermer={fermerFenetre}><Renommer element={o.element} genre={o.genre} libelle={o.libelle} /></Fenetre>;
}
