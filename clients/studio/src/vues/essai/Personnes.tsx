// Les personnes du jeu d'essai : qui se connecte, sous quel nom, avec quels rôles de l'application.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { LigneAjouter, MenuActions, Tableau } from '../../atelier/base';
import { ChampChoix, ChampEtiquettes, ChampTexte, type Option } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, Propriete, useLecture } from '../../atelier/saisie';
import { Fiche, Partie } from '../../gabarits';
import { nomEnTirets } from '../../metier/noms';

export const ESSAI: Element = { sorte: 'jeuEssai' };
const HORLOGE = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}$';

export function Personnes({ f }: { f: TypeFiche }) {
  const [ajout, setAjout] = useState(false);
  const fermee = useLecture();
  const roles: Option[] = f.rolesApplicatifs.map((r: any) => ({ valeur: r.nom, libelle: r.label }));
  // Un identifiant que l'annuaire d'essai ne connaît pas reste choisi, et dit.
  const annuaire = (login?: string): Option[] => [...(login && f.personnes && !f.personnes.some((x: any) => x.login === login) ? [{ valeur: login, libelle: `Identifiant inconnu (${login})` }] : []), ...(f.personnes ?? []).map((p: any) => ({ valeur: p.login, libelle: `${p.label} (${p.login})` }))];
  const op = (persona: string, faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierPersona', persona, changements: faire(v) });
  const ajouter = () => setAjout(true);
  return (
    <Fiche element={ESSAI} nom="Jeu d'essai" sorte="Jeu d'essai" titre="Personnes et date" phrase={<p>Des personnes fictives essaient l'application, dans l'aperçu et dans les scénarios.</p>}>
      <Partie id="date" titre="Date">
        <Propriete label="Date et heure du jeu d'essai" type="dateHeure" valeur={f.horloge} requis motif={HORLOGE} messageMotif="Donnez la date et l'heure, sans les secondes." aide="L'aperçu et les scénarios démarrent à cet instant." op={(horloge) => ({ op: 'definirHorloge', horloge })} />
      </Partie>
      <Partie id="personnes" titre="Personnes" compte={f.personas.length} estVide={!f.personas.length} vide="Aucune : l'aperçu et les scénarios en ont besoin." ajouter={{ libelle: 'Ajouter une personne', faire: ajouter }}>
        {f.personas.length > 0 && (
          <div className="personnes-essai"><Tableau legende="Personnes du jeu d'essai" lignes={f.personas as any[]} cle={(p) => p.nom} pied={!fermee && <LigneAjouter faire={ajouter}>Ajouter une personne…</LigneAjouter>}
            colonnes={[
              { cle: 'nom', titre: 'Qui est-ce', cellule: (p) => <Propriete seul type="titre" label="Qui est-ce" valeur={p.label} requis op={op(p.nom, (label) => ({ label }))} /> },
              { cle: 'login', titre: 'Se connecte comme', cellule: (p) => (f.personnes ? <Propriete seul type="choix" label={`Personne qui se connecte : ${p.label}`} valeur={p.login} options={annuaire(p.login)} op={op(p.nom, (login) => ({ login }))} /> : <Propriete seul label={`Identifiant de connexion : ${p.label}`} valeur={p.login} requis op={op(p.nom, (login) => ({ login }))} />) },
              { cle: 'roles', titre: 'Rôles', large: true, cellule: (p) => <Propriete seul type="etiquettes" label={`Rôles de ${p.label}`} valeur={p.roles} options={roles} vide="Aucun rôle" ajouter="Ajouter un rôle…" op={op(p.nom, (r) => ({ roles: r }))} /> },
              { cle: 'gestes', titre: 'Actions', cachee: true, cellule: (p) => !fermee && <MenuActions compact sujet={p.label} actions={[{ libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer la personne « ${p.label} » ?`, element: ESSAI, sansUtilise: true, op: { op: 'supprimerPersona', persona: p.nom } }) }]} /> },
            ]} /></div>
        )}
        {!roles.length && <p className="aide">Aucun rôle de l'application : <a href="#/modele/droits">créez-en un dans « Droits »</a> pour donner des droits à une personne.</p>}
        <p className="aide">{f.personnes === null ? <>L'application ne dit pas encore <a href="#/modele/application?onglet=connexion">qui se connecte</a> : l'identifiant s'écrit à la main en attendant.</>
          : <>{f.personnes.length ? 'Il manque quelqu\'un ? ' : 'Aucune personne enregistrée. '}<a href={adresseDe({ sorte: 'donnees', ...f.objetDesPersonnes })!}>Ajoutez son enregistrement</a>, puis choisissez-le ici.</>}</p>
      </Partie>
      {ajout && <Ajouter f={f} roles={roles} annuaire={annuaire()} fermer={() => setAjout(false)} />}
    </Fiche>
  );
}

type Saisie = { login: string | null; label: string; roles: string[] };
function Ajouter({ f, roles, annuaire, fermer }: { f: TypeFiche; roles: Option[]; annuaire: Option[]; fermer: () => void }) {
  const nom = (v: Saisie): string => v.label.trim() || (f.personnes?.find((x: any) => x.login === v.login)?.label ?? '');
  return (
    <Fenetre titre="Ajouter une personne" fermer={fermer}>
      <Formulaire<Saisie> sujet="Nouvelle personne" element={ESSAI} depart={{ login: null, label: '', roles: [] }} bouton="Ajouter la personne" fermer={fermer} enchainer="Ajouter et continuer"
        controler={(v) => ({ login: v.login?.trim() ? null : 'Ce champ est obligatoire.', label: nom(v) ? null : 'Donnez un nom.' })}
        op={(v) => ({ op: 'ajouterPersona', persona: nomEnTirets(nom(v).split(',')[0]!, f.personas.map((p: any) => p.nom)), label: nom(v), login: v.login!.trim(), roles: v.roles })}>
        {({ v, poser, erreurs }) => <>
          {f.personnes ? <ChampChoix label="Personne qui se connecte" requis valeur={v.login} erreur={erreurs.login} options={annuaire} changer={(login) => poser({ login })} /> : <ChampTexte label="Identifiant de connexion" requis valeur={v.login ?? ''} erreur={erreurs.login} changer={(login) => poser({ login })} />}
          <ChampTexte label="Qui est-ce" valeur={v.label} erreur={erreurs.label} invite="Awa Diop, agent du service des études" aide={f.personnes?.length ? 'Vide : le nom de la personne choisie.' : undefined} changer={(label) => poser({ label })} />
          {roles.length > 0 && <ChampEtiquettes label="Rôles" valeurs={v.roles} options={roles} vide="Aucun rôle" ajouter="Ajouter un rôle…" changer={(r) => poser({ roles: r })} />}
        </>}
      </Formulaire>
    </Fenetre>
  );
}
