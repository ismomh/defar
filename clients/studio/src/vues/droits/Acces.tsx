// Accès d'un rôle à un objet, et ce qui ouvre une fonctionnalité à un rôle de l'application : les panneaux qu'ouvrent les
// cases des matrices. Chacun explique la réponse, puis permet de la changer.
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element, Operation } from '../../api/types';
import { Bouton, BoutonIcone, Ligne, Replie } from '../../atelier/base';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { adresseDePage, parentDe, route } from '../../cadre/route';
import { Partie, SelonFiche } from '../../gabarits';
import { LienCondition } from '../../metier/condition/LienCondition';
import { LienElement, useLibelleModule } from '../../metier/Liens';
import { ACCES, ACCES_CHAMP, accesEcrit, AIDE_MODIFICATIONS, elementRole, optionsFiltre, reunir, type RoleDisponible } from '../../metier/droits';

export function PanneauAcces({ element }: { element: Element }) {
  const role = parentDe(element)!;
  const requete = useFiche(role);
  const fermee = useLecture();
  const entite = element.nom!;
  return (
    <SelonFiche requete={requete}>{(f) => {
      const e = (f.entitesModule ?? []).find((x: any) => x.nom === entite);
      if (!e) return <Panneau sorte={`Accès de « ${f.label} »`} titre={entite} element={element}><p>Cet objet n'existe pas, ou n'existe plus, dans ce module.</p></Panneau>;
      const base = { module: f.module, role: f.nom, entite };
      const d = accesEcrit(f.definition?.entities?.[entite]);
      const op = (faire: (v: any) => Record<string, unknown>) => (v: any) => ({ op: 'modifierDroits', ...base, ...faire(v) });
      const lit = ['read', 'write'].includes(d?.access);
      const exceptions = Object.entries(d?.attributes ?? {});
      const libelleChamp = (nom: string) => (e.membres ?? []).find((m: any) => m.nom === nom)?.label ?? nom;
      const retirer = () => void confirmer({ titre: `Retirer l'accès de « ${f.label} » à « ${e.label} » ?`, verbe: 'Retirer', sansUtilise: true, element: role, op: { op: 'retirerDroits', ...base }, vers: adresseDePage(route.lire()) });
      return (
        <Panneau sorte={`Accès de « ${f.label} »`} titre={e.label} element={element} actions={[lit && { libelle: 'Expliquer pour une personne', icone: 'info', href: adresseDe({ sorte: 'explication', role: `${f.module}:${f.nom}`, objet: `${f.module}:${entite}` })! }, d && { libelle: 'Retirer cet accès…', icone: 'corbeille', danger: true, faire: retirer }]}>
          <p>{!d ? 'Ce rôle n\'a aucun droit déclaré sur cet objet.' : d.access === 'none' ? 'Ce rôle n\'y accède pas : c\'est écrit.' : `Par ce rôle, on peut ${d.access === 'write' ? 'consulter et modifier' : 'consulter'} ${d.filter ? 'une partie des fiches' : 'les fiches'}${f.portee ? `, dans la limite de sa portée (${f.portee.toLowerCase()})` : ''}.`}</p>
          <div>
            <Propriete label="Accès" type="choix" valeur={d?.access ?? null} options={ACCES} op={op((acces) => ({ acces }))} />
            {d?.access === 'write' && <>
              <Propriete label="Créer" type="bascule" valeur={d.create !== false} op={op((creation) => ({ creation }))} />
              <Propriete label="Modifier" type="bascule" valeur={d.update !== false} op={op((modification) => ({ modification }))} />
              <Propriete label="Supprimer" type="bascule" valeur={d.delete !== false} op={op((suppression) => ({ suppression }))} />
            </>}
            {lit && <Propriete label="Fiches visibles" type="choix" valeur={d.filter ?? null} vide="Toutes" options={optionsFiltre(f.reglesFiltre, entite, d.filter)} op={op((filtre) => ({ filtre }))} />}
            {lit && <LienCondition module={f.module!} usage="filter" entite={entite} element={role} actuelle={d.filter} si={`« ${f.label} » voit les fiches dont`} oui="La fiche est visible" sujet={`les fiches que voit « ${f.label} »`} suite={(r) => ({ op: 'modifierDroits', ...base, filtre: { rule: r.nom } }) as Operation} />}
            {e.suivie && lit && <Propriete label="Lit les modifications" type="bascule" valeur={d.history === true} op={op((modifications) => ({ modifications }))} aide={AIDE_MODIFICATIONS} />}
          </div>
          {lit && e.membres?.length > 0 && <Replie titre="Exceptions par champ" ouvert={exceptions.length > 0} resume={exceptions.length ? exceptions.map(([n]) => libelleChamp(n)).join(', ') : 'aucune'}>
            <div>{e.membres.map((m: any) => <Propriete key={m.nom} label={m.label} type="choix" valeur={d.attributes?.[m.nom] ?? null} vide="Comme l'objet" options={ACCES_CHAMP} op={op((v) => ({ attributs: { [m.nom]: v } }))} />)}</div>
          </Replie>}
          {!d && !fermee && <p className="aide">Choisissez un accès : le reste se règle ensuite ici.</p>}
          <Ligne label="Rôle"><p><a href={adresseDe(role)!}>{f.label}</a></p></Ligne>
        </Panneau>
      );
    }}</SelonFiche>
  );
}

/** Pourquoi un rôle de l'application ouvre, ou non, une fonctionnalité ; et de quoi le changer. */
export function PanneauOuverture({ element }: { element: Element }) {
  const role = parentDe(element)!;
  const requete = useFiche(role);
  const { data: index } = useIndex();
  const local = index?.modules.find((m) => m.nom === element.module);
  const droits = useFiche(local ? { sorte: 'droits', module: element.module } : null);
  const { occupe, saisir } = useSaisie(role);
  const fermee = useLecture();
  const module = useLibelleModule();
  return (
    <SelonFiche requete={requete}>{(f) => {
      const m = f.fonctionnalites?.find((x: any) => x.module === element.module);
      const ouverte = m?.fonctionnalites.find((x: any) => x.nom === element.nom);
      const label = ouverte?.label ?? local?.fonctionnalites?.find((x) => x.nom === element.nom)?.label ?? element.nom!;
      const par: any[] = ouverte?.roles ?? [];
      const details = new Map<string, any>((f.roles ?? []).filter((r: any) => r.module === element.module).map((r: any) => [r.nom, r]));
      const inclus: string[] = f.definition?.includes ?? [];
      const rang = droits.data?.fonctionnalites.colonnes.findIndex((c: any) => c.nom === element.nom) ?? -1;
      const possibles: RoleDisponible[] = rang < 0 ? [] : (f.rolesDisponibles ?? []).filter((r: RoleDisponible) => r.module === element.module && !inclus.includes(r.cle) && droits.data!.fonctionnalites.lignes.find((l: any) => l.role === r.nom)?.cases[rang]?.apres);
      const autres = (r: any) => (m?.fonctionnalites ?? []).filter((x: any) => x.nom !== element.nom && x.roles.every((y: any) => y.nom === r.nom)).map((x: any) => x.label);
      const retirer = (r: any) => {
        const perdues = autres(r);
        void confirmer({ titre: `Retirer « ${r.label} » de « ${f.label} » ?`, verbe: 'Retirer', sansUtilise: true, note: perdues.length > 0 && <p>Ce rôle de module est aussi le seul à lui ouvrir : {perdues.join(', ')}.</p>, element: role, op: { op: 'modifierRoleApplication', role: f.nom, retirer: [`${element.module}:${r.nom}`] } });
      };
      return (
        <Panneau sorte={`Rôle « ${f.label} »`} titre={label} element={element} actions={[{ libelle: 'Expliquer un droit pour une personne', icone: 'info', href: adresseDe({ sorte: 'explication' })! }]}>
          <p>{par.length ? <><strong>Oui.</strong> « {f.label} » ouvre cette fonctionnalité.</> : <><strong>Non.</strong> Aucun rôle de module réuni par « {f.label} » n'ouvre cette fonctionnalité.</>}</p>
          {par.length > 0 && <Partie id="par" titre="Par" compte={par.length}>
            <ul className="lignes">{par.map((r) => { const x = details.get(r.nom); const limite = [x?.reserve, x?.portee].filter(Boolean).join(' ; '); return <li key={r.nom} className="ligne-regle"><div><p>{local ? <LienElement element={elementRole(element.module, r.nom)}>{r.label}</LienElement> : r.label}</p>{limite && <p className="aide">{limite.charAt(0).toUpperCase() + limite.slice(1)}</p>}</div>{!fermee && <BoutonIcone petit nom={`Retirer « ${r.label} »`} icone="corbeille" isDisabled={occupe} onPress={() => retirer(r)} />}</li>; })}</ul>
          </Partie>}
          {!par.length && <Partie id="donner" titre="Pour l'ouvrir" compte={possibles.length}>
            {possibles.length > 0 && <><p className="aide">Réunir un de ces rôles de module, avec tout ce qu'il donne :</p><ul className="lignes">{possibles.map((r) => <li key={r.cle} className="ligne-regle"><div><p><LienElement element={elementRole(r.module, r.nom)}>{r.label}</LienElement></p></div>{!fermee && <Bouton petit isDisabled={occupe} onPress={() => void saisir({ operations: reunir(f.nom!, r) })}>Réunir</Bouton>}</li>)}</ul></>}
            {local ? <p>{possibles.length ? 'Ou ouvrez-la' : 'Aucun rôle du module ne l\'ouvre encore : ouvrez-la'} à un autre rôle dans les <a href={adresseDe({ sorte: 'droits', module: element.module })!}>droits du module {module(element.module)}</a>.</p> : <p>Elle appartient à un module du catalogue : réunissez un de ses rôles sur <a href={adresseDe(role)!}>la fiche de ce rôle</a>.</p>}
          </Partie>}
          <p><a href={adresseDe(role)!}>Tout ce qu'ouvre « {f.label} »</a></p>
        </Panneau>
      );
    }}</SelonFiche>
  );
}
