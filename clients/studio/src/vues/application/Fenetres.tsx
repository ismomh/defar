// Fenêtres de la page « Application » : créer un module, en prendre un au catalogue, composer le menu, dire qui se
// connecte, activer une capacité pour un module.
import { useProjet } from '../../api/requetes';
import type { Fiche } from '../../api/types';
import { Case, ChampChoix, ChampEtiquettes, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { useMagasin } from '../../magasin';
import { ChampFichier, type Depot } from '../../metier/Depot';
import { ChoixIcone } from '../../metier/ChoixIcone';
import { nomEnTirets } from '../../metier/noms';
import { APPLICATION, deposerRessource, fenetre, fermerFenetre, modulesSans } from './commun';

const obligatoire = (v: unknown) => (v ? null : 'Ce champ est obligatoire.');
const commun = { element: APPLICATION, fermer: fermerFenetre };
const enOptions = (l: any[]) => l.map((m) => ({ valeur: m.nom, libelle: m.label }));

function CreerModule({ f }: { f: Fiche }) {
  const pris = [...f.modules, ...f.catalogue].map((m: any) => m.nom);
  return (
    <Formulaire {...commun} sujet="Nouveau module" bouton="Créer le module" depart={{ label: '', description: '' }} controler={(v) => ({ label: obligatoire(v.label.trim()) })}
      op={(v) => ({ op: 'ajouterModule', module: nomEnTirets(v.label, pris), label: v.label.trim(), ...(v.description.trim() ? { description: v.description.trim() } : {}) })}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Notes de frais" changer={(label) => poser({ label })} aide="Un module réunit les objets, les fonctionnalités et les rôles d'un même sujet." />
        <ChampTexte label="Description" type="zone" valeur={v.description} changer={(description) => poser({ description })} />
      </>}
    </Formulaire>
  );
}

function PrendreAuCatalogue({ f }: { f: Fiche }) {
  const contenus: any[] = f.catalogue.filter((c: any) => !c.capacite && c.version);
  const libres = (nom: string) => modulesSans(f, nom, contenus.find((c) => c.nom === nom)!.exports.map((x: any) => x.cle));
  const offerts = (dependance: string, module: string | null) => { const deja = f.modules.find((m: any) => m.nom === module)?.utilise.find((u: any) => u.module === dependance)?.elements ?? []; return contenus.find((c) => c.nom === dependance)!.exports.filter((x: any) => !deja.includes(x.cle)); };
  const pour = (dependance: string, module: string | null = libres(dependance)[0]?.nom ?? null) => ({ dependance, module, utilise: offerts(dependance, module).map((x: any) => x.cle) as string[] });
  const premier = contenus.find((c) => libres(c.nom).length);
  if (!premier) return <p>Chaque module du projet utilise déjà tout ce que le catalogue apporte.</p>;
  return (
    <Formulaire {...commun} sujet="Module du catalogue" bouton="Utiliser" depart={pour(premier.nom)} controler={(v) => ({ module: obligatoire(v.module), utilise: v.utilise.length ? null : 'Choisissez au moins un objet ou une règle.' })}
      op={(v) => ({ op: 'ajouterDependance', module: v.module, dependance: v.dependance, version: contenus.find((c) => c.nom === v.dependance)!.version, utilise: v.utilise })}>
      {({ v, poser, erreurs }) => <>
        <ChampChoix label="Module du catalogue" valeur={v.dependance} options={enOptions(contenus)} changer={(d) => poser(pour(d))} />
        <ChampChoix label="Dans le module" requis valeur={v.module} erreur={erreurs.module} options={enOptions(libres(v.dependance))} changer={(m) => poser(pour(v.dependance, m))} />
        <ChampEtiquettes label="Ce qu'il apporte" valeurs={v.utilise} erreur={erreurs.utilise} options={offerts(v.dependance, v.module).map((x: any) => ({ valeur: x.cle, libelle: x.label }))} changer={(utilise) => poser({ utilise })} />
      </>}
    </Formulaire>
  );
}

function AjouterGroupe({ f }: { f: Fiche }) {
  const repris = f.menu.map((g: any) => g.depuis);
  const options = [
    ...f.modules.filter((m: any) => !repris.includes(m.nom)).map((m: any) => ({ valeur: { depuis: m.nom }, libelle: `Tout le module « ${m.label} »` })),
    ...f.entrees.map((e: any) => ({ valeur: { entrees: [e.cle] }, libelle: e.label, detail: e.moduleLabel })),
  ];
  if (!options.length) return <p>Tous les modules sont déjà au menu, et aucune entrée n'existe encore.</p>;
  const pris = f.menu.map((g: any) => g.groupe);
  return (
    <Formulaire {...commun} sujet="Groupe du menu" bouton="Ajouter le groupe" depart={{ groupe: '', contenu: options[0]!.valeur as any, icone: null as string | null }} controler={(v) => ({ groupe: pris.includes(v.groupe.trim()) ? 'Ce groupe existe déjà.' : obligatoire(v.groupe.trim()) })}
      op={(v) => ({ op: 'ajouterGroupeMenu', groupe: v.groupe.trim(), ...(v.icone ? { icone: v.icone } : {}), ...v.contenu })}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Nom" requis valeur={v.groupe} erreur={erreurs.groupe} invite="Mes demandes" changer={(groupe) => poser({ groupe })} />
        <ChampChoix label="Ce qu'il montre" valeur={v.contenu} options={options} changer={(contenu) => poser({ contenu })} aide="Un module entier : ses entrées arrivent au menu dès qu'elles existent." />
        <ChoixIcone label="Icône" sujet={v.groupe.trim() || 'Nouveau groupe'} valeur={v.icone} changer={(icone) => poser({ icone })} />
      </>}
    </Formulaire>
  );
}

function AjouterEntree({ f, groupe }: { f: Fiche; groupe: string }) {
  const g = f.menu.find((x: any) => x.groupe === groupe);
  const libres = f.entrees.filter((e: any) => !g?.entrees?.includes(e.cle));
  return (
    <Formulaire {...commun} sujet="Entrée de menu" depart={{ entree: libres.length === 1 ? libres[0].cle : null as string | null }} controler={(v) => ({ entree: obligatoire(v.entree) })} op={(v) => ({ op: 'ajouterGroupeMenu', groupe, entrees: [v.entree] })}>
      {({ v, poser, erreurs }) => <ChampChoix label="Entrée" requis valeur={v.entree} erreur={erreurs.entree} options={libres.map((e: any) => ({ valeur: e.cle, libelle: e.label, detail: e.moduleLabel }))} changer={(entree) => poser({ entree })} />}
    </Formulaire>
  );
}

const FOURNISSEURS = [['keycloak', 'Keycloak'], ['oidc', 'Autre service OpenID Connect'], ['ldap', 'Annuaire LDAP'], ['database', 'Comptes en base']].map(([valeur, libelle]) => ({ valeur, libelle: libelle! }));
function QuiSeConnecte({ f }: { f: Fiche }) {
  const c = f.connexion;
  const options = f.personnes.map((p: any) => ({ valeur: { entite: p.entite, login: p.login, email: p.email }, libelle: p.label }));
  const actuel = f.personnes.findIndex((p: any) => p.entite === c?.entite && p.login === c?.login);
  return (
    <Formulaire {...commun} sujet="Qui se connecte" bouton="Enregistrer" depart={{ qui: options[Math.max(actuel, 0)].valeur, fournisseur: c?.fournisseur ?? 'keycloak' }} op={(v) => ({ op: 'definirAuthentification', fournisseur: v.fournisseur, ...v.qui })}>
      {({ v, poser }) => <>
        <ChampChoix label="Utilisateurs" valeur={v.qui} options={options} changer={(qui) => poser({ qui })} aide="L'objet qui décrit les personnes, et le champ que reconnaît la connexion." />
        <ChampChoix label="Service de connexion" valeur={v.fournisseur} options={FOURNISSEURS} changer={(fournisseur) => poser({ fournisseur })} />
      </>}
    </Formulaire>
  );
}

function PourUnModule({ f, capacite }: { f: Fiche; capacite: string }) {
  const { data: projet } = useProjet();
  const c = projet?.capacites?.find((x: any) => x.capacite === capacite);
  const fourni = f.catalogue.find((x: any) => x.nom === capacite);
  const libres = modulesSans(f, capacite, fourni?.types ?? []);
  if (!c || !f.modules.length) return <p>Créez d'abord un module : cette capacité s'active pour le module qui s'en sert.</p>;
  const version = fourni?.version ?? c.contrainte;
  return (
    <Formulaire {...commun} sujet={c.label ?? capacite} bouton={c.activee ? 'Utiliser' : 'Activer'} depart={{ module: libres[0]?.nom ?? null }} controler={(v) => ({ module: obligatoire(v.module) })}
      op={(v) => (c.activee ? { op: 'ajouterDependance', module: v.module, dependance: capacite, version, utilise: fourni?.types ?? [] } : { op: 'activerCapacite', capacite, module: v.module, version })}>
      {({ v, poser, erreurs }) => <ChampChoix label="Dans le module" requis valeur={v.module} erreur={erreurs.module} options={enOptions(libres)} changer={(module) => poser({ module })} aide="Ce module pourra créer les éléments que la capacité apporte." />}
    </Formulaire>
  );
}

function ChoisirPolice() {
  return (
    <Formulaire {...commun} sujet="Police de l'application" bouton="Utiliser cette police" depart={{ depot: null as Depot | null, licence: false }}
      controler={(v) => ({ depot: v.depot ? null : 'Choisissez un fichier de police.', licence: v.licence ? null : 'Confirmez la licence pour utiliser cette police.' })} op={(v) => (fiche) => deposerRessource('police', fiche, v.depot!)}>
      {({ v, poser, erreurs }) => <>
        <ChampFichier label="Fichier" aide="TTF ou OTF, 2 Mo au plus." erreur={erreurs.depot} sorte="police" accept="font/ttf,font/otf,.ttf,.otf" changer={(depot) => poser({ depot })} />
        <div className="champ"><Case label="La licence de cette police permet de l'inclure dans l'application et dans les documents." valeur={v.licence} changer={(licence) => poser({ licence })} />{erreurs.licence && <p className="champ-erreur" role="alert">{erreurs.licence}</p>}</div>
      </>}
    </Formulaire>
  );
}

const TITRES = { module: 'Créer un module', catalogue: 'Utiliser un module du catalogue', groupe: 'Ajouter un groupe au menu', connexion: 'Qui se connecte', police: 'Choisir une police', entree: 'Ajouter une entrée', capacite: 'Activer pour un module' };
export function Fenetres({ f }: { f: Fiche }) {
  const o = useMagasin(fenetre);
  if (!o) return null;
  return (
    <Fenetre titre={o.sorte === 'entree' ? `${TITRES.entree} à « ${o.groupe} »` : TITRES[o.sorte]} fermer={fermerFenetre}>
      {o.sorte === 'module' ? <CreerModule f={f} /> : o.sorte === 'catalogue' ? <PrendreAuCatalogue f={f} /> : o.sorte === 'groupe' ? <AjouterGroupe f={f} /> : o.sorte === 'connexion' ? <QuiSeConnecte f={f} /> : o.sorte === 'police' ? <ChoisirPolice /> : o.sorte === 'entree' ? <AjouterEntree f={f} groupe={o.groupe} /> : <PourUnModule key={o.capacite} f={f} capacite={o.capacite} />}
    </Fenetre>
  );
}
