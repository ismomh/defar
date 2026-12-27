// « Application » : ses modules, son menu, qui s'y connecte, son apparence et ses capacités. C'est d'ici que part un
// projet vide (docs/refonte-studio-defar.md, section 6).
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useProjet } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, BoutonIcone, LienBouton, MenuActions, pluriel, Replie, Tableau } from '../../atelier/base';
import { confirmer, ContexteElement, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Icone } from '../../atelier/Icone';
import { Page, Partie, SelonFiche } from '../../gabarits';
import { ICONES } from '../../metier/icones';
import { avecActuel } from '../../metier/cycles';
import { APPLICATION, apresGeste, etatCapacite, fenetre, modulesSans } from './commun';
import { Fenetres } from './Fenetres';

const FOURNISSEURS: Record<string, string> = { keycloak: 'Keycloak', oidc: 'un autre service OpenID Connect', ldap: 'un annuaire LDAP', database: 'des comptes en base' };

function Modules({ f }: { f: TypeFiche }) {
  const libelle = (nom: string) => f.catalogue.find((c: any) => c.nom === nom)?.label ?? f.modules.find((m: any) => m.nom === nom)?.label ?? nom;
  const declares = f.catalogue.filter((c: any) => c.declare);
  const contenus = f.catalogue.some((c: any) => !c.capacite && c.version) && f.modules.length > 0;
  const fermee = useLecture();
  return (
    <Partie id="modules" titre="Modules" compte={f.modules.length} estVide={!f.modules.length} vide="Aucun. Créez le premier : tout le reste s'y range." ajouter={{ libelle: 'Créer un module', faire: () => fenetre.poser({ sorte: 'module' }) }}
      outils={contenus && !fermee && <Bouton petit variante="nu" onPress={() => fenetre.poser({ sorte: 'catalogue' })}>Utiliser un module du catalogue…</Bouton>}>
      {f.modules.length > 0 && <Tableau legende="Modules du projet" lignes={f.modules as any[]} cle={(m) => m.nom} colonnes={[
        { cle: 'nom', titre: 'Module', large: true, cellule: (m) => <><strong>{m.label}</strong>{m.description && <small> {m.description}</small>}</> },
        { cle: 'liens', titre: 'Ouvrir', cellule: (m) => <span className="liens-suite">{[['objets', 'Objets'], ['regles', 'Fonctionnalités'], ['droits', 'Droits'], ['parametres', 'Paramètres']].map(([vue, t]) => <a key={vue} href={`#/modele/${vue}/${m.nom}`} aria-label={`${t} de ${m.label}`}>{t}</a>)}</span> },
        { cle: 'utilise', titre: 'S\'appuie sur', cellule: (m) => m.utilise.map((u: any) => libelle(u.module)).join(', ') || '—' },
      ]} />}
      {declares.length > 0 && <Replie titre="Versions des modules du catalogue" resume={declares.map((c: any) => `${c.label} ${c.version ?? ''}`).join(', ')}>
        <div>{declares.map((c: any) => <Propriete key={c.nom} label={c.label} valeur={c.version} requis op={(version) => ({ op: 'modifierVersionCatalogue', dependance: c.nom, version })} />)}</div>
        <p className="aide">Une version vaut pour tout le projet, et pour chaque module qui en dépend.</p>
      </Replie>}
    </Partie>
  );
}

function Groupe({ f, g }: { f: TypeFiche; g: any }) {
  const { occupe, saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  const entree = (cle: string) => f.entrees.find((e: any) => e.cle === cle)?.label ?? cle;
  const libres = g.entrees ? f.entrees.filter((e: any) => !g.entrees.includes(e.cle)) : [];
  const op = (champs: Record<string, unknown>) => ({ op: 'modifierGroupeMenu', groupe: g.groupe, changements: champs });
  const deplacer = (cle: string, geste: 'monter' | 'descendre' | 'retirer') => () => void saisir((fiche) => apresGeste(fiche, g.groupe, cle, geste));
  return (
    <section className="groupe-menu" aria-label={`Groupe « ${g.groupe} »`}>
      <div className="groupe-menu-tete"><h4><Propriete seul type="titre" label="Nom du groupe" valeur={g.groupe} requis op={(group) => op({ group })} /></h4>
        <MenuActions compact sujet={g.groupe} actions={[libres.length > 0 && { libelle: 'Ajouter une entrée', icone: 'plus', faire: () => fenetre.poser({ sorte: 'entree', groupe: g.groupe }) }, { libelle: 'Supprimer le groupe…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer le groupe « ${g.groupe} » du menu ?`, sansUtilise: true, element: APPLICATION, op: { op: 'supprimerGroupeMenu', groupe: g.groupe } }) }]} /></div>
      <Propriete label="Icône" type="choix" valeur={g.icone ?? null} vide="Sans icône" options={avecActuel(ICONES, g.icone, g.icone)} op={(icon) => op({ icon })} />
      {g.depuis ? <p>Toutes les entrées du module « {g.depuisLabel} », au fur et à mesure qu'elles se créent.</p>
        : <ul className="lignes">{g.entrees.map((e: string, i: number) => <li key={e} className="ligne-regle"><div><p>{entree(e)}</p></div>{!fermee && <span className="gestes">
          {i > 0 && <BoutonIcone petit icone="haut" nom={`Monter ${entree(e)}`} isDisabled={occupe} onPress={deplacer(e, 'monter')} />}
          {i < g.entrees.length - 1 && <BoutonIcone petit icone="bas" nom={`Descendre ${entree(e)}`} isDisabled={occupe} onPress={deplacer(e, 'descendre')} />}
          {g.entrees.length > 1 && <BoutonIcone petit icone="fermer" nom={`Retirer ${entree(e)} du groupe`} isDisabled={occupe} onPress={deplacer(e, 'retirer')} />}
        </span>}</li>)}</ul>}
    </section>
  );
}

function Menu({ f }: { f: TypeFiche }) {
  const hors = f.entrees.filter((e: any) => !e.groupes.length && f.modules.some((m: any) => m.nom === e.module));
  const possible = f.entrees.length > 0 || f.modules.length > 0;
  return (
    <Partie id="menu" titre="Menu" compte={f.menu.length} estVide={!f.menu.length} vide="Vide : sans lui, on n'ouvre aucun écran." ajouter={possible ? { libelle: 'Ajouter un groupe au menu', faire: () => fenetre.poser({ sorte: 'groupe' }) } : undefined}>
      {hors.length > 0 && <Alerte titre="Des entrées ne sont dans aucun groupe"><p>{hors.map((e: any) => `${e.label} (${e.moduleLabel})`).join(', ')} : personne ne les voit au menu.</p></Alerte>}
      <div className="groupes-menu">{f.menu.map((g: any) => <Groupe key={g.groupe} f={f} g={g} />)}</div>
    </Partie>
  );
}

function Connexion({ f }: { f: TypeFiche }) {
  const c = f.connexion;
  const fermee = useLecture();
  const personne = f.personnes.find((p: any) => p.entite === c?.entite && p.login === c?.login);
  const choisir = () => fenetre.poser({ sorte: 'connexion' });
  if (!c?.entite && f.personnes.length) return <Partie id="connexion" titre="Qui se connecte" estVide vide="Pas encore dit : personne ne peut ouvrir l'application." ajouter={{ libelle: 'Choisir qui se connecte', faire: choisir }} />;
  return (
    <Partie id="connexion" titre="Qui se connecte" outils={c?.entite && !c.reglee && !fermee && <Bouton petit variante="nu" onPress={choisir}>Changer…</Bouton>}>
      {c?.entite ? <><p>{personne?.label ?? `${c.entite}, par « ${c.login} »`}{FOURNISSEURS[c.fournisseur] && <>, avec {FOURNISSEURS[c.fournisseur]}</>}.</p>{c.reglee && <p className="aide">Des réglages particuliers du service de connexion sont écrits : ce choix ne se change pas ici.</p>}</>
        : <p>Aucun objet ne décrit encore les personnes. Utilisez un module du catalogue qui les apporte, ou créez un objet avec un identifiant unique et obligatoire et un courriel.</p>}
    </Partie>
  );
}

function Apparence({ f }: { f: TypeFiche }) {
  const { theme, couleur, themes } = f.apparence;
  const op = (cle: string) => (v: unknown) => ({ op: 'modifierSystemeDeDesign', changements: { [cle]: v } });
  const defaut = themes.liste.find((t: any) => t.nom === themes.defaut)?.label;
  const options = themes.liste.map((t: any) => ({ valeur: t.nom, libelle: t.label }));
  if (theme && !options.some((o: any) => o.valeur === theme)) options.unshift({ valeur: theme, libelle: `${theme} (absent de l'installation)` });
  const aide = 'Ses couleurs viennent de l\'installation.';
  return (
    <Partie id="apparence" titre="Apparence"><div>
      {themes.liste.length ? <Propriete label="Thème de l'organisation" type="choix" valeur={theme ?? null} vide={defaut ? `Celui par défaut : ${defaut}` : 'Le thème standard'} options={options} op={op('theme')} aide={aide} />
        : <Propriete label="Thème de l'organisation" valeur={theme} invite="Celui par défaut" motif="^[a-z][a-z0-9-]{0,39}$" messageMotif="Le nom d'un thème s'écrit en minuscules, chiffres et tirets (ex. bceao)." op={op('theme')} aide={aide} />}
      <Propriete label="Couleur principale" valeur={couleur} invite="Celle du thème" motif="^#[0-9A-Fa-f]{6}$" messageMotif="Une couleur s'écrit #RRGGBB (ex. #0B3D6E)." op={op('primaryColor')} aide={<>{couleur && <span className="pastille-couleur" style={{ background: couleur }} />}Boutons et liens. Sans effet si le thème fixe la sienne.</>} />
    </div></Partie>
  );
}

function Capacites({ f }: { f: TypeFiche }) {
  const { data: projet } = useProjet();
  const { occupe, saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  const capacites: any[] = projet?.capacites ?? [];
  const portees: any[] = projet?.porteesSansEffet ?? [];
  const actionsDe = (c: any) => {
    const nom = c.label ?? c.capacite;
    const types = f.catalogue.find((x: any) => x.nom === c.capacite)?.types ?? [];
    if (!c.activee) return [{ libelle: c.origine === 'noyau' ? 'Activer' : 'Activer…', icone: 'coche' as const, faire: () => (c.origine === 'noyau' ? void saisir({ op: 'activerCapacite', capacite: c.capacite }) : fenetre.poser({ sorte: 'capacite', capacite: c.capacite })) }];
    return [
      c.origine === 'catalogue' && modulesSans(f, c.capacite, types).length > 0 && { libelle: 'Utiliser dans un autre module…', icone: 'plus' as const, faire: () => fenetre.poser({ sorte: 'capacite', capacite: c.capacite }) },
      { libelle: 'Désactiver…', icone: 'fermer' as const, danger: true, faire: () => void confirmer({ titre: `Désactiver « ${nom} » ?`, verbe: 'Désactiver', sansUtilise: true, element: APPLICATION, op: { op: 'desactiverCapacite', capacite: c.capacite } }) },
    ];
  };
  return (
    <Partie id="capacites" titre="Capacités" compte={capacites.filter((c) => c.activee).length}>
      <p className="aide">Ce que l'application sait faire de plus. Une capacité activée peut demander quelque chose à l'installation : le bon de livraison le dit.</p>
      <Tableau legende="Capacités de l'application" lignes={capacites} cle={(c) => c.capacite} colonnes={[
        { cle: 'nom', titre: 'Capacité', large: true, cellule: (c) => c.label ?? c.capacite },
        { cle: 'etat', titre: 'État', cellule: (c) => (c.activee && c.verifiee ? <span className="etat-oui"><Icone nom="coche" taille={14} />{etatCapacite(c)}</span> : etatCapacite(c)) },
        { cle: 'usages', titre: 'Usages', cellule: (c) => c.usages || '—' },
        { cle: 'origine', titre: 'Origine', cellule: (c) => (c.origine === 'noyau' ? 'Plateforme' : 'Catalogue') },
        { cle: 'actions', titre: 'Actions', cellule: (c) => (!c.verifiee || c.level === 'core' || fermee || occupe ? null : <MenuActions compact sujet={c.label ?? c.capacite} actions={actionsDe(c)} />) },
      ]} />
      {(projet?.differees ?? 0) > 0 && <p><a href="#/anomalies">{pluriel(projet!.differees, 'notion est acceptée sans effet', 'notions sont acceptées sans effet')}</a></p>}
      {portees.length > 0 && <Alerte titre={pluriel(portees.length, 'portée sans effet', 'portées sans effet')}><p>{portees.map((x) => `Rôle ${x.role}`).join(', ')} : aucun objet réparti par structure n'est concerné. Retirez la portée dans <a href="#/modele/droits">Droits</a> si elle n'a pas lieu d'être.</p></Alerte>}
    </Partie>
  );
}

export default function Application() {
  const requete = useFiche(APPLICATION);
  const { data: projet } = useProjet();
  const fermee = useLecture();
  return (
    <ContexteElement.Provider value={APPLICATION as Element}>
      <Page large titre="Application" phrase={fermee ? `En lecture : ${fermee}` : `${projet?.app?.label ?? 'Le projet'} : ses modules, son menu et ses réglages.`} principale={<LienBouton href={adresseDe({ sorte: 'jeuEssai' }) ?? '#/modele/essai'}>Jeu d'essai</LienBouton>}>
        <SelonFiche requete={requete}>{(f) => <><Modules f={f} /><Menu f={f} /><Connexion f={f} /><Apparence f={f} /><Capacites f={f} /><Fenetres f={f} /></>}</SelonFiche>
      </Page>
    </ContexteElement.Provider>
  );
}
