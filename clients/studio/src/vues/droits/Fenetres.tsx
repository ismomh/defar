// Fenêtres de la page « Droits » : créer un rôle, donner un accès, changer un nom technique.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Construite } from '../../api/saisies';
import type { Element, Fiche } from '../../api/types';
import { Bouton } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte, lireTexte } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire } from '../../atelier/saisie';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { ACCES, elementAcces, elementRole, exporterAuBesoin, type RoleDisponible } from '../../metier/droits';
import { ChoisirPlusieurs } from '../../metier/ChoisirPlusieurs';
import { reglerRoles, rolesVises, type ReglageDeRole } from '../../metier/plusieurs';
import { proposer } from '../../metier/proposer';
import { nomEnTirets } from '../../metier/noms';
import { fenetre, fermerFenetre } from './commun';

const obligatoire = (v: unknown) => (v ? null : 'Ce champ est obligatoire.');

type NouveauRole = { module: string; label: string; fonctionnalite: string | null; copie: string | null; application: boolean };
/** Un rôle se crée avec ses droits (copiés d'un autre, au besoin) et avec le rôle de l'application qui le donne aux personnes. */
function CreerRole({ module: depart, copie = null }: { module: string; copie?: string | null }) {
  const { data: index } = useIndex();
  const modules = index?.modules ?? [];
  const m = (nom: string) => modules.find((x) => x.nom === nom);
  const nomDe = (v: NouveauRole) => nomEnTirets(v.label, (m(v.module)?.roles ?? []).map((r) => r.nom));
  const nomApplicatif = (v: NouveauRole) => nomEnTirets(v.label, (index?.rolesApplicatifs ?? []).map((r) => r.nom));
  const [source, setSource] = useState<Element | null>(copie ? elementRole(depart, copie) : null);
  const modele = useFiche(source);
  const porteur = (modele.data?.utilisePar ?? []).find((x: any) => x.sorte === 'roleApplicatif');
  const applicatif = useFiche(porteur ? { sorte: 'roleApplicatif', nom: porteur.nom } : null);
  const operations = (v: NouveauRole): Construite => {
    const [role, d] = [nomDe(v), v.copie ? modele.data?.definition : null];
    if (v.copie && !d) return { erreur: 'les droits du rôle à copier ne sont pas encore lus : recommencez' };
    const cle = `${v.module}:${role}`;
    const autres = (applicatif.data?.definition?.includes ?? []).filter((x: string) => x !== `${v.module}:${v.copie}` && !x.startsWith(`${v.module}:`));
    return { operations: [
      { op: 'ajouterRole', module: v.module, role, label: v.label.trim(), ...(d ? { fonctionnalites: d.features ?? [], ...(d.entities ? { entites: d.entities } : {}) } : v.fonctionnalite ? { fonctionnalites: [v.fonctionnalite] } : {}) },
      ...(d?.scope !== undefined ? [{ op: 'definirPortee', module: v.module, role, portee: d.scope }] : []),
      ...(d?.for?.structure ? [{ op: 'conditionnerRole', module: v.module, role, structure: d.for.structure, includeDescendants: d.for.includeDescendants === true }] : []),
      ...Object.keys(d?.settings ?? {}).map((parametre) => ({ op: 'accorderParametre', module: v.module, role, parametre })),
      ...(v.application ? [{ op: 'ajouterRoleApplication', role: nomApplicatif(v), label: v.label.trim(), inclut: [cle, ...(d ? autres : [])] }, { op: 'exporter', module: v.module, genre: 'role', element: role }] : []),
    ] };
  };
  return (
    <Formulaire<NouveauRole> sujet="Nouveau rôle" element={{ sorte: 'droits', module: depart }} bouton="Créer le rôle" fermer={fermerFenetre} depart={{ module: depart, label: '', fonctionnalite: null, copie, application: true }}
      controler={(v) => ({ label: obligatoire(v.label.trim()) })} op={operations} ouvrir={(v) => elementRole(v.module, nomDe(v))}>
      {({ v, poser, erreurs }) => {
        const roles = m(v.module)?.roles ?? [];
        return <>
          <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Demandeur" changer={(label) => poser({ label })} />
          {modules.length > 1 && <ChampChoix label="Module" valeur={v.module} options={modules.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(module) => { setSource(null); poser({ module, fonctionnalite: null, copie: null }); }} />}
          {roles.length > 0 && <ChampChoix label="Mêmes droits que" valeur={v.copie} vide="Aucun rôle : partir de rien" options={roles.map((r) => ({ valeur: r.nom, libelle: r.label }))} changer={(c) => { setSource(c ? elementRole(v.module, c) : null); poser({ copie: c }); }} aide="Ses droits sont copiés, puis se changent à part." />}
          {!v.copie && <ChampChoix label="Ouvre d'abord" valeur={v.fonctionnalite} vide="Rien pour l'instant" options={(m(v.module)?.fonctionnalites ?? []).map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(fonctionnalite) => poser({ fonctionnalite })} aide="Les autres fonctionnalités et l'accès aux objets se règlent sur sa fiche." />}
          <Case label="Le donner aux personnes sous le même nom" valeur={v.application} changer={(application) => poser({ application })} />
          <p className="aide">{v.application ? 'Crée aussi le rôle de l\'application, celui qu\'on donne aux personnes.' : 'Personne n\'aura ces droits tant qu\'un rôle de l\'application ne le réunit pas.'}</p>
        </>;
      }}
    </Formulaire>
  );
}

function CreerRoleApplicatif({ d, depuis }: { d: Fiche; depuis?: { cle: string; label: string } }) {
  const { data: index } = useIndex();
  const disponibles: RoleDisponible[] = d.rolesDisponibles ?? [];
  const nomDe = (label: string) => nomEnTirets(label, (index?.rolesApplicatifs ?? []).map((r) => r.nom));
  if (!disponibles.length) return <p>Un rôle de l'application réunit des rôles de module, et il n'y en a pas encore. Créez-en un d'abord.</p>;
  return (
    <Formulaire sujet="Nouveau rôle de l'application" element={{ sorte: 'droitsApplication' }} bouton="Créer le rôle" fermer={fermerFenetre} depart={{ label: depuis?.label ?? '', premier: depuis?.cle ?? (disponibles.length === 1 ? disponibles[0]!.cle : null as string | null) }}
      controler={(v) => ({ label: obligatoire(v.label.trim()), premier: obligatoire(v.premier) })}
      op={(v) => ({ operations: [{ op: 'ajouterRoleApplication', role: nomDe(v.label), label: v.label.trim(), inclut: [v.premier] }, ...exporterAuBesoin(disponibles.find((r) => r.cle === v.premier)!)] })}
      ouvrir={(v) => ({ sorte: 'roleApplicatif', nom: nomDe(v.label) })}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Agent" changer={(label) => poser({ label })} />
        <ChampChoix label="Premier rôle de module réuni" requis valeur={v.premier} erreur={erreurs.premier} options={disponibles.map((r) => ({ valeur: r.cle, libelle: r.label, detail: r.moduleLabel }))} changer={(premier) => poser({ premier })} aide="Les suivants s'ajoutent sur sa fiche." />
      </>}
    </Formulaire>
  );
}

function DonnerAcces({ f }: { f: Fiche }) {
  const libres = (f.entitesModule ?? []).filter((e: any) => f.definition?.entities?.[e.nom] === undefined).map((e: any) => ({ valeur: e.nom, libelle: e.label }));
  if (!libres.length) return <p>Ce rôle a déjà un accès déclaré sur chaque objet du module.</p>;
  return (
    <Formulaire sujet="Accès à un objet" element={elementRole(f.module, f.nom)} bouton="Donner l'accès" fermer={fermerFenetre} depart={{ entite: libres[0].valeur as string, acces: 'read' }}
      op={(v) => ({ op: 'modifierDroits', module: f.module, role: f.nom, entite: v.entite, acces: v.acces })}
      ouvrir={(v) => elementAcces(f.module!, f.nom!, v.entite)}>
      {({ v, poser }) => <>
        <ChampChoix label="Objet" valeur={v.entite} options={libres} changer={(entite) => poser({ entite })} />
        <ChampChoix label="Accès" valeur={v.acces} options={ACCES} changer={(acces) => poser({ acces })} aide="Les opérations, les fiches visibles et les champs masqués se règlent ensuite." />
      </>}
    </Formulaire>
  );
}

/** Un même droit pour plusieurs rôles : une proposition, une ligne par rôle. */
function ReglerPlusieurs({ d }: { d: Fiche }) {
  type V = { quoi: 'acces' | 'fonctionnalite'; objet: string | null; acces: 'read' | 'write' | 'none'; fonctionnalite: string | null; ouvre: boolean; noms: string[] };
  const objets = (d.entites as any[]).map((e) => ({ valeur: e.entite, libelle: e.label }));
  const fonctionnalites = (d.fonctionnalites.colonnes as any[]).map((c) => ({ valeur: c.nom, libelle: c.label }));
  const reglage = (v: V): ReglageDeRole | null => (v.quoi === 'acces' ? (v.objet ? { quoi: 'acces', objet: v.objet, acces: v.acces } : null) : v.fonctionnalite ? { quoi: 'fonctionnalite', fonctionnalite: v.fonctionnalite, ouvre: v.ouvre } : null);
  return (
    <Formulaire<V> sujet="Réglage de plusieurs rôles" element={{ sorte: 'droits', module: d.module }} fermer={fermerFenetre} bouton="Préparer la proposition"
      depart={{ quoi: objets.length ? 'acces' : 'fonctionnalite', objet: objets[0]?.valeur ?? null, acces: 'read', fonctionnalite: fonctionnalites[0]?.valeur ?? null, ouvre: true, noms: [] }}
      controler={(v) => { const r = reglage(v); return { noms: r && reglerRoles(d, r, v.noms).operations.length ? null : 'Cochez au moins un rôle.' }; }}
      op={() => ({ operations: [] })}
      envoyer={async (v) => { const p = reglerRoles(d, reglage(v)!, v.noms); await proposer(p.demande, p.perimetre, p.operations, { fermer: fermerFenetre }); return true; }}>
      {({ v, poser, erreurs }) => { const r = reglage(v); return <>
        {objets.length > 0 && fonctionnalites.length > 0 && <ChampChoix label="Ce qu'on règle" valeur={v.quoi} options={[{ valeur: 'acces', libelle: 'L\'accès à un objet' }, { valeur: 'fonctionnalite', libelle: 'L\'ouverture d\'une fonctionnalité' }]} changer={(quoi) => poser({ quoi })} />}
        {v.quoi === 'acces' ? <>
          <ChampChoix label="Objet" valeur={v.objet} options={objets} changer={(objet) => poser({ objet })} />
          <ChampChoix label="Accès" valeur={v.acces} options={ACCES} changer={(acces) => poser({ acces })} aide="Les filtres et les exceptions par champ déjà réglés sont gardés." />
        </> : <>
          <ChampChoix label="Fonctionnalité" valeur={v.fonctionnalite} options={fonctionnalites} changer={(fonctionnalite) => poser({ fonctionnalite })} />
          <ChampChoix label="Pour ces rôles" valeur={v.ouvre} options={[{ valeur: true, libelle: 'L\'ouvrir' }, { valeur: false, libelle: 'La fermer' }]} changer={(ouvre) => poser({ ouvre })} />
        </>}
        {r && <ChoisirPlusieurs legende="Rôles" candidats={rolesVises(d, r)} choisis={v.noms} erreur={erreurs.noms} changer={(noms) => poser({ noms })} />}
        <p className="aide">Rien n'est encore écrit : la proposition se relit ligne à ligne.</p>
      </>; }}
    </Formulaire>
  );
}

const MOTIF = { requis: true, motif: '^[a-z][a-z0-9]*(-[a-z0-9]+)*$', messageMotif: 'Un nom technique de rôle s\'écrit en minuscules, mots séparés par des tirets, sans accent (ex. chef-de-service).' };
function Renommer({ role, libelle }: { role: Element; libelle: string }) {
  const [nom, setNom] = useState(role.nom!);
  const [erreur, setErreur] = useState<string | null>(null);
  const voir = () => {
    const lu = nom.trim() === role.nom ? { erreur: 'Donnez un autre nom.' } : lireTexte(nom, MOTIF);
    setErreur(lu.erreur ?? null);
    if (lu.erreur) return;
    fermerFenetre();
    void confirmer({ titre: `Renommer « ${libelle} » en ${lu.valeur} ?`, verbe: 'Renommer', danger: false, element: role, op: { op: 'renommer', module: role.module, genre: 'role', ancien: role.nom, nouveau: lu.valeur }, vers: adresseDe({ ...role, nom: lu.valeur })! });
  };
  return (
    <form className="formulaire" noValidate onSubmit={(e) => { e.preventDefault(); voir(); }}>
      <ChampTexte focus label="Nom technique" requis valeur={nom} erreur={erreur} changer={setNom} aide="Il change partout où il est cité : transitions, écrans, rôles de l'application, jeu d'essai." />
      <div className="gestes"><Bouton type="submit" variante="principal">Voir ce qui change</Bouton><Bouton variante="nu" onPress={fermerFenetre}>Annuler</Bouton></div>
    </form>
  );
}

const TITRES = { role: 'Créer un rôle', roleApplicatif: 'Créer un rôle de l\'application', acces: 'Donner accès à un objet', plusieurs: 'Régler plusieurs rôles', renommer: 'Changer le nom technique' };
export function Fenetres() {
  const o = useMagasin(fenetre);
  const requete = useFiche(o?.sorte === 'roleApplicatif' ? { sorte: 'droitsApplication' } : o?.sorte === 'acces' ? o.role : o?.sorte === 'plusieurs' ? { sorte: 'droits', module: o.module } : null);
  if (!o) return null;
  return (
    <Fenetre titre={TITRES[o.sorte]} fermer={fermerFenetre}>
      {o.sorte === 'role' ? <CreerRole module={o.module} copie={o.copie} /> : o.sorte === 'renommer' ? <Renommer role={o.role} libelle={o.libelle} /> : <SelonFiche frais requete={requete}>{(f) => (o.sorte === 'acces' ? <DonnerAcces f={f} /> : o.sorte === 'plusieurs' ? <ReglerPlusieurs d={f} /> : <CreerRoleApplicatif d={f} depuis={o.sorte === 'roleApplicatif' ? o.depuis : undefined} />)}</SelonFiche>}
    </Fenetre>
  );
}
