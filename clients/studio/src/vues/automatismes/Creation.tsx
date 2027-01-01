// Ajouter un automatisme : une question, trois réponses, puis le minimum. Le reste se règle sur la fiche.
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
import { NonActivee } from '../../metier/Capacite';
import { useActionAssistant } from '../../metier/Liens';
import { adresseNouveau, useChoix } from './commun';
import { ChampsReaction } from './Fenetres';
import { ApercuNumero, ChampFormat } from './Fiche';

const SORTES = [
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
  // Un objet sans condition nommée n'est pas proposé : un traitement dit toujours quels enregistrements il retient.
  const objets = c.objets.filter((o: any) => o.conditions.length);
  const transitionsDe = (objet: string | null) => objets.find((o: any) => o.nom === objet)?.transitions ?? [];
  if (!c.roles.length && !objets.some((o: any) => o.transitions.length)) return <p>Ce module n'a pas encore de rôle à prévenir. <a href={`#/modele/droits/${c.module}`}>Créez-en un sur la page Droits.</a></p>;
  const sorte = (v: SaisieTraitement) => sorteChoisie(v, sortesDeReaction(c.roles, transitionsDe(v.objet)));
  return (
    <Formulaire<SaisieTraitement> sujet="Nouveau traitement planifié" element={element} bouton="Créer le traitement" fermer={fermer(c.module)}
      depart={{ ...REACTION_VIDE, nom: '', fonctionnalite: c.fonctionnalites[0].nom, objet: null, condition: null }}
      controler={(v) => ({ nom: requis(v.nom), condition: v.objet ? requis(v.condition) : null, ...(sorte(v) ? controlerReaction(v, sorte(v)) : { objet: 'Ce module n\'a pas de rôle à prévenir : choisissez un objet.' }) })}
      op={(v) => ({ operations: creerTraitement(c, v, sorte(v)).operations })} ouvrir={(v) => creerTraitement(c, v, sorte(v)).element}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Nom" requis valeur={v.nom} erreur={erreurs.nom} invite="Rappeler les demandes en retard" changer={(nom) => poser({ nom })} />
        {c.fonctionnalites.length > 1 && <ChampChoix label="Fonctionnalité" valeur={v.fonctionnalite} options={c.fonctionnalites.map((f: any) => ({ valeur: f.nom, libelle: f.label }))} changer={(fonctionnalite) => poser({ fonctionnalite })} />}
        <ChampChoix label="Pour chaque" valeur={v.objet} vide="Aucun objet : une seule fois par passage" erreur={erreurs.objet} options={objets.map((o: any) => ({ valeur: o.nom, libelle: o.label }))} changer={(objet) => poser({ objet, transition: null, condition: objets.find((o: any) => o.nom === objet)?.conditions[0].nom ?? null })}
          aide={objets.length < c.objets.length ? 'Un objet sans condition n\'est pas proposé : créez d\'abord une règle de sorte « Restreint les données visibles ».' : undefined} />
        {v.objet && <ChampChoix label="Qui remplit" requis valeur={v.condition} erreur={erreurs.condition} options={objets.find((o: any) => o.nom === v.objet).conditions.map((x: any) => ({ valeur: x.nom, libelle: x.label }))} changer={(condition) => poser({ condition })} />}
        <ChampsReaction v={v} poser={poser} erreurs={erreurs} roles={c.roles} transitions={transitionsDe(v.objet)} />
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

export function CreerAutomatisme({ module }: { module: string }) {
  const requete = useChoix(module);
  const [sorte, setSorte] = useState<Sorte>('traitement');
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
        {sorte === 'traitement' ? <Traitement key={c.module} c={c} element={element} /> : sorte === 'numero' ? <Numero key={c.module} c={c} element={element} /> : <Service c={c} element={element} />}
      </>)}</SelonFiche>
    </div>
  );
}
