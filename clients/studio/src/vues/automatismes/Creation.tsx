// Ajouter un automatisme : une question, quatre réponses, puis le minimum. Le reste se règle sur la fiche.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import type { Element } from '../../api/types';
import { useWeb } from '../../api/etat';
import { Bouton, Ligne, LienBouton, Vide } from '../../atelier/base';
import { Icone } from '../../atelier/Icone';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Formulaire } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { activation, controlerReaction, creerNumero, creerTraitement, REACTION_VIDE, sorteChoisie, textePourUnNumero, sortesDeReaction, type SaisieTraitement } from '../../metier/automatismes';
import { elementDuCycle, objetLocal } from '../../metier/cycles';
import { LienCondition } from '../../metier/condition/LienCondition';
import { Prevenir } from '../cycles/Prevenir';
import { useFiche } from '../../api/requetes';
import { NonActivee } from '../../metier/Capacite';
import { useActionAssistant } from '../../metier/Liens';
import { adresseNouveau, useChoix } from './commun';
import { ChampsReaction } from './Fenetres';
import { ApercuNumero, ChampFormat } from './Fiche';

const SORTES = [
  ['prevenir', 'Un message après une action', 'Quand quelqu\'un valide, refuse ou soumet, l\'application prévient la personne concernée.', 'dire au demandeur que sa demande est refusée'],
  ['traitement', 'Un traitement planifié', 'À date ou à intervalle fixe, l\'application agit sur des enregistrements.', 'classer chaque nuit les brouillons périmés'],
  ['service', 'Un appel à un service externe', 'L\'application prévient un autre système et range sa réponse. Il faut le contrat de ce service.', 'passer la commande au fournisseur'],
  ['numero', 'Un numéro automatique', 'Chaque enregistrement reçoit un numéro qui se suit.', 'DF-2027-0001'],
] as const;
type Sorte = (typeof SORTES)[number][0];
const requis = (v: string | null) => (String(v ?? '').trim() ? null : 'Ce champ est obligatoire.');
const fermer = (module: string) => () => aller(`#/modele/automatismes/${module}`);

function Traitement({ c, element }: { c: any; element: Element }) {
  const absente = activation(c, 'planification');
  if (absente) return <NonActivee module={c.module} op={absente} titre="Les traitements planifiés ne sont pas activés" texte="Les activer ajoute le module « Planification » au projet. Rien ne change tant qu'aucun traitement n'est créé." />;
  if (!c.fonctionnalites.length) return <p>Ce module n'a pas encore de fonctionnalité. <a href={`#/modele/regles/${c.module}`}>Créez-en une d'abord.</a></p>;
  const objets: any[] = c.objets;
  // Règle créée à l'instant depuis ce formulaire : elle est choisie avant même que la liste soit relue.
  const [neuve, setNeuve] = useState<{ objet: string; valeur: string; libelle: string } | null>(null);
  const conditionsDe = (objet: string | null): { valeur: string; libelle: string }[] => { const l = (objets.find((o) => o.nom === objet)?.conditions ?? []).map((x: any) => ({ valeur: x.nom, libelle: x.label })); return neuve && neuve.objet === objet && !l.some((x: any) => x.valeur === neuve.valeur) ? [...l, neuve] : l; };
  const source = (objet: string | null) => ({ champs: objets.find((o) => o.nom === objet)?.champs ?? [] });
  const personnesDe = (objet: string | null) => objets.find((o) => o.nom === objet)?.personnes ?? [];
  const transitionsDe = (objet: string | null) => objets.find((o: any) => o.nom === objet)?.transitions ?? [];
  if (!c.roles.length && !objets.some((o: any) => o.transitions.length || o.personnes.length)) return <p>Ce module n'a pas encore de rôle à prévenir. <a href={`#/modele/droits/${c.module}`}>Créez-en un sur la page Droits.</a></p>;
  const sorte = (v: SaisieTraitement) => sorteChoisie(v, sortesDeReaction([...personnesDe(v.objet), ...c.roles], transitionsDe(v.objet)));
  return (
    <Formulaire<SaisieTraitement> sujet="Nouveau traitement planifié" element={element} bouton="Créer le traitement" fermer={fermer(c.module)}
      depart={{ ...REACTION_VIDE, nom: '', fonctionnalite: c.fonctionnalites[0].nom, objet: null, condition: null }}
      controler={(v) => ({ nom: requis(v.nom), condition: v.objet && !v.condition ? 'Choisissez ou créez la condition : sans elle, le traitement agirait sur tout.' : null, ...(sorte(v) ? controlerReaction(v, sorte(v), source(v.objet)) : { objet: 'Ce module n\'a pas de rôle à prévenir : choisissez un objet.' }) })}
      op={(v) => ({ operations: creerTraitement(c, v, sorte(v)).operations })} ouvrir={(v) => creerTraitement(c, v, sorte(v)).element}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Nom" requis valeur={v.nom} erreur={erreurs.nom} invite="Rappeler les demandes en retard" changer={(nom) => poser({ nom })} />
        {c.fonctionnalites.length > 1 && <ChampChoix label="Fonctionnalité" valeur={v.fonctionnalite} options={c.fonctionnalites.map((f: any) => ({ valeur: f.nom, libelle: f.label }))} changer={(fonctionnalite) => poser({ fonctionnalite })} />}
        <ChampChoix label="Pour chaque" valeur={v.objet} vide="Aucun objet : une seule fois par passage" erreur={erreurs.objet} options={objets.map((o: any) => ({ valeur: o.nom, libelle: o.label }))} changer={(objet) => poser({ objet, transition: null, a: null, condition: conditionsDe(objet).length === 1 ? conditionsDe(objet)[0]!.valeur : null })} />
        {v.objet && <>
          <ChampChoix label="Seulement si" requis valeur={v.condition} erreur={erreurs.condition} options={conditionsDe(v.objet)} changer={(condition) => poser({ condition })} aide="« Exactement 15 jours après » n'agit qu'une fois par fiche ; « au moins 15 jours après » recommence à chaque passage." />
          <LienCondition module={c.module} fonctionnalite={v.fonctionnalite} usage="filter" entite={v.objet} element={element} actuelle={v.condition} si="Agir sur les fiches dont" oui="Le traitement agit" sujet="ce que le traitement retient" choisie={(r) => { setNeuve({ objet: v.objet!, valeur: r.nom, libelle: r.label }); poser({ condition: r.nom }); }} />
        </>}
        <ChampsReaction v={v} poser={poser} erreurs={erreurs} roles={c.roles} personnes={personnesDe(v.objet)} transitions={transitionsDe(v.objet)} source={source(v.objet)} />
        <p className="aide">Il passera chaque jour à 8 h ; l'horaire se règle ensuite sur sa fiche.</p>
      </>}
    </Formulaire>
  );
}

type SaisieNumero = { nom: string; objet: string | null; format: string; /** Texte déjà là à remplir ; null, un nouvel attribut ; undefined, à deviner. */ attribut?: string | null };
function Numero({ c, element }: { c: any; element: Element }) {
  if (!c.capacites.sequences) return <NonActivee module={c.module} op={{ op: 'activerCapacite', capacite: 'sequences' }} titre="Les numéros automatiques ne sont pas activés" texte="Les activer ne change rien tant qu'aucun numéro n'est créé." />;
  if (!c.objets.length) return <p>Ce module n'a pas encore d'objet à numéroter. <a href={`#/modele/objets/${c.module}`}>Créez-en un d'abord.</a></p>;
  const objetDe = (v: SaisieNumero) => c.objets.find((o: any) => o.nom === v.objet);
  const complet = (v: SaisieNumero): SaisieNumero => ({ ...v, attribut: v.attribut === undefined ? textePourUnNumero(objetDe(v)) : v.attribut });
  return (
    <Formulaire<SaisieNumero> sujet="Nouveau numéro automatique" element={element} bouton="Créer le numéro" fermer={fermer(c.module)} depart={{ nom: '', objet: c.objets.length === 1 ? c.objets[0].nom : null, format: 'N-{year}-{n:4}' }}
      controler={(v) => ({ nom: complet(v).attribut ? null : requis(v.nom), objet: requis(v.objet), format: requis(v.format) })}
      op={(v) => ({ operations: creerNumero(c, complet(v)).operations })} ouvrir={(v) => creerNumero(c, complet(v)).element}>
      {({ v, poser, erreurs }) => <>
        <ChampChoix label="Objet à numéroter" requis valeur={v.objet} erreur={erreurs.objet} options={c.objets.map((o: any) => ({ valeur: o.nom, libelle: o.label }))} changer={(objet) => poser({ objet, attribut: undefined })} />
        {objetDe(v)?.textes?.length > 0 && <ChampChoix label="Où l'écrire" valeur={complet(v).attribut ?? null} vide="Dans un nouvel attribut" options={objetDe(v).textes.map((t: any) => ({ valeur: t.nom, libelle: t.label, detail: 'déjà sur la fiche' }))} changer={(attribut) => poser({ attribut })} aide={complet(v).attribut ? 'L\'application le remplira : plus personne ne le saisira.' : undefined} />}
        {!complet(v).attribut && <ChampTexte label="Nom" requis valeur={v.nom} erreur={erreurs.nom} invite="Numéro de demande" changer={(nom) => poser({ nom })} />}
        <ChampNumero v={v} poser={poser} erreur={erreurs.format} />
        <p className="aide">Il sera donné dès la création ; vous pourrez choisir une transition sur sa fiche.</p>
      </>}
    </Formulaire>
  );
}
function ChampNumero({ v, poser, erreur }: { v: SaisieNumero; poser: (p: Partial<SaisieNumero>) => void; erreur?: string }) {
  return <><ChampFormat valeur={v.format} erreur={erreur} changer={(format) => poser({ format })} /><Ligne label="Aperçu"><ApercuNumero format={v.format} /></Ligne></>;
}

function Service({ c, element }: { c: any; element: Element }) {
  const w = useWeb();
  const assistant = useActionAssistant()({ ...element, nom: c.module }, `Module ${c.modules.find((m: any) => m.nom === c.module)?.label ?? c.module}`);
  const absente = activation(c, 'integrations');
  if (absente) return <NonActivee module={c.module} op={absente} titre="Les services externes ne sont pas activés" texte="Les activer ajoute le module « Intégrations » au projet. Rien ne change tant qu'aucun service n'est décrit." />;
  return (
    <div className="sous-partie">
      <p>Un service se décrit par son contrat, un fichier OpenAPI remis par celui qui le fournit. {w && !w.assistant ? 'Son import passe par l\'assistant, qui n\'est pas installé sur ce studio.' : 'L\'assistant l\'importe et prépare les appels ; vous relisez le tout avant de le garder.'}</p>
      <p className="aide">L'adresse et le mot de passe du service ne se donnent jamais ici : l'exploitant les règle à l'installation.</p>
      {assistant && <div className="gestes"><Bouton variante="principal" icone="assistant" onPress={assistant.faire}>Demander à l'assistant</Bouton></div>}
    </div>
  );
}

function MessageApresUneAction({ c }: { c: any }) {
  const actions = c.cycles.flatMap((x: any) => x.transitions.map((t: any) => ({ valeur: `${x.fonctionnalite}/${t.id}`, libelle: t.label, ...(c.cycles.length > 1 ? { detail: x.label } : {}) })));
  const [action, setAction] = useState<string | null>(null);
  const [fonctionnalite, transition] = (action ?? '').split('/') as [string, string];
  const cycle: Element | null = action ? { sorte: 'cycle', module: c.module, fonctionnalite, nom: 'workflow' } : null;
  const requete = useFiche(cycle);
  if (!actions.length) return <p>Ce module n'a pas encore de cycle de vie, donc pas d'action à suivre. <a href={`#/modele/cycles/${c.module}`}>Créez-en un d'abord.</a></p>;
  return <>
    <ChampChoix label="Après quelle action" requis valeur={action} options={actions} changer={setAction} />
    {cycle && <SelonFiche frais requete={requete}>{(f) => (objetLocal(f) ? <Prevenir key={action} f={f} element={cycle} transition={transition} fermer={fermer(c.module)} ouvrir={elementDuCycle(f, 'transition', transition)} /> : <p>L'objet de ce cycle vient d'un autre module : l'assistant peut écrire ce message.</p>)}</SelonFiche>}
  </>;
}

export function CreerAutomatisme({ module }: { module: string }) {
  const requete = useChoix(module);
  const [sorte, setSorte] = useState<Sorte>('prevenir');
  const element: Element = { sorte: 'module', module };
  return (
    <div className="page">
      <a className="fiche-retour" href={adresseDe({ sorte: 'module', module, nom: module, vue: 'automatismes' })!}><Icone nom="retour" taille={14} />Automatismes</a>
      <h2 className="page-question" tabIndex={-1}>Que voulez-vous automatiser ?</h2>
      <SelonFiche requete={requete}>{(c) => (!c.module ? <Vide titre="Aucun module" action={<LienBouton href="#/modele/application">Créer un module</LienBouton>} /> : <>
        {c.modules.length > 1 && <ChampChoix label="Module" valeur={c.module} options={c.modules.map((m: any) => ({ valeur: m.nom, libelle: m.label }))} changer={(m) => aller(adresseNouveau(m))} />}
        <fieldset className="creation-formes"><legend className="sr">Sorte d'automatisme</legend>
          {SORTES.map(([s, titre, texte, exemple]) => <label key={s}><input type="radio" name="sorte" checked={s === sorte} onChange={() => setSorte(s)} /><strong>{titre}</strong><small>{texte}</small><small>Exemple : {exemple}</small></label>)}
        </fieldset>
        {sorte === 'prevenir' ? <MessageApresUneAction key={c.module} c={c} /> : sorte === 'traitement' ? <Traitement key={c.module} c={c} element={element} /> : sorte === 'numero' ? <Numero key={c.module} c={c} element={element} /> : <Service c={c} element={element} />}
      </>)}</SelonFiche>
    </div>
  );
}
