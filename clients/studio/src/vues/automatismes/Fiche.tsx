// Fiches et panneaux des automatismes : un traitement planifié, un service externe, un numéro automatique, une réaction,
// un événement. Chacun se lit par sa phrase, puis ses réglages se modifient sur place. L'adresse et le mot de passe d'un
// service n'y figurent jamais : l'exploitant les règle à l'installation.
import { useEffect, useState, type ReactNode } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, Ligne, LienBouton, LigneAjouter, Marque, pluriel, Replie, Segmente, Silhouette, type Action } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { confirmer, Propriete, useElement, useLecture, useSaisie } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import {
  ATTENTES, ceQueFait, changerDestinataire, changerMoment, changerTexte, citablesDe, declencheursDe, ecrireHoraire, elementDeLaChaine, FREQUENCES, friseDesEssais, INTERVALLES, JOURS, JOURS_DU_MOIS, lireHoraire,
  momentDe, MORCEAUX, optionsMoment, PERIODES, reactionsDe, REPONSES, retirerNumero, suitesDe, supprimerTraitement, TENTATIVES, type Chaine, type Declencheur, type Horaire, type NoeudChaine, type Reponse,
} from '../../metier/automatismes';
import { LienCondition } from '../../metier/condition/LienCondition';
import { avecActuel } from '../../metier/cycles';
import { destinataireLu, enLibelles, optionsDestinataires } from '../../metier/messages';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { adresseNouveau, reagirA, useChaine, useEssai, useFormat } from './commun';

const vers = (module?: string) => `#/modele/automatismes/${module}`;
const elementReaction = (r: any): Element => ({ sorte: 'reaction', module: r.module, fonctionnalite: r.fonctionnalite, nom: r.id ?? r.nom });

// ---- Traitement planifié --------------------------------------------------------------------------------------------

function Quand({ f }: { f: TypeFiche }) {
  const t = f.traitement;
  const element = useElement();
  const h = lireHoraire(t.horaire);
  const planifier = (changements: Record<string, unknown>) => ({ op: 'job.modifierPlanification', module: f.module, element: f.nom, changements });
  const horaire = (cle: keyof Horaire) => (v: any) => planifier({ periodicite: ecrireHoraire({ ...h, [cle]: v }) });
  return (
    <div>
      <Propriete label="Fréquence" type="choix" valeur={h.frequence} options={FREQUENCES} op={horaire('frequence')} />
      {h.frequence === 'semaine' && <Propriete label="Jour" type="choix" valeur={h.jour} options={JOURS} op={horaire('jour')} />}
      {h.frequence === 'mois' && <Propriete label="Jour du mois" type="choix" valeur={h.jourDuMois} options={JOURS_DU_MOIS} op={horaire('jourDuMois')} />}
      {h.frequence === 'intervalle' ? <Propriete label="Toutes les" type="choix" valeur={h.intervalle} options={avecActuel(INTERVALLES, h.intervalle, h.intervalle)} op={horaire('intervalle')} /> : <Propriete label="Heure" type="heure" requis valeur={h.heure} op={horaire('heure')} />}
      {t.objet && <Propriete label={`Pour chaque « ${t.objet.label} » qui remplit`} type="choix" valeur={t.condition} options={avecActuel(t.conditions.map((c: any) => ({ valeur: c.nom, libelle: c.label })), t.condition, t.condition)} op={(filtre) => planifier({ pourChaque: { entite: t.objet.nom, filtre } })} />}
      {t.objet && <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="filter" entite={t.objet.nom} element={element} actuelle={t.condition} si="Agir sur les fiches dont" oui="Le traitement agit" suite={(r) => planifier({ pourChaque: { entite: t.objet.nom, filtre: r.nom } })} />}
    </div>
  );
}

const Reactions = ({ reactions }: { reactions: any[] }) => <ul className="lignes">{reactions.map((r) => <li key={`${r.module}:${r.id}`}><LienElement element={elementReaction(r)}>{r.phrase}</LienElement></li>)}</ul>;

function Essai({ element, bref }: { element: Element; bref?: boolean }) {
  const [date, setDate] = useState<string | null>(null);
  const { data: e, error, isPending } = useEssai(element, date);
  if (error) return <p className="aide">Essai impossible : {(error as Error).message}.</p>;
  if (isPending || !e) return <Silhouette lignes={3} annonce="Calcul des passages…" />;
  if (e.indisponible) return <p className="aide">Le modèle a des erreurs : corrigez-les pour voir ce que fera ce traitement. <a href="#/anomalies">Voir les anomalies</a></p>;
  const passages = <><ol className="lignes" aria-label="Prochains passages">{e.passages.map((p: string) => <li key={p}>{p}</li>)}</ol>{!bref && <p className="aide">Calculés à partir du {e.depart}, date du jeu d'essai. Si l'application est arrêtée à l'heure dite, un seul passage est rattrapé au redémarrage.</p>}</>;
  if (bref) return passages;
  const n = e.retenus?.total;
  const resultat = !e.retenus ? 'un passage, sans enregistrement.' : !n ? 'aucun enregistrement concerné.' : `${pluriel(n, 'enregistrement concerné', 'enregistrements concernés')} : ${e.retenus.premiers.map((x: string) => `« ${x} »`).join(', ')}${n > e.retenus.premiers.length ? '…' : ''}.`;
  return (
    <div className="cote-a-cote">
      <div><h4>Prochains passages</h4>{passages}</div>
      <div><h4>Essayer à une date</h4>
        <ChampTexte label="Date du passage" type="date" valeur={e.date} changer={(v) => { if (/^\d{4}-\d{2}-\d{2}$/.test(v)) setDate(v); }} />
        <p role="status"><strong>{e.passage.charAt(0).toUpperCase()}{e.passage.slice(1)}</strong> : {resultat}</p>
        <p className="aide">{n === 0 && 'Ce n\'est pas une erreur : choisissez une date plus lointaine, ou complétez le jeu d\'essai. '}L'essai se fait sur le jeu d'essai. Il ne modifie rien et n'envoie rien.</p>
      </div>
    </div>
  );
}

const supprimerLeTraitement = (f: TypeFiche, element: Element): Action => ({
  libelle: 'Supprimer…', icone: 'corbeille', danger: true,
  faire: () => void confirmer({
    titre: `Supprimer « ${f.label} » ?`, element, op: supprimerTraitement, vers: vers(f.module),
    note: f.traitement.evenementPartage ? <p>Ses réactions restent : un autre élément les déclenche aussi.</p> : f.traitement.reactions.length > 0 && <p>Ce qu'il déclenche part avec lui : {f.traitement.reactions.map((r: any) => r.label).join(' ; ')}.</p>,
  }),
});

// ---- Service externe -------------------------------------------------------------------------------------------------

const Echange = ({ titre, lignes, vide }: { titre: string; lignes: { champ: string; suite?: string }[]; vide: string }) => (
  <div><h4>{titre}</h4>{lignes.length ? <ul className="lignes">{lignes.map((l) => <li key={l.champ}>{l.champ}{l.suite && <small> {l.suite}</small>}</li>)}</ul> : <p className="aide">{vide}</p>}</div>
);
function Appel({ x, titre }: { x: any; titre: boolean }) {
  return (
    <div className="sous-partie">
      {titre && <h4>{x.operation}</h4>}
      <p>Quand « {x.quand} » survient{x.declencheurs.length > 0 && <> ({x.declencheurs.map((d: any, i: number) => <span key={d.label}>{i > 0 && ', '}{d.element ? <LienElement element={d.element}>{d.label}</LienElement> : d.label}</span>)})</>}. <LienElement element={elementReaction(x.reaction)}>Voir la réaction</LienElement></p>
      <div className="cote-a-cote">
        <Echange titre="Ce que l'application envoie" vide="Rien." lignes={x.envoie.map((l: any) => ({ champ: l.champ, suite: `depuis ${l.depuis}` }))} />
        <Echange titre="Ce qu'elle reçoit" vide="Rien n'est gardé de la réponse." lignes={x.recoit.map((l: any) => ({ champ: l.champ, suite: l.vers ? `rangé dans ${l.vers}` : undefined }))} />
      </div>
    </div>
  );
}
function SansReponse({ f }: { f: TypeFiche }) {
  const s = f.service;
  const op = (cle: string, faire = (v: any): unknown => v) => (v: any) => ({ op: 'service.modifierService', module: f.module, element: f.nom, changements: { [cle]: faire(v) } });
  return (
    <>
      <Propriete label="Attendre une réponse pendant" type="choix" valeur={s.delai} options={avecActuel(ATTENTES, s.delai, `${s.delai} secondes`)} op={op('delai', (v) => `PT${v}S`)} />
      <Propriete label="Puis réessayer" type="choix" valeur={s.tentatives} options={avecActuel(TENTATIVES, s.tentatives, `${s.tentatives} fois`)} op={op('tentatives')} />
      <ol className="frise" aria-label="Suite des essais">{friseDesEssais(s).map((e) => <li key={e.titre}><strong>{e.titre}</strong><small>{e.quand}</small></li>)}</ol>
      <p className="aide">{s.tentatives ? `L'échec est retenu au bout d'${s.durees[s.tentatives]}, si aucun essai n'a abouti.` : 'L\'échec est retenu dès le premier envoi manqué.'}</p>
    </>
  );
}
function Suites({ s }: { s: any }) {
  const [reponse, setReponse] = useState<Reponse>('acceptee');
  return (
    <>
      <div><Segmente label="Réponse du service" valeur={reponse} options={[...REPONSES]} changer={setReponse} /></div>
      {s.appels.map((x: any) => <div key={x.reaction.id} className="sous-partie">{s.appels.length > 1 && <h4>{x.operation}</h4>}<ol className="lignes">{suitesDe(reponse, x, s).map((t) => <li key={t}>{t}</li>)}</ol></div>)}
      <p className="aide">À l'essai, aucun appel ne part : les trois réponses sont simulées.</p>
    </>
  );
}

// ---- Fiche et panneau d'un traitement ou d'un service ------------------------------------------------------------------

function ActionsDe({ f, element }: { f: TypeFiche; element: Element }): Action {
  if (f.traitement) return supprimerLeTraitement(f, element);
  return { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer « ${f.label} » ?`, element, op: { op: 'supprimerAutomatisme', module: f.module, fonctionnalite: f.fonctionnalite, element: f.nom }, vers: vers(f.module), note: <p>{f.service?.appels.length ? 'Une réaction l\'appelle encore : retirez-la d\'abord.' : 'Son contrat et ses réponses simulées partent avec lui.'}</p> }) };
}
const modifier = (f: TypeFiche, cle: string) => (f.traitement || f.service ? (v: unknown) => ({ op: f.traitement ? 'job.modifierPlanification' : 'service.modifierService', module: f.module, element: f.nom, changements: { [cle]: v } }) : undefined);

function FicheAutomatisme({ element }: { element: Element }) {
  const requete = useFiche(element);
  const { data: index } = useIndex();
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/automatismes">{(f) => {
      const usages = f.utilisePar ?? [];
      const fct = index?.modules.find((m) => m.nom === f.module)?.fonctionnalites?.find((x) => x.nom === f.fonctionnalite)?.label ?? f.fonctionnalite;
      const t = f.traitement;
      const s = f.service;
      return (
        <Fiche element={element} nom={f.label!} sorte={`${f.typeLabel} · ${module(f.module)}`} liste={{ href: vers(f.module), libelle: 'Automatismes' }} actions={[...assistant(element, `Automatisme ${f.label}`), (t || s) && ActionsDe({ f, element })]}
          titre={<Propriete seul type="titre" label="Nom" valeur={f.label} requis op={modifier(f, 'label')} />}
          phrase={<><p>{f.phrase}</p><Propriete seul type="zone" label="Description" valeur={f.definition?.description ?? f.description} invite="Ajouter une description" op={modifier(f, 'description')} /></>}>
          {t && <>
            <Partie id="quand" titre="Quand"><Quand f={f} /></Partie>
            <Partie id="alors" titre="Ce qui se passe" compte={t.reactions.length} estVide={!t.reactions.length} vide="Rien encore : ce traitement passe, sans effet." ajouter={{ libelle: 'Ajouter une réaction', faire: () => reagirA(f.module!, t.evenement) }}>
              {t.reactions.length > 0 && <Reactions reactions={t.reactions} />}
              <AjouterReaction faire={() => reagirA(f.module!, t.evenement)} />
            </Partie>
            <Partie id="essai" titre="Essai"><Essai element={element} /></Partie>
          </>}
          {s && <>
            <Partie id="echange" titre="Ce qu'il échange" compte={s.appels.length} estVide={!s.appels.length} vide="Aucune réaction n'appelle encore ce service.">{s.appels.map((x: any) => <Appel key={x.reaction.id} x={x} titre={s.appels.length > 1} />)}</Partie>
            <Partie id="attente" titre="S'il ne répond pas"><SansReponse f={f} /></Partie>
            {s.appels.length > 0 && <Partie id="suites" titre="Ce qui se passe ensuite"><Suites s={s} /></Partie>}
          </>}
          <Partie id="utilise" titre="Utilisé par" compte={usages.length} estVide={!usages.length} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={usages} module={f.module} sujet={{ sorte: 'Automatisme', titre: f.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages">
            {s && <Ligne label="À régler par l'exploitant"><p>L'adresse du service et son mot de passe se règlent à l'installation. Ils ne figurent jamais dans le modèle.</p></Ligne>}
            {s && <Ligne label="Contrat du service"><p>{s.contrat.fichier}{s.contrat.version && `, version ${s.contrat.version}`}. L'assistant peut en importer une nouvelle version ; vous la relisez avant de la garder.</p></Ligne>}
            <Replie titre="Description technique" niveau={4} resume={`${fct} · ${f.nom}`}><pre className="technique">{f.document}</pre></Replie>
          </Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}
function AjouterReaction({ faire }: { faire: () => void }) { return useLecture() ? null : <LigneAjouter faire={faire}>Ajouter une réaction…</LigneAjouter>; }

export function PanneauAutomatisme({ element }: { element: Element }) {
  const requete = useFiche(element);
  return (
    <SelonFiche requete={requete}>{(f) => (
      <Panneau sorte={f.typeLabel} titre={f.label!} element={element} actions={[(f.traitement || f.service) && ActionsDe({ f, element })]}>
        <p>{f.phrase}</p>
        {f.traitement && <><Quand f={f} /><Ligne label="Prochains passages"><Essai element={element} bref /></Ligne><Ligne label="Ce qui se passe">{f.traitement.reactions.length ? <Reactions reactions={f.traitement.reactions} /> : <p>Rien encore.</p>}</Ligne></>}
        {f.service && <SansReponse f={f} />}
      </Panneau>
    )}</SelonFiche>
  );
}

// ---- Numéro automatique ------------------------------------------------------------------------------------------------

/** Ce que donnera un modèle de numéro, ou ce qui l'empêche. */
export function ApercuNumero({ format }: { format: string }) {
  const { data: x } = useFormat(format);
  if (!x) return <Silhouette lignes={3} />;
  if (x.probleme) return <Alerte ton="attention" titre="Modèle à corriger"><p>{x.probleme}</p></Alerte>;
  return <div role="status"><ol className="numeros">{x.exemples.map((e: any) => <li key={e.date}><span>{e.date}</span><strong>{e.numero}</strong></li>)}</ol><p className="aide">{PERIODES[x.periode]}</p></div>;
}
/** Champ d'un modèle de numéro, avec ce qu'on peut y insérer. */
export function ChampFormat({ valeur, changer, erreur }: { valeur: string; changer: (v: string) => void; erreur?: string }) {
  const lecture = Boolean(useLecture());
  return (
    <div className="format-numero">
      <ChampTexte label="Modèle de numéro" requis lecture={lecture} valeur={valeur} erreur={erreur} aide="Le texte libre est gardé tel quel. Les accolades sont remplacées." changer={changer} />
      {!lecture && <div className="gestes" role="group" aria-label="Insérer dans le modèle de numéro">{MORCEAUX.map(([libelle, texte]) => <Bouton key={texte} petit icone="plus" isDisabled={valeur.includes(texte)} onPress={() => changer(`${valeur}${texte}`)}>{libelle}</Bouton>)}</div>}
    </div>
  );
}
function Format({ n, element }: { n: TypeFiche; element: Element }) {
  const [format, setFormat] = useState<string>(n.format);
  useEffect(() => setFormat(n.format), [n.format]);
  const { occupe, saisir } = useSaisie(element);
  const { data: x } = useFormat(format);
  const change = format !== n.format;
  return (
    <div className="cote-a-cote">
      <div>
        <ChampFormat valeur={format} changer={setFormat} />
        {change && <div className="gestes"><Bouton variante="principal" isPending={occupe} isDisabled={Boolean(x?.probleme)} onPress={() => void saisir({ op: 'definirReferenceSequentielle', module: n.module, entite: n.entite, attribut: n.nom, format })}>Enregistrer le modèle</Bouton><Bouton variante="nu" onPress={() => setFormat(n.format)}>Annuler</Bouton></div>}
      </div>
      <div><h4>Aperçu</h4><ApercuNumero format={format} /></div>
    </div>
  );
}
const Attribue = ({ n }: { n: TypeFiche }) => <Propriete label="Attribué" type="choix" valeur={momentDe(n)} options={optionsMoment(n)} op={(moment) => (f) => changerMoment(f ?? n, moment)} aide="Dès la création, un brouillon abandonné garde son numéro. À la fin d'une transition, il n'en a pas encore." />;
const retirer = (n: TypeFiche, element: Element): Action => ({ libelle: 'Retirer la numérotation…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: 'Retirer la numérotation ?', verbe: 'Retirer', sansUtilise: true, element, op: retirerNumero, vers: vers(n.module), note: <p>Le champ « {n.label} » reste, avec les numéros déjà donnés. Les prochains enregistrements n'en recevront plus.</p> }) });
const elementObjet = (n: TypeFiche): Element => ({ sorte: 'entite', module: n.module, nom: n.entite });
const nomDuNumero = (n: TypeFiche) => (label: unknown) => ({ op: 'modifierAttribut', module: n.module, entite: n.entite, attribut: n.nom, changements: { label } });

function FicheNumero({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/automatismes">{(n) => {
      const usages = n.utilisePar ?? [];
      return (
        <Fiche element={element} nom={n.label!} sorte={`Numéro automatique · ${module(n.module)}`} liste={{ href: vers(n.module), libelle: 'Automatismes' }} actions={[...assistant({ sorte: 'module', module: n.module, nom: n.module }, `Numéro ${n.label}`), retirer(n, element)]}
          titre={<Propriete seul type="titre" label="Nom" valeur={n.label} requis op={nomDuNumero(n)} />} phrase={<p>{n.phrase} Sur l'objet <LienElement element={elementObjet(n)}>{n.entiteLabel}</LienElement>.</p>}>
          <Partie id="format" titre="Modèle"><Format n={n} element={element} /></Partie>
          <Partie id="attribue" titre="Quand il est donné"><Attribue n={n} /><p className="aide">Aucun numéro n'est perdu ni donné deux fois. Les numéros déjà attribués ne changent pas si vous modifiez le modèle.</p></Partie>
          <Partie id="utilise" titre="Utilisé par" compte={usages.length} estVide={!usages.length} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={usages} module={n.module} sujet={{ sorte: 'Numéro automatique', titre: n.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{n.nom}</code></p></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

// ---- Réaction ------------------------------------------------------------------------------------------------------------

const cible = (x: TypeFiche) => ({ module: x.module, fonctionnalite: x.fonctionnalite, abonnement: x.nom });
const nePlus = (x: TypeFiche, element: Element): Action => ({ libelle: 'Retirer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Ne plus « ${x.label} » ?`, verbe: 'Retirer', element, op: { op: 'supprimerAbonnement', ...cible(x) }, vers: vers(x.module) }) });
const Declencheurs = ({ x }: { x: TypeFiche }) => <ul className="lignes">{x.declencheurs.map((d: any) => <li key={d.label}>{d.element ? <LienElement element={d.element}>{d.label}</LienElement> : d.label}</li>)}</ul>;
/** L'événement écouté : celui d'un autre module se lit dans le sien. */
const evenementDe = (x: TypeFiche): Element => { const [m, nom] = x.evenement.nom.includes(':') ? x.evenement.nom.split(':') : [x.module, x.evenement.nom]; return { sorte: 'evenement', module: m, nom }; };
function CeQuElleFait({ x }: { x: TypeFiche }) {
  const m = x.message;
  const citables = citablesDe(x);
  const a = destinataireLu(x.definition.reaction?.notify?.to, x.emporte?.charge ?? {});
  const message = (cle: 'subject' | 'body') => (v: unknown) => (f?: TypeFiche) => changerTexte(f ?? x, cle, v as string | null);
  if (m) {
    return (
      <div>
        {a ? <Propriete label="Prévenir" type="choix" valeur={a} options={avecActuel(optionsDestinataires(x.personnes, x.roles), a, 'role' in a ? a.role : a.personne)} op={(v) => (f) => changerDestinataire(f ?? x, v)} /> : <Ligne label="Prévenir"><p>Les personnes sont calculées par une règle.</p></Ligne>}
        <Propriete label="Objet du message" valeur={enLibelles(m.objet, citables)} requis op={message('subject')} />
        <Propriete label="Texte du message" type="zone" valeur={enLibelles(m.texte, citables)} invite="Ajouter un texte" op={message('body')} aide={citables.length ? `Pour y mettre une valeur de la fiche, écrivez par exemple {{${citables[0]!.label}}}. Champs possibles : ${citables.map((c) => c.label).join(', ')}.` : undefined} />
        {m.partage && <p className="aide">D'autres réactions envoient ce même message : le changer vaut pour elles aussi.</p>}
      </div>
    );
  }
  if (x.sorteReaction === 'transition') return <Propriete label="Transition faite par le système" type="choix" valeur={x.definition.reaction.transition} options={avecActuel(x.transitions.map((t: any) => ({ valeur: t.id, libelle: t.label })), x.definition.reaction.transition, x.definition.reaction.transition)} op={(transition) => ({ op: 'modifierAbonnement', ...cible(x), changements: { reaction: { transition } } })} />;
  if (x.service) return <p>Elle appelle <LienElement element={x.service}>{x.service.label}</LienElement>.</p>;
  return <p>{{ ecriture: 'Elle écrit dans l\'application par une de ses fonctions.', creation: 'Elle crée un enregistrement.', action: 'Elle lance une action en phrases.', developper: 'Elle est à développer : un développeur l\'écrit.' }[x.sorteReaction as string] ?? 'L\'assistant peut la changer.'}</p>;
}
const nommer = (x: TypeFiche) => (label: unknown) => ({ op: 'modifierAbonnement', ...cible(x), changements: { label } });
const Quoi = ({ x }: { x: TypeFiche }) => <><p>Quand <LienElement element={evenementDe(x)}>« {x.evenement.label} »</LienElement> survient.</p>{x.conditionnee && <p className="aide">Sous une condition écrite dans le modèle : l'assistant peut la changer.</p>}</>;

function FicheReaction({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/automatismes">{(x) => {
      const usages = x.utilisePar ?? [];
      return (
        <Fiche element={element} nom={x.label!} sorte={`Réaction · ${module(x.module)}`} liste={{ href: vers(x.module), libelle: 'Automatismes' }} actions={[...assistant({ sorte: 'module', module: x.module, nom: x.module }, `Réaction ${x.label}`), nePlus(x, element)]}
          titre={<Propriete seul type="titre" label="En quelques mots, à l'infinitif" valeur={x.label} requis op={nommer(x)} />} phrase={<p>{x.phrase}</p>}>
          <Partie id="quand" titre="Quand"><Quoi x={x} />{x.declencheurs.length ? <Declencheurs x={x} /> : <p className="aide">Rien ne déclenche encore cet événement dans ce module.</p>}</Partie>
          <Partie id="alors" titre="Alors"><CeQuElleFait x={x} /></Partie>
          <Partie id="utilise" titre="Utilisé par" compte={usages.length} estVide={!usages.length} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={usages} module={x.module} sujet={{ sorte: 'Réaction', titre: x.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{x.nom}</code></p></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}
export function PanneauReaction({ element }: { element: Element }) {
  const requete = useFiche(element);
  return <SelonFiche requete={requete}>{(x) => <Panneau sorte="Réaction" titre={x.label!} element={element} actions={[nePlus(x, element)]}><Quoi x={x} /><CeQuElleFait x={x} /><Propriete label="Nom" valeur={x.label} requis op={nommer(x)} /></Panneau>}</SelonFiche>;
}

// ---- Événement et module, lus dans la chaîne ---------------------------------------------------------------------------

export const PhraseQuand = ({ d }: { d: Declencheur }) => <>{d.avant} <LienElement element={d.element}>« {d.label} »</LienElement> {d.apres}</>;
const LigneReaction = ({ r }: { r: NoeudChaine }) => <><LienElement element={elementDeLaChaine(r)}>{r.label}</LienElement> <small>{ceQueFait(r)}{r.voisin && ` · ${r.moduleLabel}`}</small></>;
function useEvenement(element: Element) {
  const requete = useChaine(element.module);
  const n = requete.data?.noeuds.find((x) => x.sorte === 'evenement' && x.module === element.module && x.nom === element.nom);
  return { requete, n };
}
const Absent = () => <p className="page">Cet événement n'existe pas, ou n'existe plus. <a href="#/modele/automatismes">Revenir aux automatismes</a></p>;
function CorpsEvenement({ n, c, partie }: { n: NoeudChaine; c: Chaine; partie: (id: string, titre: string, contenu: ReactNode, vide: string, estVide: boolean) => ReactNode }) {
  const quand = declencheursDe(c, n.id);
  const alors = reactionsDe(c, n.id);
  const reagir = () => reagirA(n.module, n.nom);
  return (
    <>
      {partie('quand', 'Quand', <ul className="lignes">{quand.map((d) => <li key={d.id}><PhraseQuand d={d} /></li>)}</ul>, 'Rien ne le déclenche encore : une transition ou un traitement peut le signaler.', !quand.length)}
      {partie('alors', 'Alors', <><ul className="lignes">{alors.map((r) => <li key={r.id}><LigneReaction r={r} /></li>)}</ul><AjouterReaction faire={reagir} /></>, n.externe ? 'Rien dans l\'application. D\'autres systèmes peuvent l\'écouter.' : 'Rien ne se passe encore.', false)}
    </>
  );
}
function FicheEvenement({ element }: { element: Element }) {
  const { requete, n } = useEvenement(element);
  const module = useLibelleModule();
  return (
    <SelonFiche requete={requete} retour="#/modele/automatismes">{(c) => (!n ? <Absent /> : (
      <Fiche element={element} nom={n.label} sorte={`Événement · ${module(n.module)}`} titre={n.label} liste={{ href: vers(n.module), libelle: 'Automatismes' }}
        phrase={<p>Un fait que l'application signale{n.entiteLabel && <>, sur l'objet <LienElement element={{ sorte: 'entite', module: n.module, nom: n.entite }}>{n.entiteLabel}</LienElement></>}{n.externe && <> <Marque>Visible d'autres systèmes</Marque></>}.</p>}>
        <CorpsEvenement n={n} c={c} partie={(id, titre, contenu, vide, estVide) => <Partie key={id} id={id} titre={titre} estVide={estVide} vide={vide}>{!estVide && contenu}</Partie>} />
        <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{n.nom}</code></p></Partie>
      </Fiche>
    ))}</SelonFiche>
  );
}
export function PanneauEvenement({ element }: { element: Element }) {
  const { requete, n } = useEvenement(element);
  return <SelonFiche requete={requete}>{(c) => (!n ? <Absent /> : <Panneau sorte="Événement" titre={n.label} element={element}><CorpsEvenement n={n} c={c} partie={(id, titre, contenu, vide, estVide) => <Ligne key={id} label={titre}>{estVide ? <p className="aide">{vide}</p> : contenu}</Ligne>} /></Panneau>)}</SelonFiche>;
}

/** Un module se lit en phrases : « Quand… alors… », puis ses services et ses numéros. */
export function AutomatismesDuModule({ element }: { element: Element }) {
  const module = element.module!;
  const requete = useFiche(element);
  const { data: c } = useChaine(module);
  const { data: index } = useIndex();
  const m = index?.modules.find((x) => x.nom === module);
  const services = (m?.fonctionnalites ?? []).flatMap((f) => (f.automatismes ?? []).filter((a) => a.type !== 'job').map((a) => ({ ...a, fonctionnalite: f.nom })));
  const numeros: any[] = m?.numeros ?? [];
  const evenements = (c?.noeuds ?? []).filter((n) => n.sorte === 'evenement');
  const fermee = useLecture();
  const vide = c && !evenements.length && !services.length && !numeros.length;
  return (
    <SelonFiche requete={requete} retour="#/modele/automatismes">{(f) => (
      <Fiche element={element} nom={f.label!} sorte="Automatismes du module" titre={f.label} liste={{ href: '#/modele/automatismes', libelle: 'Automatismes' }} principale={evenements.length > 0 && <LienBouton href={`${vers(module)}?vue=schema`} icone="schema">Voir la chaîne</LienBouton>}
        phrase={vide ? <p>Rien n'est automatique dans ce module. {!fermee && <a href={adresseNouveau(module)}>Ajouter un automatisme</a>}</p> : undefined}>
        {!c ? <Silhouette /> : <>
          <Partie id="chaine" titre="Quand… alors…" compte={evenements.length} estVide={!evenements.length} vide="Aucun événement n'est signalé.">
            {evenements.length > 0 && <ul className="chaine">{evenements.map((n) => <li key={n.id}><Evenement n={n} c={c} /></li>)}</ul>}
          </Partie>
          <Partie id="services" titre="Services externes" compte={services.length} estVide={!services.length} vide="Aucun.">{services.length > 0 && <ul className="lignes">{services.map((a) => <li key={a.nom}><LienElement element={{ sorte: 'automatisme', module, fonctionnalite: a.fonctionnalite, nom: a.nom }}>{a.label}</LienElement></li>)}</ul>}</Partie>
          <Partie id="numeros" titre="Numéros automatiques" compte={numeros.length} estVide={!numeros.length} vide="Aucun.">{numeros.length > 0 && <ul className="lignes">{numeros.map((x) => <li key={`${x.entite}.${x.nom}`}><a href={adresseDe({ sorte: 'numero', module, entite: x.entite, nom: x.nom })!}>{x.label}</a> <small>par exemple {x.exemple}</small></li>)}</ul>}</Partie>
        </>}
      </Fiche>
    )}</SelonFiche>
  );
}
function Evenement({ n, c }: { n: NoeudChaine; c: Chaine }) {
  const quand = declencheursDe(c, n.id);
  const alors = reactionsDe(c, n.id);
  const fermee = useLecture();
  return (
    <>
      <p>Quand {quand.length ? quand.map((d, i) => <span key={d.id}>{i > 0 && ', ou quand '}<PhraseQuand d={d} /></span>) : `« ${n.label} » survient`}{n.voisin ? ` (${n.moduleLabel})` : ''}</p>
      <p className="chaine-evenement"><LienElement element={elementDeLaChaine(n)}>{n.label}</LienElement></p>
      <ul className="lignes">{alors.map((r) => <li key={r.id}><LigneReaction r={r} /></li>)}{!alors.length && <li className="aide">{n.externe ? 'Rien dans l\'application ; d\'autres systèmes peuvent l\'écouter.' : 'Rien ne se passe alors.'}</li>}</ul>
      {!n.voisin && !fermee && <LigneAjouter faire={() => reagirA(n.module, n.nom)}>Ajouter une réaction à « {n.label} »…</LigneAjouter>}
    </>
  );
}

export function FicheSelon({ element }: { element: Element }) {
  if (element.sorte === 'numero') return <FicheNumero element={element} />;
  if (element.sorte === 'reaction') return <FicheReaction element={element} />;
  if (element.sorte === 'evenement') return <FicheEvenement element={element} />;
  return <FicheAutomatisme element={element} />;
}
