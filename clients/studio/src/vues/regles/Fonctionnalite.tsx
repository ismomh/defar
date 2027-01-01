// Fiche d'une fonctionnalité : la page pivot d'un même travail. Son cycle de vie, ses écrans, ses règles, sa place au
// menu, qui y a droit et ce qui la vérifie, avec ce qui lui manque pour servir (docs/refonte-studio-defar.md, section 6).
import type { ReactNode } from 'react';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, BoutonIcone, Tableau } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { confirmer, Formulaire, Propriete, useLecture } from '../../atelier/saisie';
import { aller, ouvrirPanneau } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { avecActuel } from '../../metier/cycles';
import { ChoixIcone, ProprieteIcone } from '../../metier/ChoixIcone';
import { creerUneRegle } from '../../metier/LienCreerRegle';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { nomEnTirets } from '../../metier/noms';
import { elementRegle, USAGES, type Usage } from '../../metier/regles';
import { adresseNouveau } from '../../metier/scenarios';
import { fenetre as fenetreCycles } from '../cycles/commun';
import { adresseCreation } from '../ecrans/commun';
import { fenetre, fermerFenetre } from './commun';

export const elementFonctionnalite = (f: { module?: any; nom?: any; sorte?: string }): Element => ({ sorte: 'fonctionnalite', module: f.module, nom: f.nom });

/** Entrée au menu de l'application, et dans quel groupe on la voit. */
function Menu({ f }: { f: TypeFiche }) {
  const fermee = useLecture();
  const entrees: any[] = f.menu ?? [];
  const ecrans = (f.ecrans ?? []).map((e: any) => ({ valeur: e.nom, libelle: e.label }));
  const op = (entree: string, faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierEntreeMenu', module: f.module, fonctionnalite: f.nom, entree, changements: faire(v) });
  return (
    <Partie id="menu" titre="Au menu" compte={entrees.length} estVide={!entrees.length} vide={ecrans.length ? 'Pas encore : personne ne l\'ouvre depuis le menu.' : 'Une entrée de menu ouvre un écran : créez-en un d\'abord.'} ajouter={ecrans.length ? { libelle: 'Ajouter une entrée de menu', faire: () => fenetre.poser({ sorte: 'menu', fonctionnalite: elementFonctionnalite(f) }) } : undefined}>
      {entrees.length > 0 && <Tableau legende={`Entrées de menu de ${f.label}`} lignes={entrees} cle={(e) => e.id} colonnes={[
        { cle: 'libelle', titre: 'Libellé', cellule: (e) => <Propriete seul label={`Libellé de l'entrée « ${e.label} »`} valeur={e.label} requis op={op(e.id, (label) => ({ label }))} /> },
        { cle: 'ecran', titre: 'Ouvre', cellule: (e) => <Propriete seul type="choix" label={`Écran ouvert par « ${e.label} »`} valeur={e.screen} options={avecActuel(ecrans, e.screen, `${e.screen} (autre fonctionnalité)`)} op={op(e.id, (screen) => ({ screen }))} /> },
        { cle: 'icone', titre: 'Icône', cellule: (e) => <ProprieteIcone forme="prise" label={`Icône de « ${e.label} »`} sujet={e.label} valeur={e.icon ?? null} element={elementFonctionnalite(f)} op={op(e.id, (icon) => ({ icon }))} /> },
        { cle: 'groupe', titre: 'Groupe', large: true, cellule: (e) => (e.groupes?.length ? e.groupes.join(', ') : <>Aucun : personne ne la voit. <a href="#/modele/application">Régler le menu</a></>) },
        ...(fermee ? [] : [{ cle: 'gestes', titre: 'Gestes', cachee: true, cellule: (e: any) => <BoutonIcone petit nom={`Retirer « ${e.label} » du menu`} icone="corbeille" onPress={() => void confirmer({ titre: `Retirer « ${e.label} » du menu ?`, verbe: 'Retirer', sansUtilise: true, element: elementFonctionnalite(f), op: { op: 'supprimerEntreeMenu', module: f.module, fonctionnalite: f.nom, entree: e.id } })} /> }]),
      ]} />}
    </Partie>
  );
}

export function AjouterAuMenu({ f }: { f: TypeFiche }) {
  const ecrans = (f.ecrans ?? []).map((e: any) => ({ valeur: e.nom, libelle: e.label }));
  // Un menu mène à une liste ; une fiche s'ouvre ensuite depuis elle.
  const propose = (f.ecrans ?? []).find((e: any) => e.modele !== 'form')?.nom ?? ecrans[0]?.valeur ?? null;
  const groupes: string[] = f.groupesDuMenu ?? [];
  return (
    <Formulaire sujet="Entrée de menu" element={elementFonctionnalite(f)} fermer={fermerFenetre} bouton="Ajouter au menu"
      depart={{ ecran: propose, label: f.menu?.length ? '' : f.label ?? '', icone: null as string | null, groupe: groupes.length === 1 ? groupes[0]! : null as string | null }}
      controler={(v) => ({ label: v.label.trim() ? null : 'Ce champ est obligatoire.' })}
      op={(v) => {
        const id = nomEnTirets(v.label, f.entreesDuModule ?? []);
        const entree = { op: 'ajouterEntreeMenu', module: f.module, fonctionnalite: f.nom, entree: { id, label: v.label.trim(), ...(v.icone ? { icon: v.icone } : {}), screen: v.ecran } };
        return { operations: [entree, ...(v.groupe ? [{ op: 'ajouterGroupeMenu', groupe: v.groupe, entrees: [`${f.module}:${id}`] }] : [])] };
      }}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Libellé" requis valeur={v.label} erreur={erreurs.label} changer={(label) => poser({ label })} />
        <ChampChoix label="Écran ouvert" valeur={v.ecran} options={ecrans} changer={(ecran) => poser({ ecran })} />
        {groupes.length > 0 && <ChampChoix label="Groupe du menu" valeur={v.groupe} vide="Aucun pour l'instant" options={groupes.map((g) => ({ valeur: g, libelle: g }))} aide="Un groupe qui reprend tout le module la montre déjà." changer={(groupe) => poser({ groupe })} />}
        <ChoixIcone label="Icône" sujet={v.label.trim() || String(f.label)} valeur={v.icone} changer={(icone) => poser({ icone })} />
      </>}
    </Formulaire>
  );
}

/** Ce qui empêche encore cette fonctionnalité de servir, dans l'ordre où on le règle. */
export function manquesDe(f: TypeFiche): { cle: string; texte: string }[] {
  const sorte = (s: string) => (f.utilisePar ?? []).some((x: any) => x.sorte === s);
  return [
    ...(!f.ecrans?.length ? [{ cle: 'ecran', texte: 'Aucun écran : personne ne peut encore s\'en servir.' }] : []),
    ...(f.ecrans?.length && !f.menu?.some((e: any) => e.groupes?.length) ? [{ cle: 'menu', texte: 'Aucune entrée au menu : on n\'y arrive que depuis un autre écran.' }] : []),
    ...(!sorte('role') ? [{ cle: 'role', texte: 'Aucun rôle n\'y a droit.' }] : []),
    ...(!f.scenarios?.length && f.ecrans?.length ? [{ cle: 'scenario', texte: 'Aucun scénario ne la vérifie.' }] : []),
  ];
}

export function FicheFonctionnalite({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/regles">{(f) => {
      const op = (changements: Record<string, unknown>) => ({ op: 'modifierFonctionnalite', module: f.module, fonctionnalite: f.nom, changements });
      const moi = elementFonctionnalite(f);
      const regles: any[] = f.regles ?? [];
      const ecrans: any[] = f.ecrans ?? [];
      const usages: any[] = f.utilisePar ?? [];
      const roles = usages.filter((x) => x.sorte === 'role');
      const scenarios: any[] = f.scenarios ?? [];
      const autres = usages.filter((x) => x.sorte !== 'role');
      const creerEcran = () => aller(adresseCreation(f.module, f.nom!));
      const creerRegle = () => creerUneRegle({ module: f.module, fonctionnalite: f.nom, element: moi });
      const manques = manquesDe(f);
      const GESTES: Record<string, ReactNode> = { ecran: <a href={adresseCreation(f.module, f.nom!)}>Créer un écran</a>, menu: <button type="button" className="lien-bouton" onClick={() => fenetre.poser({ sorte: 'menu', fonctionnalite: moi })}>L'ajouter au menu</button>, role: <a href={`#/modele/droits/${f.module}`}>Donner l'accès</a>, scenario: <a href={adresseNouveau(f.module, f.nom!)}>Écrire un scénario</a> };
      return (
        <Fiche element={element} nom={f.label!} sorte={`Fonctionnalité · ${module(f.module)}`} liste={{ href: '#/modele/regles', libelle: 'Fonctionnalités' }}
          titre={<Propriete seul type="titre" label="Nom de la fonctionnalité" valeur={f.label} requis op={(label) => op({ label })} />}
          phrase={<Propriete seul type="zone" label="Description" valeur={f.description} invite="Dire quel travail elle permet" op={(description) => op({ description })} />}
          actions={[...assistant(element, `Fonctionnalité ${f.label}`), { libelle: 'Créer un écran', icone: 'plus', faire: creerEcran }, { libelle: 'Créer une règle', icone: 'plus', faire: creerRegle }, { libelle: 'Dupliquer…', icone: 'copier', faire: () => fenetre.poser({ sorte: 'dupliquer', fonctionnalite: moi }) }]}>
          {manques.length > 0 && <div className="manques"><Alerte titre="Ce qui lui manque"><ul>{manques.map((x) => <li key={x.cle}>{x.texte} {GESTES[x.cle]}</li>)}</ul></Alerte></div>}
          <Partie id="ecrans" titre="Écrans" compte={ecrans.length} estVide={!ecrans.length} vide="Aucun écran." ajouter={{ libelle: 'Créer un écran', faire: creerEcran }}>
            <ul className="lignes">{ecrans.map((e) => <li key={e.nom}><LienElement element={{ sorte: 'ecran', module: f.module, fonctionnalite: f.nom, nom: e.nom }}>{e.label}</LienElement></li>)}</ul>
          </Partie>
          <Partie id="cycle" titre="Cycle de vie" estVide={!f.cycle} vide="Aucun : les fiches n'ont pas d'étapes à suivre." ajouter={f.cycle ? undefined : { libelle: 'Créer un cycle de vie', faire: () => fenetreCycles.poser({ sorte: 'cycle', module: f.module, fonctionnalite: f.nom }) }}>
            {f.cycle && <p><a href={`#/modele/cycles/${f.module}/${f.nom}/${f.cycle.nom}`}>{f.cycle.label}</a></p>}
          </Partie>
          <Partie id="regles" titre="Règles" compte={regles.length} estVide={!regles.length} vide="Aucune condition ni contrôle nommé." ajouter={{ libelle: 'Créer une règle', faire: creerRegle }}>
            {regles.length > 0 && <Tableau legende={`Règles de ${f.label}`} origine="regle" lignes={regles} cle={(x) => x.nom} ouvrir={(x) => ouvrirPanneau(elementRegle({ module: f.module, fonctionnalite: f.nom, nom: x.nom }))} colonnes={[{ cle: 'nom', titre: 'Règle', cellule: (x) => x.label }, { cle: 'usage', titre: 'À quoi elle sert', large: true, cellule: (x) => USAGES[x.usage as Usage] ?? x.usage ?? '' }]} />}
          </Partie>
          <Menu f={f} />
          <Partie id="droits" titre="Qui y a droit" compte={roles.length} estVide={!roles.length} vide="Personne encore. Les droits se donnent sur la page Droits.">
            <ul className="lignes">{roles.map((r) => <li key={r.nom}><LienElement element={{ sorte: 'role', module: r.module, nom: r.nom }}>{r.label ?? r.nom}</LienElement></li>)}</ul>
          </Partie>
          <Partie id="scenarios" titre="Scénarios" compte={scenarios.length} estVide={!scenarios.length} vide="Aucun ne la vérifie encore." ajouter={{ libelle: 'Écrire un scénario', faire: () => aller(adresseNouveau(f.module, f.nom!)) }}>
            <ul className="lignes">{scenarios.map((s) => <li key={s.nom}><LienElement element={{ sorte: 'scenario', module: f.module, fonctionnalite: f.nom, nom: s.nom }}>{s.label}</LienElement></li>)}</ul>
          </Partie>
          {autres.length > 0 && <Partie id="utilise" titre="Utilisée par" compte={autres.length}><UtilisePar lignes={autres} module={f.module} sujet={{ sorte: 'Fonctionnalité', titre: f.label! }} /></Partie>}
          <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{f.nom}</code>. Il ne se change pas.</p></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}
