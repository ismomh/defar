// Fiches d'un rôle de module et d'un rôle de l'application : ce qu'il ouvre, ce qu'il voit, où il vaut, qui le porte.
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Ligne, LigneAjouter, Tableau, type Action } from '../../atelier/base';
import { confirmer, Propriete, useLecture } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { ouvrirPanneau } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { LienElement, useActionsAide, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { caseDAcces, changements, elementAcces, elementRole, exporterAuBesoin, optionsPortee, restreint, type RoleDisponible } from '../../metier/droits';
import { fenetre } from './commun';

const moi = (f: TypeFiche) => elementRole(f.module, f.nom);
const op = (f: TypeFiche, champs: Record<string, unknown>) => ({ op: 'modifierRole', module: f.module, role: f.nom, changements: champs });
const options = (l: any[] | undefined) => (l ?? []).map((x) => ({ valeur: x.nom, libelle: x.label }));
const explication = (f: TypeFiche): Action => ({ libelle: 'Expliquer un droit', icone: 'info', href: adresseDe({ sorte: 'explication', role: `${f.module}:${f.nom}` })! });

function Fonctionnalites({ f }: { f: TypeFiche }) {
  const def = f.definition ?? {};
  const droit = (nom: string) => (x: string) => ({ op: nom, module: f.module, role: f.nom, fonctionnalite: x });
  return <Propriete label="Fonctionnalités" type="etiquettes" valeur={def.features ?? []} options={options(f.fonctionnalitesModule)} vide="Aucune : ce rôle n'ouvre aucun écran" ajouter="Ouvrir…" op={(v) => changements(def.features ?? [], v, droit('accorderFonctionnalite'), droit('retirerFonctionnalite'))} />;
}

/** Objets auxquels le rôle accède : chaque ligne s'ouvre pour le détail. */
function Objets({ f }: { f: TypeFiche }) {
  const fermee = useLecture();
  const lignes: any[] = f.entites ?? [];
  const reste = (f.entitesModule ?? []).some((e: any) => f.definition?.entities?.[e.nom] === undefined);
  const donner = () => fenetre.poser({ sorte: 'acces', role: moi(f) });
  return (
    <Partie id="objets" titre="Accès aux objets" compte={lignes.length} estVide={!lignes.length} vide="Aucun : ce rôle ne voit aucune fiche." ajouter={reste ? { libelle: 'Donner accès à un objet', faire: donner } : undefined}>
      {lignes.length > 0 && <Tableau legende={`Objets auxquels accède « ${f.label} »`} lignes={lignes} cle={(x) => x.entite} origine="acces" ouvrir={(x) => ouvrirPanneau(elementAcces(f.module!, f.nom!, x.entite))} colonnes={[
        { cle: 'objet', titre: 'Objet', cellule: (x) => x.label },
        { cle: 'acces', titre: 'Accès', cellule: (x) => { const { mot, detail } = caseDAcces({ ...x, filtre: undefined }); return <>{mot ?? 'Aucun accès'}{detail.length > 0 && <small> {detail.join(', ')}</small>}</>; } },
        { cle: 'filtre', titre: 'Fiches visibles', large: true, cellule: (x) => (x.filtreRegle ? <LienElement element={{ sorte: 'regle', ...x.filtreRegle }}>{x.filtre ?? x.filtreRegle.label}</LienElement> : x.filtre ?? 'Toutes') },
        ...(lignes.some((x) => x.modifications) ? [{ cle: 'modifications', titre: 'Lit les modifications', cellule: (x: any) => x.modifications ?? '—' }] : []),
      ]} />}
      {lignes.length > 0 && reste && !fermee && <LigneAjouter faire={donner}>Donner accès à un objet…</LigneAjouter>}
    </Partie>
  );
}

/** Où vaut le rôle : la structure des personnes, et celles dont il montre les fiches. */
function Rattachement({ f }: { f: TypeFiche }) {
  const def = f.definition ?? {};
  const org = f.organisation;
  if (!org) return null;
  if (!org.active) return <Partie id="structures" titre="Par structure" estVide vide={<>Ce projet ne répartit pas les fiches par structure. Cela s'active sur la page <a href="#/modele/application">Application</a>. Pour « les fiches de mon service » seulement, une règle sur les fiches visibles suffit.</>} />;
  const structures = (org.structures ?? []).map((s: any) => ({ valeur: s.cle, libelle: s.libelle === s.cle ? s.cle : s.libelle, detail: s.libelle === s.cle ? undefined : s.cle }));
  if (def.for?.structure && !structures.some((s: any) => s.valeur === def.for.structure)) structures.unshift({ valeur: def.for.structure, libelle: `${def.for.structure} (absente du jeu d'essai)` });
  const condition = (structure: string | null, dessous: boolean) => ({ op: 'conditionnerRole', module: f.module, role: f.nom, structure, ...(structure === null ? {} : { includeDescendants: dessous }) });
  return (
    <Partie id="structures" titre="Par structure"><div>
      <Propriete label="Voit les fiches de" type="choix" valeur={def.scope ?? null} vide="Aucune portée" options={optionsPortee(org, def.scope)} op={(portee) => ({ op: 'definirPortee', module: f.module, role: f.nom, portee })} aide="Ne restreint que les objets répartis par structure." />
      <Propriete label="Ne vaut que pour les personnes de" type="choix" valeur={def.for?.structure ?? null} vide="Toutes les structures" options={structures} op={(s) => condition(s, def.for?.includeDescendants ?? false)} />
      {def.for?.structure && <Propriete label="Et des structures en dessous" type="bascule" valeur={def.for.includeDescendants === true} op={(v) => condition(def.for.structure, v)} />}
    </div></Partie>
  );
}

function Autres({ f }: { f: TypeFiche }) {
  const def = f.definition ?? {};
  const reglages = Object.keys(def.settings ?? {});
  const droit = (nom: string) => (x: string) => ({ op: nom, module: f.module, role: f.nom, parametre: x });
  const interdit = restreint(def) && !def.replacements;
  return (
    <>
      {f.parametresModule?.length > 0 && <Propriete label="Paramètres qu'il modifie" type="etiquettes" valeur={reglages} options={options(f.parametresModule)} op={(v) => changements(reglages, v, droit('accorderParametre'), droit('retirerParametre'))} />}
      {(f.remplacementsAdmis || def.replacements) && (interdit
        ? <Ligne label="Nomme un remplaçant"><p>Non : ce rôle ne vaut que pour une partie des structures.</p></Ligne>
        : <Propriete label="Nomme un remplaçant" aide="Pour un approbateur absent, dans tout le module." type="bascule" valeur={Boolean(def.replacements)} op={(v) => ({ op: v ? 'confierRemplacements' : 'retirerRemplacements', module: f.module, role: f.nom })} />)}
    </>
  );
}

function useActions() {
  const assistant = useActionsAide();
  return (f: TypeFiche): (Action | null)[] => [
    explication(f),
    ...assistant(moi(f), `Rôle ${f.label}`),
    { libelle: 'Copier ce rôle…', icone: 'copier', faire: () => fenetre.poser({ sorte: 'role', module: f.module!, copie: f.nom! }) },
    { libelle: 'Changer le nom technique…', icone: 'crayon', faire: () => fenetre.poser({ sorte: 'renommer', role: moi(f), libelle: f.label! }) },
    { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer le rôle « ${f.label} » ?`, element: moi(f), op: { op: 'supprimerRole', module: f.module, role: f.nom }, vers: adresseDe({ sorte: 'droits', module: f.module })! }) },
  ];
}

export function FicheRole({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const actions = useActions();
  return (
    <SelonFiche requete={requete} retour="#/modele/droits">{(f) => {
      const usages: any[] = f.utilisePar ?? [];
      const portePar = usages.filter((x) => x.sorte === 'roleApplicatif');
      const reste = usages.filter((x) => x.sorte !== 'roleApplicatif');
      return (
        <Fiche element={element} nom={f.label!} sorte={`Rôle du module · ${module(f.module)}`} liste={{ href: '#/modele/droits', libelle: 'Droits' }} actions={actions(f)}
          titre={<Propriete seul type="titre" label="Nom du rôle" valeur={f.label} requis op={(label) => op(f, { label })} />}
          phrase={<Propriete seul type="zone" label="Description" valeur={f.description} invite="Dire qui le porte, et pour quoi faire" op={(description) => op(f, { description })} />}>
          <Partie id="ouvre" titre="Ce qu'il permet"><div><Fonctionnalites f={f} /><Autres f={f} /></div></Partie>
          <Objets f={f} />
          <Rattachement f={f} />
          <Partie id="portepar" titre="Qui le porte" compte={portePar.length} estVide={!portePar.length} vide="Aucun rôle de l'application ne le réunit : personne n'a encore ces droits."
            ajouter={portePar.length ? undefined : { libelle: 'Créer un rôle de l\'application', faire: () => fenetre.poser({ sorte: 'roleApplicatif', depuis: { cle: `${f.module}:${f.nom}`, label: f.label! } }) }}>
            <ul className="lignes">{portePar.map((x) => <li key={x.nom}><a href={adresseDe({ sorte: 'roleApplicatif', nom: x.nom })!}>{x.label}</a></li>)}</ul>
          </Partie>
          <Partie id="utilise" titre="Utilisé par" compte={reste.length} estVide={!reste.length} vide="Rien d'autre dans le modèle ne s'en sert encore."><UtilisePar lignes={reste} module={f.module} sujet={{ sorte: 'Rôle', titre: f.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{f.nom}</code>. Il se change dans « Actions ».</p></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

export function PanneauRole({ element }: { element: Element }) {
  const requete = useFiche(element);
  const actions = useActions();
  return (
    <SelonFiche requete={requete}>{(f) => (
      <Panneau sorte="Rôle du module" titre={f.label!} element={element} actions={actions(f)}>
        {f.description && <p>{f.description}</p>}
        <div><Fonctionnalites f={f} /></div>
        <Objets f={f} />
        <Rattachement f={f} />
      </Panneau>
    )}</SelonFiche>
  );
}

// ---- Rôle de l'application ----------------------------------------------------------------------------------------

export function FicheRoleApplicatif({ element }: { element: Element }) {
  const requete = useFiche(element);
  const { data: index } = useIndex();
  const module = useLibelleModule();
  const assistant = useActionsAide();
  return (
    <SelonFiche requete={requete} retour="#/modele/droits">{(f) => {
      const inclus: string[] = f.definition?.includes ?? [];
      const disponibles: RoleDisponible[] = f.rolesDisponibles ?? [];
      const plusieurs = (index?.modules.length ?? 0) > 1 || disponibles.some((r) => r.catalogue);
      const choix = disponibles.map((r) => ({ valeur: r.cle, libelle: r.label, ...(plusieurs ? { detail: `${r.moduleLabel}${r.catalogue ? ', catalogue' : ''}` } : {}) }));
      const modifier = (champs: Record<string, unknown>) => ({ op: 'modifierRoleApplication', role: f.nom, changements: champs });
      const supprimer = () => void confirmer({ titre: `Supprimer le rôle « ${f.label} » ?`, element, op: { op: 'supprimerRoleApplication', role: f.nom }, vers: '#/modele/droits' });
      return (
        <Fiche element={element} nom={f.label!} sorte="Rôle de l'application" liste={{ href: '#/modele/droits', libelle: 'Droits' }}
          actions={[{ libelle: 'Expliquer un droit', icone: 'info', href: adresseDe({ sorte: 'explication' })! }, ...assistant(element, `Rôle ${f.label}`), { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: supprimer }]}
          titre={<Propriete seul type="titre" label="Nom du rôle" valeur={f.label} requis op={(label) => modifier({ label })} />}
          phrase={<Propriete seul type="zone" label="Description" valeur={f.description} invite="Dire qui porte ce rôle" op={(description) => modifier({ description })} />}>
          <Partie id="reunit" titre="Ce qu'il réunit" compte={f.roles?.length ?? 0}>
            <div><Propriete label="Rôles de module" type="etiquettes" valeur={inclus} options={choix} vide="Aucun : ce rôle ne donne aucun droit" ajouter="Réunir un rôle…"
              op={(v) => changements(inclus, v, (cle) => { const r = disponibles.find((x) => x.cle === cle); return [{ op: 'modifierRoleApplication', role: f.nom, inclure: [cle] }, ...(r ? exporterAuBesoin(r) : [])]; }, (cle) => ({ op: 'modifierRoleApplication', role: f.nom, retirer: [cle] }))} /></div>
            <ul className="lignes">{(f.roles ?? []).map((r: any) => { const limite = [r.reserve, r.portee].filter(Boolean).join(' ; '); return <li key={`${r.module}:${r.nom}`}>{r.catalogue ? r.label : <LienElement element={elementRole(r.module, r.nom)}>{r.label}</LienElement>} <small>{[plusieurs && module(r.module), limite].filter(Boolean).join(' · ')}</small></li>; })}</ul>
          </Partie>
          <Partie id="ouvre" titre="Ce qu'il ouvre" estVide={!f.fonctionnalites?.length} vide="Aucune fonctionnalité.">
            {(f.fonctionnalites ?? []).map((m: any) => <div key={m.module} className="sous-partie">{f.fonctionnalites.length > 1 && <h4>{m.label}</h4>}<ul className="lignes">{m.fonctionnalites.map((x: any) => <li key={x.nom}><LienElement element={{ sorte: 'ouverture', role: f.nom, module: m.module, nom: x.nom }}>{x.label}</LienElement> <small>par {x.roles.map((r: any) => r.label).join(', ')}</small></li>)}</ul></div>)}
          </Partie>
          <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{f.nom}</code>. Il ne se change pas.</p></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}
