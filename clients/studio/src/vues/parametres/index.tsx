// « Paramètres » : les valeurs que l'application laisse régler en service (docs/conception-parametres.md). La fiche dit le
// type, le défaut, les limites et qui peut changer la valeur.
import { useIndex, useFiche } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Ligne, LienBouton, pluriel, Silhouette, Vide, type Action } from '../../atelier/base';
import { ChampChoix, ChampTexte, lireTexte } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, Propriete } from '../../atelier/saisie';
import { Panneau } from '../../cadre/Panneau';
import { useRoute } from '../../cadre/route';
import { Fiche, ListeEtFiche, Partie, SelonFiche, type GroupeListe } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { changements } from '../../metier/droits';
import { useActionAssistant, useLibelleModule, UtilisePar } from '../../metier/Liens';
import { nomDeChamp } from '../../metier/noms';
import { fenetre } from './commun';

const TYPES = [['integer', 'Nombre entier'], ['decimal', 'Nombre décimal'], ['amount', 'Montant'], ['boolean', 'Oui ou non'], ['date', 'Date']].map(([valeur, libelle]) => ({ valeur, libelle: libelle! }));
const OUI_NON = [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }];
const numerique = (t?: string) => ['integer', 'decimal', 'amount'].includes(t ?? '');
const listeDuModule = (module: string) => `#/modele/parametres/${module}`;

function Reglages({ p }: { p: TypeFiche }) {
  const def = p.definition ?? {};
  const op = (cle: string) => (v: unknown) => ({ op: 'modifierParametre', module: p.module, parametre: p.nom, changements: { [cle]: v } });
  const type = def.type === 'enum' ? `Liste : ${(p.valeursListe ?? []).map((x: any) => x.label).join(', ')}` : TYPES.find((t) => t.valeur === def.type)?.libelle ?? def.type;
  const defaut = { label: 'Valeur par défaut', valeur: def.default, op: op('default') };
  return (
    <div>
      <Ligne label="Type"><p>{type}</p></Ligne>
      {def.type === 'boolean' ? <Propriete {...defaut} type="choix" options={OUI_NON} /> : def.type === 'enum' ? <Propriete {...defaut} type="choix" options={(p.valeursListe ?? []).map((x: any) => ({ valeur: x.code, libelle: x.label }))} /> : <Propriete {...defaut} requis type={def.type === 'date' ? 'date' : 'nombre'} />}
      {numerique(def.type) && <><Propriete label="Minimum" type="nombre" valeur={def.min} op={op('min')} invite="Sans limite" /><Propriete label="Maximum" type="nombre" valeur={def.max} op={op('max')} invite="Sans limite" /><Propriete label="Unité affichée" valeur={def.unit} op={op('unit')} invite="Ex. jours" /></>}
    </div>
  );
}

function QuiModifie({ p }: { p: TypeFiche }) {
  const actuels = (p.modifiablePar ?? []).map((r: any) => r.role);
  const droit = (nom: string) => (role: string) => ({ op: nom, module: p.module, role, parametre: p.nom });
  return p.rolesModule?.length
    ? <Propriete label="Rôles" type="etiquettes" valeur={actuels} options={p.rolesModule.map((r: any) => ({ valeur: r.nom, libelle: r.label }))} vide="Aucun : la valeur reste celle par défaut" op={(v) => changements(actuels, v, droit('accorderParametre'), droit('retirerParametre'))} />
    : <p className="aide">Ce module n'a pas encore de rôle. <a href={`#/modele/droits/${p.module}`}>Ouvrir ses droits</a></p>;
}

const lecture = (p: TypeFiche) => (p.lectures ? `Lu par ${pluriel(p.lectures, 'expression')}` : 'Aucune règle ne le lit encore.');
function useActions() {
  const assistant = useActionAssistant();
  return (p: TypeFiche, element: Element): (Action | null)[] => [assistant(element, `Paramètre ${p.label}`), { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer le paramètre « ${p.label} » ?`, element, op: { op: 'supprimerParametre', module: p.module, parametre: p.nom }, vers: listeDuModule(p.module!) }) }];
}

function FicheParametre({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const actions = useActions();
  return (
    <SelonFiche requete={requete} retour="#/modele/parametres">{(p) => {
      const op = (cle: string) => (v: unknown) => ({ op: 'modifierParametre', module: p.module, parametre: p.nom, changements: { [cle]: v } });
      const usages = p.utilisePar ?? [];
      return (
        <Fiche element={element} nom={p.label!} sorte={`Paramètre · ${module(p.module)}`} liste={{ href: listeDuModule(p.module!), libelle: 'Paramètres' }} actions={actions(p, element)}
          titre={<Propriete seul type="titre" label="Nom du paramètre" valeur={p.label} requis op={op('label')} />}
          phrase={<Propriete seul type="zone" label="Description" valeur={p.definition?.description} invite="Dire à quoi sert cette valeur" op={op('description')} />}>
          <Partie id="valeur" titre="Valeur"><Reglages p={p} /></Partie>
          <Partie id="qui" titre="Qui peut le modifier" compte={p.modifiablePar?.length ?? 0}><QuiModifie p={p} /></Partie>
          <Partie id="utilise" titre="Utilisé par" compte={usages.length} estVide={!usages.length} vide={lecture(p)}><UtilisePar lignes={usages} module={p.module} sujet={{ sorte: 'Paramètre', titre: p.label! }} /></Partie>
          <Partie id="reglages" titre="Réglages"><p className="aide">Nom technique : <code>{p.nom}</code>. Une seule valeur vaut pour toute l'application, et prend effet dès qu'elle est changée.</p></Partie>
        </Fiche>
      );
    }}</SelonFiche>
  );
}

export function PanneauParametre({ element }: { element: Element }) {
  const requete = useFiche(element);
  const actions = useActions();
  return <SelonFiche requete={requete}>{(p) => <Panneau sorte="Paramètre" titre={p.label!} element={element} actions={actions(p, element)}>{p.definition?.description && <p>{p.definition.description}</p>}<Reglages p={p} /><div><QuiModifie p={p} /></div><p className="aide">{lecture(p)}</p></Panneau>}</SelonFiche>;
}

function ParametresDuModule({ element }: { element: Element }) {
  const { data: index } = useIndex();
  const requete = useFiche(element);
  const module = element.module!;
  const l = index?.modules.find((m) => m.nom === module)?.parametres ?? [];
  return (
    <SelonFiche requete={requete} retour="#/modele/parametres">{(f) => (
      <Fiche element={element} nom={f.label!} sorte="Paramètres du module" titre={f.label} liste={{ href: '#/modele/parametres', libelle: 'Paramètres' }}>
        <Partie id="liste" titre="Paramètres" compte={l.length} estVide={!l.length} vide="Aucun : les seuils et les délais restent écrits dans les règles." ajouter={{ libelle: 'Ajouter un paramètre', faire: () => fenetre.poser({ module }) }}>
          <ul className="lignes">{l.map((p) => <li key={p.nom}><a href={`#/modele/parametres/${module}/${p.nom}`}>{p.label}</a></li>)}</ul>
        </Partie>
      </Fiche>
    )}</SelonFiche>
  );
}

function Creer({ module: depart }: { module: string }) {
  const { data: index } = useIndex();
  const fermer = () => fenetre.poser(null);
  return (
    <Fenetre titre="Ajouter un paramètre" fermer={fermer}><FormulaireParametre depart={depart} modules={index?.modules ?? []} fermer={fermer} /></Fenetre>
  );
}
type Saisie = { label: string; type: string; defaut: any; min: string; max: string };
function FormulaireParametre({ depart: module, modules, fermer }: { depart: string; modules: { nom: string; label: string; parametres?: { nom: string }[] }[]; fermer: () => void }) {
  const requete = useFiche({ sorte: 'module', module });
  const nomDe = (label: string) => nomDeChamp(label, (modules.find((m) => m.nom === module)?.parametres ?? []).map((p) => p.nom));
  const nombre = (t: string) => lireTexte(t, { type: 'nombre', requis: true });
  const controler = (v: Saisie) => {
    const e: Record<string, string | null | undefined> = { label: v.label.trim() ? null : 'Ce champ est obligatoire.' };
    if (numerique(v.type)) {
      for (const k of ['defaut', 'min', 'max'] as const) e[k] = nombre(String(v[k] ?? '')).erreur;
      if (!e.min && !e.max && nombre(v.min).valeur > nombre(v.max).valeur) e.max = 'Le maximum est plus petit que le minimum.';
      else if (!e.min && !e.max && !e.defaut && (nombre(v.defaut).valeur < nombre(v.min).valeur || nombre(v.defaut).valeur > nombre(v.max).valeur)) e.defaut = 'La valeur par défaut est hors des limites.';
    } else if (v.defaut === '' || v.defaut === null) e.defaut = 'Ce champ est obligatoire.';
    return e;
  };
  return (
    <SelonFiche requete={requete}>{(f) => {
      const listes = new Map<string, any>((f.enumerations ?? []).map((l: any) => [`liste:${l.nom}`, l]));
      const definition = (v: Saisie) => {
        const type = listes.has(v.type) ? { type: 'enum', enum: listes.get(v.type).nom } : { type: v.type };
        return { label: v.label.trim(), ...type, ...(numerique(v.type) ? { min: nombre(v.min).valeur, max: nombre(v.max).valeur, default: nombre(v.defaut).valeur } : { default: v.defaut }) };
      };
      return (
        <Formulaire<Saisie> sujet="Nouveau paramètre" element={{ sorte: 'module', module }} bouton="Ajouter le paramètre" fermer={fermer} depart={{ label: '', type: 'integer', defaut: '', min: '', max: '' }} controler={controler}
          op={(v) => ({ op: 'ajouterParametre', module, parametre: nomDe(v.label), definition: definition(v) })}
          ouvrir={(v) => ({ sorte: 'parametre', module, nom: nomDe(v.label) })}>
          {({ v, poser, erreurs }) => <>
            {modules.length > 1 && <ChampChoix label="Module" valeur={module} options={modules.map((m) => ({ valeur: m.nom, libelle: m.label }))} changer={(m) => fenetre.poser({ module: m })} />}
            <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Délai de validation" changer={(label) => poser({ label })} />
            <ChampChoix label="Type" valeur={v.type} options={[...TYPES, ...[...listes].map(([valeur, l]) => ({ valeur, libelle: `Liste : ${l.label}` }))]} changer={(type) => poser({ type, defaut: type === 'boolean' ? false : listes.has(type) ? null : '' })} />
            {v.type === 'boolean' ? <ChampChoix label="Valeur par défaut" valeur={v.defaut} options={OUI_NON} changer={(defaut) => poser({ defaut })} />
              : listes.has(v.type) ? <DefautDeListe element={{ sorte: 'enumeration', module, nom: listes.get(v.type).nom }} valeur={v.defaut} erreur={erreurs.defaut} changer={(defaut) => poser({ defaut })} />
                : <ChampTexte key={v.type} label="Valeur par défaut" requis type={v.type === 'date' ? 'date' : 'nombre'} valeur={v.defaut} erreur={erreurs.defaut} changer={(defaut) => poser({ defaut })} />}
            {numerique(v.type) && <div className="champs-cote"><ChampTexte label="Minimum" requis type="nombre" valeur={v.min} erreur={erreurs.min} changer={(min) => poser({ min })} /><ChampTexte label="Maximum" requis type="nombre" valeur={v.max} erreur={erreurs.max} changer={(max) => poser({ max })} /></div>}
          </>}
        </Formulaire>
      );
    }}</SelonFiche>
  );
}
function DefautDeListe({ element, valeur, erreur, changer }: { element: Element; valeur: any; erreur?: string; changer: (v: any) => void }) {
  const { data } = useFiche(element);
  return <ChampChoix label="Valeur par défaut" requis valeur={valeur} erreur={erreur} options={(data?.valeurs ?? []).map((x: any) => ({ valeur: x.code, libelle: x.label }))} changer={changer} />;
}

export default function Parametres() {
  const r = useRoute();
  const o = useMagasin(fenetre);
  const { data: index } = useIndex();
  const e = r.element;
  if (!index) return <div className="page"><Silhouette annonce="Lecture des paramètres…" /></div>;
  const module = e?.module ?? index.modules[0]?.nom;
  if (!module) return <div className="page"><Vide titre="Ce projet n'a pas encore de module" action={<LienBouton href="#/modele/application">Créer un module</LienBouton>} /></div>;
  const avec = index.modules.filter((m) => m.parametres?.length || m.nom === e?.module);
  const groupes: GroupeListe[] = avec.map((m) => ({ cle: m.nom, titre: m.label, lien: listeDuModule(m.nom), lignes: (m.parametres ?? []).map((p) => ({ element: { sorte: 'parametre', module: m.nom, nom: p.nom }, titre: p.label })) }));
  return (
    <>
      <ListeEtFiche titre="Paramètres" groupes={groupes} actif={e} ajouter={{ libelle: 'Ajouter un paramètre', faire: () => fenetre.poser({ module }) }}
        vide={<Vide titre="Aucun paramètre"><p>Un seuil, un délai, un plafond : ce que l'application laisse changer sans être refaite.</p></Vide>}>
        {r.invalide ? <Vide titre="Cette adresse ne désigne aucun paramètre"><p>Choisissez-en un dans la liste.</p></Vide>
          : !e ? <Vide titre="Choisissez un paramètre"><p>Sa fiche s'ouvre ici : sa valeur par défaut, ses limites et qui peut le modifier.</p></Vide>
            : e.sorte === 'parametre' ? <FicheParametre key={`${e.module}:${e.nom}`} element={e} /> : <ParametresDuModule key={module} element={{ sorte: 'module', module }} />}
      </ListeEtFiche>
      {o && <Creer key={o.module} module={o.module} />}
    </>
  );
}
