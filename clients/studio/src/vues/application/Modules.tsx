// Onglet « Modules et menu » : les modules du projet, puis ce que montre le menu de l'application. Un projet vide y
// trouve ses premières étapes, dans l'ordre.
import { Button, Menu as MenuChoix, MenuItem, MenuTrigger, Popover } from 'react-aria-components';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import type { Fiche as TypeFiche } from '../../api/types';
import { Alerte, Bouton, BoutonIcone, Bulle, LienBouton, MenuActions, Replie, Tableau } from '../../atelier/base';
import { Icone } from '../../atelier/Icone';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Partie } from '../../gabarits';
import { avecActuel } from '../../metier/cycles';
import { dessinDe, ICONES } from '../../metier/icones';
import { APPLICATION, apresGeste, fenetre } from './commun';

/** Projet sans module : ce qu'il faut, dans l'ordre, au lieu de sections vides. */
export function Depart({ f }: { f: TypeFiche }) {
  const fermee = useLecture();
  const apres = <small>Après le premier module</small>;
  const etapes = [
    { titre: 'Créer un premier module', texte: 'Un module réunit les objets, les écrans et les droits d\'un même sujet : « Notes de frais », « Salles ». Tout le reste s\'y range.', geste: !fermee && <Bouton variante="principal" onPress={() => fenetre.poser({ sorte: 'module' })}>Créer un module</Bouton> },
    { titre: 'Dire qui se connecte', texte: 'Un module du catalogue peut apporter les personnes et les structures. Vous pouvez aussi les décrire vous-même.', geste: f.connexion?.entite ? <small>Déjà fait</small> : apres },
    { titre: 'Composer le menu', texte: 'Le menu donne accès aux écrans. Un module peut y entrer en entier, au fur et à mesure.', geste: apres },
  ];
  return (
    <ol className="app-depart" aria-label="Par où commencer">
      {etapes.map((e, i) => <li key={e.titre}><span className="app-depart-rang" aria-hidden="true">{i + 1}</span><div><h3>{e.titre}</h3><p>{e.texte}</p></div><div className="gestes">{e.geste}</div></li>)}
      <li><span className="app-depart-rang"><Icone nom="plus" taille={14} /></span><div><h3>Donner une apparence</h3><p>Logo, couleur et police. Facultatif, et possible à tout moment.</p></div><div className="gestes"><LienBouton href={adresseDe({ sorte: 'application', onglet: 'apparence' })!}>Choisir</LienBouton></div></li>
    </ol>
  );
}

/** Icône d'un groupe du menu : son dessin est le bouton qui la change. */
function ChoixIcone({ groupe, icone, changer }: { groupe: string; icone: string | null; changer: (icone: string | null) => void }) {
  const fermee = useLecture();
  const options = [{ valeur: null, libelle: 'Sans icône' }, ...avecActuel(ICONES, icone, icone ?? '')];
  const nom = `Icône de « ${groupe} » : ${options.find((o) => o.valeur === icone)!.libelle}`;
  if (fermee) return icone ? <span className="groupe-menu-icone" role="img" aria-label={nom}><Icone nom={dessinDe(icone)} taille={16} /></span> : null;
  return (
    <MenuTrigger>
      <Bulle texte="Changer l'icône"><Button className="groupe-menu-icone" aria-label={nom}>{icone ? <Icone nom={dessinDe(icone)} taille={16} /> : <Icone nom="plus" taille={14} />}</Button></Bulle>
      <Popover className="surface-flottante" placement="bottom start">
        <MenuChoix className="menu-actions" aria-label={`Icône de « ${groupe} »`} selectionMode="single" disallowEmptySelection selectedKeys={[icone ?? '']} onSelectionChange={(s) => { const v = [...s][0] || null; if (v !== icone) changer(v as string | null); }}>
          {options.map((o) => <MenuItem key={o.valeur ?? ''} id={o.valeur ?? ''} textValue={o.libelle} className="menu-actions-geste">{o.valeur ? <Icone nom={dessinDe(o.valeur)} taille={16} /> : <span className="app-sans-icone" />}<span>{o.libelle}</span>{o.valeur === icone && <Icone nom="coche" taille={14} />}</MenuItem>)}
        </MenuChoix>
      </Popover>
    </MenuTrigger>
  );
}

export function Modules({ f }: { f: TypeFiche }) {
  const libelle = (nom: string) => f.catalogue.find((c: any) => c.nom === nom)?.label ?? f.modules.find((m: any) => m.nom === nom)?.label ?? nom;
  const declares = f.catalogue.filter((c: any) => c.declare);
  const contenus = f.catalogue.some((c: any) => !c.capacite && c.version);
  const fermee = useLecture();
  return (
    <Partie id="modules" titre="Modules" compte={f.modules.length} outils={!fermee && <>
      {contenus && <Bouton petit variante="nu" onPress={() => fenetre.poser({ sorte: 'catalogue' })}>Utiliser un module du catalogue…</Bouton>}
      <Bouton petit icone="plus" onPress={() => fenetre.poser({ sorte: 'module' })}>Créer un module</Bouton>
    </>}>
      <Tableau legende="Modules du projet" lignes={f.modules as any[]} cle={(m) => m.nom} colonnes={[
        { cle: 'nom', titre: 'Module', large: true, cellule: (m) => <><strong>{m.label}</strong>{m.description && <small> {m.description}</small>}</> },
        { cle: 'liens', titre: 'Ouvrir', cellule: (m) => <span className="liens-suite">{[['objets', 'Objets'], ['regles', 'Fonctionnalités'], ['droits', 'Droits'], ['parametres', 'Paramètres']].map(([vue, t]) => <a key={vue} href={`#/modele/${vue}/${m.nom}`} aria-label={`${t} de ${m.label}`}>{t}</a>)}</span> },
        { cle: 'utilise', titre: 'S\'appuie sur', cellule: (m) => m.utilise.map((u: any) => libelle(u.module)).join(', ') || '—' },
      ]} />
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
      <div className="groupe-menu-tete"><ChoixIcone groupe={g.groupe} icone={g.icone ?? null} changer={(icon) => void saisir(op({ icon }))} /><h4><Propriete seul type="titre" label="Nom du groupe" valeur={g.groupe} requis op={(group) => op({ group })} /></h4>
        <MenuActions compact sujet={g.groupe} actions={[libres.length > 0 && { libelle: 'Ajouter une entrée', icone: 'plus', faire: () => fenetre.poser({ sorte: 'entree', groupe: g.groupe }) }, { libelle: 'Supprimer le groupe…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer le groupe « ${g.groupe} » du menu ?`, sansUtilise: true, element: APPLICATION, op: { op: 'supprimerGroupeMenu', groupe: g.groupe } }) }]} /></div>
      {g.depuis ? <p>Toutes les entrées du module « {g.depuisLabel} », au fur et à mesure qu'elles se créent.</p>
        : <ul className="lignes">{g.entrees.map((e: string, i: number) => <li key={e} className="ligne-regle"><div><p>{entree(e)}</p></div>{!fermee && <span className="gestes">
          {i > 0 && <BoutonIcone petit icone="haut" nom={`Monter ${entree(e)}`} isDisabled={occupe} onPress={deplacer(e, 'monter')} />}
          {i < g.entrees.length - 1 && <BoutonIcone petit icone="bas" nom={`Descendre ${entree(e)}`} isDisabled={occupe} onPress={deplacer(e, 'descendre')} />}
          {g.entrees.length > 1 && <BoutonIcone petit icone="fermer" nom={`Retirer ${entree(e)} du groupe`} isDisabled={occupe} onPress={deplacer(e, 'retirer')} />}
        </span>}</li>)}</ul>}
    </section>
  );
}

export function Menu({ f }: { f: TypeFiche }) {
  const hors = f.entrees.filter((e: any) => !e.groupes.length && f.modules.some((m: any) => m.nom === e.module));
  const fermee = useLecture();
  const possible = f.entrees.length > 0 || f.modules.length > 0;
  return (
    <Partie id="menu" titre="Menu" compte={f.menu.length} estVide={!f.menu.length} vide="Vide : sans lui, on n'ouvre aucun écran." outils={possible && !fermee && <Bouton petit icone="plus" onPress={() => fenetre.poser({ sorte: 'groupe' })}>Ajouter un groupe</Bouton>}>
      {hors.length > 0 && <Alerte titre="Des entrées ne sont dans aucun groupe"><p>{hors.map((e: any) => `${e.label} (${e.moduleLabel})`).join(', ')} : personne ne les voit au menu.</p></Alerte>}
      <div className="groupes-menu">{f.menu.map((g: any) => <Groupe key={g.groupe} f={f} g={g} />)}</div>
    </Partie>
  );
}
