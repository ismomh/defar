// Créations de la page des cycles : le minimum, le reste se règle ensuite dans le panneau ou sur la fiche.
import { useRef, useState } from 'react';
import { adresseDe, avecVue } from '../../../../../src/studio/adresses.js';
import { ficheConnue, useFiche, useIndex, useProjet } from '../../api/requetes';
import type { Element, Fiche, Operation } from '../../api/types';
import { Alerte, Silhouette } from '../../atelier/base';
import { Case, ChampChoix, ChampEtiquettes, ChampTexte, ChoixPhrases } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { aller, ouvrirPanneau } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { approbateurChoisi, base, circuitsDe, ecransPourUnBouton, elementDuCycle, libelleEtat, liste, optionsApprobateursPlus, optionsEtats, optionsRoles, poserLeBouton, titresDEcrans, transitionsDe } from '../../metier/cycles';
import { nomDeChamp, nomDObjet, nomEnTirets, valeursDuTexte } from '../../metier/noms';
import { useModeles } from '../../metier/modelesDeCycle';
import { adresseGenerer } from '../objets/Invitation';
import { fenetre, fermerFenetre } from './commun';
import { GarderCommeModele } from './Modeles';
import { Prevenir } from './Prevenir';

const requis = (v: string) => (v.trim() ? null : 'Ce champ est obligatoire.');
/** Ouvre ce qui vient d'être créé, une fois la fenêtre fermée. */
const montrer = (e: Element) => requestAnimationFrame(() => ouvrirPanneau(e));

// ---- Cycle --------------------------------------------------------------------------------------------------------

const NOUVELLE = '@nouvelle';
/** Un cycle suit l'état d'un objet : une de ses listes de valeurs, ou de nouveaux états écrits ici. */
export function CreerCycle({ module: depart, entite, fonctionnalite }: { module: string; entite?: string; fonctionnalite?: string }) {
  const { data: index } = useIndex();
  const [module, setModule] = useState(depart);
  const [voulu, setObjet] = useState<string | null>(entite ?? null);
  const m = index?.modules.find((x) => x.nom === module);
  const objets = m?.entites ?? [];
  // Un seul objet : il est déjà choisi.
  const objet = voulu ?? (objets.length === 1 ? objets[0]!.nom : null);
  const requete = useFiche(objet ? { sorte: 'entite', module, nom: objet } : null);
  const application = useFiche({ sorte: 'application' });
  if (!index || !application.data) return <Silhouette lignes={3} annonce="Lecture du projet…" />;
  if (!objets.length) return <p>Ce module n'a pas encore d'objet. Créez-le d'abord sur la page <a href={`#/modele/objets/${module}`} onClick={fermerFenetre}>Objets gérés</a> : un cycle de vie suit les états d'un objet.</p>;
  return (
    <>
      <div className="formulaire-champs">
        {index.modules.length > 1 && <ChampChoix label="Module" valeur={module} options={index.modules.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(x) => { setModule(x); setObjet(null); }} />}
        <ChampChoix label="Objet qui suit ce cycle" valeur={objet} options={objets.map((o) => ({ valeur: o.nom, libelle: o.label }))} changer={setObjet} focus={!objet} />
      </div>
      {objet && <PartirDUnModele module={module} objet={objet} />}
      {objet && <SelonFiche key={`${module}:${objet}`} frais requete={requete}>{(f) => <FormulaireCycle f={f} application={application.data!} dans={module === depart ? fonctionnalite : undefined} />}</SelonFiche>}
    </>
  );
}

/** Les modèles d'abord : la page « Générer » montre le cycle et ses rôles avant d'écrire. */
function PartirDUnModele({ module, objet }: { module: string; objet: string }) {
  const { data } = useModeles();
  if (!data?.modeles.length) return null;
  return (
    <section className="partir-modele"><h3>Partir d'un modèle</h3>
      <ul>{data.modeles.map((m) => <li key={m.nom}><a href={adresseGenerer(module, objet, { modele: m.nom, sansEcrans: true })} onClick={fermerFenetre} title={m.definition.description}>{m.definition.label}</a></li>)}</ul>
      <h3>Ou l'écrire soi-même</h3>
    </section>
  );
}

function FormulaireCycle({ f, application, dans }: { f: Fiche; application: Fiche; dans?: string }) {
  const { data: index } = useIndex();
  const { data: projet } = useProjet();
  const module = f.module as string;
  const fonctionnalites = index?.modules.find((m) => m.nom === module)?.fonctionnalites ?? [];
  const libres = fonctionnalites.filter((x) => !x.cycles?.length);
  const listes: any[] = f.listes ?? [];
  const etats = Object.entries<any>(f.definition?.attributes ?? {}).filter(([, a]) => a.type === 'enum' && typeof a.enum === 'string' && !a.enum.includes(':'))
    .map(([nom, a]) => ({ nom, label: f.attributs.find((x: any) => x.nom === nom)?.label ?? nom, valeurs: listes.find((l) => l.nom === a.enum)?.valeurs ?? [] })).filter((x) => x.valeurs.length);
  // Le type « cycle de vie » vient d'un module du catalogue : ce qui manque s'ajoute dans la même saisie.
  const fournisseur = application.catalogue?.find((c: any) => c.types.includes('elementTypes.workflow'));
  const actif = projet?.vues?.cycles !== false;
  const declare = application.modules?.find((m: any) => m.nom === module)?.utilise?.find((u: any) => u.module === fournisseur?.nom)?.elements?.includes('elementTypes.workflow');
  const preparer = (): Operation[] => {
    if (!fournisseur || declare) return [];
    const version = fournisseur.version ? { version: fournisseur.version } : {};
    return [actif ? { op: 'ajouterDependance', module, dependance: fournisseur.nom, utilise: ['elementTypes.workflow'], ...version } : { op: 'activerCapacite', capacite: fournisseur.nom, module, ...version }];
  };
  type V = { etat: string; valeurs: string; fonctionnalite: string | null; nomFonctionnalite: string; bouton: string; label: string };
  /** Les états du cycle à créer : le premier est le départ, le premier bouton mène au deuxième. */
  const etatsDe = (v: V): { code: string; label: string }[] => (etats.find((e) => e.nom === v.etat)?.valeurs ?? valeursDuTexte(v.valeurs)).map((x: any) => ({ code: x.code, label: x.label ?? x.code }));
  const nomDe = (v: V) => (v.fonctionnalite === NOUVELLE ? nomEnTirets(v.nomFonctionnalite || f.label!, fonctionnalites.map((x) => x.nom)) : v.fonctionnalite!);
  if (!actif && !fournisseur) return <Alerte ton="attention" titre="Les cycles de vie ne sont pas activés"><p>Activez-les sur la page <a href="#/modele/application?onglet=capacites" onClick={fermerFenetre}>Application</a>.</p></Alerte>;
  return (
    <Formulaire<V> sujet="Nouveau cycle de vie" element={{ sorte: 'module', module }} bouton="Créer le cycle" fermer={fermerFenetre}
      depart={{ etat: etats[0]?.nom ?? NOUVELLE, valeurs: '', fonctionnalite: dans ?? (libres.length ? null : NOUVELLE), nomFonctionnalite: '', bouton: '', label: '' }}
      controler={(v) => ({ valeurs: v.etat === NOUVELLE && valeursDuTexte(v.valeurs).length < 2 ? 'Écrivez au moins deux états, un par ligne.' : null, fonctionnalite: v.fonctionnalite ? null : 'Choisissez la fonctionnalité qui le porte.', bouton: requis(v.bouton) })}
      op={(v) => {
        const fonctionnalite = nomDe(v);
        const choisi = etats.find((e) => e.nom === v.etat);
        const suite = etatsDe(v);
        const enumeration = nomDObjet(`État ${f.label}`, listes.map((l) => l.nom));
        const attributEtat = choisi?.nom ?? nomDeChamp('État', [...Object.keys(f.definition?.attributes ?? {}), ...Object.keys(f.definition?.relations ?? {})]);
        return { operations: [
          ...preparer(),
          ...(v.fonctionnalite === NOUVELLE ? [{ op: 'ajouterFonctionnalite', module, fonctionnalite, label: v.nomFonctionnalite.trim() || f.label }] : []),
          ...(choisi ? [] : [
            { op: 'ajouterEnumeration', module, enumeration, label: `État : ${f.label}`, valeurs: suite },
            { op: 'ajouterAttribut', module, entite: f.nom, attribut: attributEtat, definition: { type: 'enum', enum: enumeration, label: 'État', default: suite[0].code, readOnly: true } },
          ]),
          { op: 'ajouterWorkflow', module, fonctionnalite, entite: f.nom, attributEtat, initial: suite[0].code, label: v.label.trim() || `Cycle de vie : ${f.label}` },
          { op: 'ajouterTransition', module, fonctionnalite, transition: { id: nomEnTirets(v.bouton), label: v.bouton.trim(), from: suite[0].code, to: (suite[1] ?? suite[0]).code } },
        ] };
      }}
      apres={(v) => { const e = { sorte: 'cycle', module, fonctionnalite: nomDe(v), nom: 'workflow' }; requestAnimationFrame(() => aller(avecVue(adresseDe(e)!, matchMedia('(max-width: 720px)').matches ? null : 'schema') as string)); }}>
      {({ v, poser, erreurs }) => {
        const [de, vers] = etatsDe(v);
        return (
        <>
          {etats.length > 0 && <ChoixPhrases label="Ses états" valeur={v.etat} changer={(etat) => poser({ etat })} options={[...etats.map((e) => ({ valeur: e.nom, phrase: <>Ceux de « {e.label} » : {e.valeurs.map((x: any) => x.label ?? x.code).join(', ')}</> })), { valeur: NOUVELLE, phrase: 'De nouveaux états, écrits ici' }]} />}
          {v.etat === NOUVELLE && <ChampTexte label="États, un par ligne" type="zone" requis valeur={v.valeurs} erreur={erreurs.valeurs} invite={'Brouillon\nSoumise\nValidée\nRefusée'} changer={(valeurs) => poser({ valeurs })} aide="Le premier est l'état de départ. Les autres s'ajoutent ou se précisent ensuite." />}
          <ChampTexte label="Premier bouton" requis valeur={v.bouton} erreur={erreurs.bouton} invite="Soumettre" changer={(bouton) => poser({ bouton })} aide={de && vers ? `Il fait passer la fiche de « ${de.label} » à « ${vers.label} ». Les autres s'ajoutent ensuite.` : 'Il fait passer la fiche du premier état au deuxième. Les autres s\'ajoutent ensuite.'} />
          <ChampChoix label="Fonctionnalité qui le porte" requis valeur={v.fonctionnalite} erreur={erreurs.fonctionnalite} options={[...libres.map((x) => ({ valeur: x.nom, libelle: x.label })), { valeur: NOUVELLE, libelle: 'Nouvelle fonctionnalité…' }]} changer={(fonctionnalite) => poser({ fonctionnalite })} aide="Une fonctionnalité regroupe les écrans et les droits d'un même travail ; elle porte un cycle au plus." />
          {v.fonctionnalite === NOUVELLE && <ChampTexte label="Nom de la fonctionnalité" valeur={v.nomFonctionnalite} invite={f.label} changer={(nomFonctionnalite) => poser({ nomFonctionnalite })} />}
          <ChampTexte label="Nom du cycle" valeur={v.label} invite={`Cycle de vie : ${f.label}`} changer={(label) => poser({ label })} aide="Laissez vide si la proposition convient." />
          {!actif && <p className="aide">Les cycles de vie seront activés dans ce projet, avec le module « {fournisseur.label} » du catalogue.</p>}
        </>
        );
      }}
    </Formulaire>
  );
}

// ---- État ---------------------------------------------------------------------------------------------------------

function CreerEtat({ f, element }: { f: Fiche; element: Element }) {
  return (
    <Formulaire sujet="Nouvel état" element={element} depart={{ label: '', final: false, modifiable: false }} bouton="Ajouter l'état" fermer={fermerFenetre} enchainer="Ajouter et continuer"
      controler={(v) => ({ label: requis(v.label) })}
      op={(v) => (fiche) => ({ op: 'ajouterEtat', ...base(f), ...valeursDuTexte(v.label, ((fiche ?? f).etats ?? []).map((e: any) => e.code))[0], final: v.final, modifiable: v.modifiable })}>
      {({ v, poser, erreurs }) => (
        <>
          <ChampTexte label="Nom de l'état" requis valeur={v.label} erreur={erreurs.label} invite="Validée" changer={(label) => poser({ label })} />
          <Case label="Le cycle s'arrête là" valeur={v.final} changer={(final) => poser({ final })} />
          <Case label="La fiche reste modifiable dans cet état" valeur={v.modifiable} changer={(modifiable) => poser({ modifiable })} />
        </>
      )}
    </Formulaire>
  );
}

// ---- Transition ---------------------------------------------------------------------------------------------------

/** Un bouton que personne ne voit ne sert à rien : on le pose avec la transition, sauf si l'analyste n'en veut pas. */
export const boutonSurEcrans = (f: Fiche, voulu: boolean, t: { id: string; label: string }): Operation[] => (voulu ? poserLeBouton(f, ecransPourUnBouton(f), t) : []);
export function BoutonSurEcrans({ f, valeur, changer }: { f: Fiche; valeur: boolean; changer: (v: boolean) => void }) {
  const ecrans = ecransPourUnBouton(f);
  return ecrans.length ? <Case label={`Mettre son bouton sur ${titresDEcrans(ecrans)}`} valeur={valeur} changer={changer} /> : null;
}

export function CreerTransition({ f, element, de, vers }: { f: Fiche; element: Element; de?: string; vers?: string }) {
  const id = useRef('');
  const connue = Boolean(de && vers);
  return (
    <Formulaire sujet="Nouvelle transition" element={element} depart={{ label: '', de: (de ?? null) as string | null, vers: (vers ?? null) as string | null, roles: [] as string[], surEcran: true }} bouton="Ajouter la transition" fermer={fermerFenetre}
      controler={(v) => ({ label: requis(v.label), de: v.de ? null : 'Choisissez l\'état de départ.', vers: v.vers ? null : 'Choisissez l\'état d\'arrivée.' })}
      op={(v) => (fiche) => {
        id.current = nomEnTirets(v.label, transitionsDe(fiche ?? f).map((t) => t.id));
        return { operations: [
          { op: 'ajouterTransition', ...base(f), transition: { id: id.current, label: v.label.trim(), from: v.de, to: v.vers, ...(v.roles.length ? { roles: v.roles } : {}) } },
          ...boutonSurEcrans(fiche ?? f, v.surEcran, { id: id.current, label: v.label.trim() }),
        ] };
      }}
      apres={() => montrer(elementDuCycle(f, 'transition', id.current))}>
      {({ v, poser, erreurs }) => (
        <>
          {connue && <p>De <strong>{libelleEtat(ficheConnue(element) ?? f, de!)}</strong> à <strong>{libelleEtat(ficheConnue(element) ?? f, vers!)}</strong>.</p>}
          <ChampTexte label="Nom du bouton" requis valeur={v.label} erreur={erreurs.label} invite="Valider" changer={(label) => poser({ label })} aide="Un verbe : c'est ce que l'utilisateur lira." />
          {!connue && <div className="rangee"><ChampChoix label="De l'état" requis valeur={v.de} erreur={erreurs.de} options={optionsEtats(f)} changer={(x) => poser({ de: x })} /><ChampChoix label="Vers l'état" requis valeur={v.vers} erreur={erreurs.vers} options={optionsEtats(f)} changer={(x) => poser({ vers: x })} /></div>}
          <ChampEtiquettes label="Qui peut le faire" valeurs={v.roles} options={optionsRoles(f)} changer={(roles) => poser({ roles })} ajouter="Ajouter un rôle…" vide="Toute personne qui peut modifier la fiche" />
          <BoutonSurEcrans f={f} valeur={v.surEcran} changer={(surEcran) => poser({ surEcran })} />
          <p className="aide">Condition, champs à remplir et approbation se règlent ensuite.</p>
        </>
      )}
    </Formulaire>
  );
}

// ---- Circuit et étape ---------------------------------------------------------------------------------------------

function CreerCircuit({ f, element, transition }: { f: Fiche; element: Element; transition?: string }) {
  const nom = useRef('');
  const sans = transitionsDe(f).filter((t) => !t.approval && !t.system).map((t) => ({ valeur: t.id, libelle: t.label ?? t.id }));
  const approbateurs = optionsApprobateursPlus(f);
  return (
    <Formulaire sujet="Nouveau circuit d'approbation" element={element} bouton="Créer le circuit" fermer={fermerFenetre}
      depart={{ transition: (transition ?? null) as string | null, label: '', approbateur: null as any, etape: '' }}
      controler={(v) => ({ label: requis(v.label), approbateur: v.approbateur ? null : 'Choisissez qui approuve.' })}
      op={(v) => (fiche) => {
        nom.current = nomEnTirets(v.label, circuitsDe(fiche ?? f).map(([c]) => c));
        const etape = v.etape.trim() || approbateurs.find((o) => JSON.stringify(o.valeur) === JSON.stringify(v.approbateur))!.libelle;
        const qui = approbateurChoisi(fiche ?? f, v.approbateur);
        return { operations: [
          ...qui.avant,
          { op: 'ajouterEtapeApprobation', ...base(f), circuit: nom.current, nouveauCircuit: { label: v.label.trim(), mode: 'sequential' }, etape: { label: etape, approver: qui.approver } },
          ...(v.transition ? [{ op: 'modifierTransition', ...base(f), transition: v.transition, changements: { approval: nom.current } }] : []),
        ] };
      }}
      apres={() => montrer(elementDuCycle(f, 'circuit', nom.current))}>
      {({ v, poser, erreurs }) => (
        <>
          <ChampTexte label="Nom du circuit" requis valeur={v.label} erreur={erreurs.label} invite="Visa de la demande" changer={(label) => poser({ label })} />
          <ChampChoix label="Demandé par la transition" valeur={v.transition} vide="Aucune pour l'instant" options={sans} changer={(x) => poser({ transition: x })} aide="Le bouton de cette transition appartient alors aux approbateurs." />
          <ChampChoix label="Première étape : qui approuve" requis valeur={v.approbateur} erreur={erreurs.approbateur} options={approbateurs} changer={(approbateur) => poser({ approbateur })} />
          <ChampTexte label="Nom de cette étape" valeur={v.etape} invite={approbateurs.find((o) => JSON.stringify(o.valeur) === JSON.stringify(v.approbateur))?.libelle ?? 'Chef de service'} changer={(etape) => poser({ etape })} aide="Laissez vide pour reprendre l'approbateur. Les étapes suivantes s'ajoutent ensuite." />
        </>
      )}
    </Formulaire>
  );
}

function AjouterEtape({ f, element, circuit }: { f: Fiche; element: Element; circuit: string }) {
  const approbateurs = optionsApprobateursPlus(f);
  const position = useRef(0);
  const nomDe = (a: any) => approbateurs.find((o) => JSON.stringify(o.valeur) === JSON.stringify(a))?.libelle;
  return (
    <Formulaire sujet="Nouvelle étape" element={element} bouton="Ajouter l'étape" fermer={fermerFenetre} enchainer="Ajouter et continuer"
      depart={{ approbateur: null as any, label: '' }} controler={(v) => ({ approbateur: v.approbateur ? null : 'Choisissez qui approuve.' })}
      op={(v) => (fiche) => {
        position.current = liste((fiche ?? f).definition?.approvals?.[circuit]?.steps).length;
        const qui = approbateurChoisi(fiche ?? f, v.approbateur);
        return { operations: [...qui.avant, { op: 'ajouterEtapeApprobation', ...base(f), circuit, etape: { label: v.label.trim() || nomDe(v.approbateur), approver: qui.approver } }] as Operation[] };
      }}>
      {({ v, poser, erreurs }) => (
        <>
          <ChampChoix label="Qui approuve" requis valeur={v.approbateur} erreur={erreurs.approbateur} options={approbateurs} changer={(approbateur) => poser({ approbateur })} />
          <ChampTexte label="Nom de l'étape" valeur={v.label} invite={nomDe(v.approbateur) ?? 'Chef de service'} changer={(label) => poser({ label })} aide="Laissez vide pour reprendre l'approbateur. L'étape s'ajoute à la fin du circuit." />
        </>
      )}
    </Formulaire>
  );
}

type Ordinaire = keyof typeof TITRES;
const TITRES = { prevenir: 'Prévenir quelqu\'un', etat: 'Ajouter un état', transition: 'Ajouter une transition', circuit: 'Créer un circuit d\'approbation', etape: 'Ajouter une étape' } as const;
export function Fenetres() {
  const o = useMagasin(fenetre);
  const requete = useFiche(o && o.sorte !== 'cycle' ? o.cycle : null);
  // Une carte se montre dans le dessin, pas dans une fenêtre.
  if (!o || ('carte' in o && o.carte)) return null;
  if (o.sorte === 'cycle') return <Fenetre titre="Nouveau cycle de vie" fermer={fermerFenetre}><CreerCycle module={o.module} entite={o.entite} fonctionnalite={o.fonctionnalite} /></Fenetre>;
  if (o.sorte === 'garder') return <Fenetre titre="Garder ce cycle comme modèle" fermer={fermerFenetre}><GarderCommeModele cycle={o.cycle} /></Fenetre>;
  return (
    <Fenetre key={JSON.stringify(o)} titre={TITRES[o.sorte as Ordinaire]} fermer={fermerFenetre}>
      <SelonFiche frais requete={requete}>{(f) => (o.sorte === 'etat' ? <CreerEtat f={f} element={o.cycle} />
        : o.sorte === 'transition' ? <CreerTransition f={f} element={o.cycle} de={o.de} vers={o.vers} />
          : o.sorte === 'prevenir' ? <Prevenir f={f} element={o.cycle} transition={o.transition} position={o.position} fermer={fermerFenetre} />
          : o.sorte === 'circuit' ? <CreerCircuit f={f} element={o.cycle} transition={o.transition} />
            : o.sorte === 'etape' ? <AjouterEtape f={f} element={o.cycle} circuit={o.circuit} /> : null)}</SelonFiche>
    </Fenetre>
  );
}
