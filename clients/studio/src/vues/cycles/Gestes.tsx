// Gestes du schéma d'un cycle (docs/design/maquettes/UX-G) : ajouter l'état suivant, insérer un état, renommer,
// rebrancher, supprimer. Chacun écrit les opérations de la fiche, et reste possible depuis la liste.
import { useMemo, useRef } from 'react';
import { clientRequetes, CLES } from '../../api/requetes';
import type { Element, Fiche, Operation } from '../../api/types';
import { pluriel, type Action } from '../../atelier/base';
import { Case, ChampEtiquettes, ChampTexte } from '../../atelier/champs';
import { confirmer, Formulaire, useLecture, useSaisie } from '../../atelier/saisie';
import { adresseDePage, aller, ouvrirPanneau, route } from '../../cadre/route';
import { useMagasin } from '../../magasin';
import { base, changerTransition, circuitsDe, departs, elementCycle, elementDuCycle, libelleEtat, liste, optionsRoles, modifiablesDe, transitionsDe } from '../../metier/cycles';
import { nomEnTirets, valeursDuTexte } from '../../metier/noms';
import type { CarteSchema, GestesSchema } from '../../schema';
import { fenetre, fermerFenetre, type FenetreCycles } from './commun';
import { BoutonSurEcrans, boutonSurEcrans, CreerTransition } from './Formulaires';

const requis = (v: string) => (v.trim() ? null : 'Ce champ est obligatoire.');
const montrer = (e: Element) => requestAnimationFrame(() => ouvrirPanneau(e));
const memeNom = (a: string, b: string) => a.trim().toLocaleLowerCase('fr') === b.trim().toLocaleLowerCase('fr');
const etatNomme = (f: Fiche, nom: string): string | undefined => (f.etats ?? []).find((e: any) => memeNom(e.label, nom))?.code;
const noms = (ts: any[]) => ts.map((t) => `«\u00a0${t.label ?? t.id}\u00a0»`).join(', ');
/** Transition et départ d'un trait : une transition qui part de plusieurs états a un trait par départ. */
export const traitDe = (id: string) => { const i = id.lastIndexOf('|'); return { transition: id.slice(0, i), de: id.slice(i + 1) }; };

// ---- Suppressions -------------------------------------------------------------------------------------------------

export function supprimerEtat(f: Fiche, code: string) {
  const label = libelleEtat(f, code);
  const seules = transitionsDe(f).filter((t) => t.to === code || (liste(t.from).length === 1 && liste(t.from)[0] === code));
  const restent = transitionsDe(f).filter((t) => !seules.includes(t) && liste(t.from).includes(code));
  void confirmer({
    titre: `Supprimer l'état « ${label} » ?`, verbe: 'Supprimer l\'état', element: elementCycle(f), sansUtilise: true, sansResumes: true, vers: adresseDePage(route.lire()),
    op: { op: 'supprimerEtat', ...base(f), code },
    note: (
      <ul className="consequences">
        {seules.length > 0 && <li><b>{seules.length > 1 ? 'Partent' : 'Part'} avec lui :</b> {noms(seules)}.</li>}
        {restent.length > 0 && <li><b>{restent.length > 1 ? 'Restent' : 'Reste'}, sans partir de lui :</b> {noms(restent)}.</li>}
        <li>Si l'application est en service, le studio demandera à la prochaine mise à jour vers quel état déplacer ses fiches.</li>
      </ul>
    ),
  });
}
export function supprimerCycle(f: Fiche) {
  const [ts, cs] = [transitionsDe(f).length, circuitsDe(f).length];
  void confirmer({
    titre: `Supprimer le cycle « ${f.label} » ?`, verbe: 'Supprimer le cycle', element: elementCycle(f), sansResumes: true,
    // La page des cycles s'ouvre sur le premier : l'index doit déjà ne plus compter celui-ci.
    apres: () => void clientRequetes.refetchQueries({ queryKey: CLES.index }).finally(() => aller('#/modele/cycles')),
    op: { op: 'supprimerCycle', ...base(f) },
    note: (
      <ul className="consequences">
        {ts > 0 && <li><b>Part avec lui :</b> {pluriel(ts, 'transition')}{cs > 0 && ` et ${pluriel(cs, 'circuit d\'approbation', 'circuits d\'approbation')}`}.</li>}
        <li><b>Restent :</b> l'objet, son attribut d'état et ses {(f.etats ?? []).length} valeurs.</li>
        <li>Si l'application est en service, le studio demandera à la prochaine mise à jour quoi faire des demandes en cours.</li>
      </ul>
    ),
  });
}
/** Actions propres à un état, les mêmes sur le bloc, au clic droit et dans son panneau. */
export function actionsDeLEtat(f: Fiche, code: string, touches = false): Action[] {
  const depart = f.definition?.initial === code;
  const label = libelleEtat(f, code);
  return [
    { libelle: 'En faire l\'état de départ', icone: 'jouer', empeche: depart ? 'C\'est déjà le départ.' : null, faire: () => void confirmer({ titre: `Commencer le cycle à « ${label} » ?`, verbe: 'Commencer ici', danger: false, sansUtilise: true, element: elementCycle(f), op: { op: 'modifierCycle', ...base(f), changements: { initial: code } } }) },
    { libelle: 'Supprimer…', icone: 'corbeille', danger: true, ...(touches ? { touche: 'Suppr' } : {}), empeche: depart ? 'Choisissez d\'abord un autre état de départ.' : null, faire: () => supprimerEtat(f, code) },
  ];
}

// ---- Cartes -------------------------------------------------------------------------------------------------------

/** État qui suit un autre : son nom, le bouton qui y mène et qui l'a. Sans « depuis », l'état seul. */
function EtatSuivant({ f, element, depuis }: { f: Fiche; element: Element; depuis?: string }) {
  const suite = useRef('');
  // Le cycle s'arrêtait là où l'on ajoute une suite : il s'arrête plus loin, sauf avis contraire.
  const etaitFin = Boolean(depuis && liste(f.definition?.final).includes(depuis));
  return (
    <Formulaire sujet="Nouvel état" element={element} depart={{ label: '', bouton: '', roles: [] as string[], surEcran: true, arret: true }} bouton={depuis ? 'Ajouter et relier' : 'Ajouter l\'état'} fermer={fermerFenetre}
      controler={(v) => ({ label: requis(v.label) ?? (!depuis && etatNomme(f, v.label) ? 'Cet état existe déjà.' : null), bouton: depuis ? requis(v.bouton) : null })}
      op={(v) => (fiche) => {
        const de = fiche ?? f;
        const connu = etatNomme(de, v.label);
        const valeur = valeursDuTexte(v.label, (de.etats ?? []).map((e: any) => e.code))[0]!;
        suite.current = connu ?? valeur.code;
        const id = nomEnTirets(v.bouton, transitionsDe(de).map((t) => t.id));
        return { operations: [
          ...(connu ? [] : [{ op: 'ajouterEtat', ...base(f), ...valeur, final: etaitFin && v.arret, modifiable: false }]),
          ...(etaitFin && v.arret && !connu ? [{ op: 'modifierEtat', ...base(f), code: depuis!, changements: { final: false } }] : []),
          ...(depuis ? [{ op: 'ajouterTransition', ...base(f), transition: { id, label: v.bouton.trim(), from: depuis, to: suite.current, ...(v.roles.length ? { roles: v.roles } : {}) } }, ...boutonSurEcrans(de, v.surEcran, { id, label: v.bouton.trim() })] : []),
        ] as Operation[] };
      }}
      apres={() => montrer(elementDuCycle(f, 'etat', suite.current))}>
      {({ v, poser, erreurs }) => {
        const connu = depuis && etatNomme(f, v.label);
        return (
          <>
            <ChampTexte label="Nom de l'état" requis valeur={v.label} erreur={erreurs.label} invite="Validée" changer={(label) => poser({ label })} aide={connu ? 'Cet état existe déjà : il sera seulement relié.' : undefined} />
            {depuis && <ChampTexte label="Bouton qui y mène" requis valeur={v.bouton} erreur={erreurs.bouton} invite="Valider" changer={(bouton) => poser({ bouton })} />}
            {depuis && <ChampEtiquettes label="Qui peut le faire" valeurs={v.roles} options={optionsRoles(f)} changer={(roles) => poser({ roles })} ajouter="Ajouter un rôle…" vide="Toute personne qui peut modifier la fiche" />}
            {depuis && <BoutonSurEcrans f={f} valeur={v.surEcran} changer={(surEcran) => poser({ surEcran })} />}
            {etaitFin && !connu && <Case label={v.label.trim() ? `Le cycle s'arrête maintenant à «\u00a0${v.label.trim()}\u00a0», plus à «\u00a0${libelleEtat(f, depuis!)}\u00a0»` : `Le cycle s'arrête maintenant à ce nouvel état, plus à «\u00a0${libelleEtat(f, depuis!)}\u00a0»`} valeur={v.arret} changer={(arret) => poser({ arret })} />}
          </>
        );
      }}
    </Formulaire>
  );
}

/** État posé au milieu d'une transition : elle y mène, et un second bouton continue vers son arrivée. */
function InsererEtat({ f, element, transition }: { f: Fiche; element: Element; transition: string }) {
  const code = useRef('');
  const t = transitionsDe(f).find((x) => x.id === transition);
  if (!t) return <p>Cette transition n'existe plus.</p>;
  return (
    <Formulaire sujet="Nouvel état" element={element} depart={{ label: '', bouton: '', surEcran: true }} bouton="Insérer l'état" fermer={fermerFenetre}
      controler={(v) => ({ label: requis(v.label) ?? (etatNomme(f, v.label) ? 'Cet état existe déjà.' : null), bouton: requis(v.bouton) })}
      op={(v) => (fiche) => {
        const de = fiche ?? f;
        const actuelle = transitionsDe(de).find((x) => x.id === transition);
        if (!actuelle) return { erreur: 'Cette transition n\'existe plus.' };
        const valeur = valeursDuTexte(v.label, (de.etats ?? []).map((e: any) => e.code))[0]!;
        code.current = valeur.code;
        const id = nomEnTirets(v.bouton, transitionsDe(de).map((x) => x.id));
        return { operations: [
          { op: 'ajouterEtat', ...base(f), ...valeur, final: false, modifiable: false },
          changerTransition(f, transition, { to: valeur.code }),
          { op: 'ajouterTransition', ...base(f), transition: { id, label: v.bouton.trim(), from: valeur.code, to: actuelle.to, ...(liste(actuelle.roles).length ? { roles: liste(actuelle.roles) } : {}) } },
          ...boutonSurEcrans(de, v.surEcran, { id, label: v.bouton.trim() }),
        ] as Operation[] };
      }}
      apres={() => montrer(elementDuCycle(f, 'etat', code.current))}>
      {({ v, poser, erreurs }) => (
        <>
          <ChampTexte label="Nom de l'état" requis valeur={v.label} erreur={erreurs.label} invite="En attente de budget" changer={(label) => poser({ label })} aide={`« ${t.label ?? t.id} » y mènera.`} />
          <ChampTexte label={`Bouton vers « ${libelleEtat(f, t.to)} »`} requis valeur={v.bouton} erreur={erreurs.bouton} invite="Continuer" changer={(bouton) => poser({ bouton })} aide={liste(t.roles).length ? 'Les mêmes rôles y auront droit.' : undefined} />
          <BoutonSurEcrans f={f} valeur={v.surEcran} changer={(surEcran) => poser({ surEcran })} />
        </>
      )}
    </Formulaire>
  );
}

function NommerTransition({ f, element, transition }: { f: Fiche; element: Element; transition: string }) {
  const t = transitionsDe(f).find((x) => x.id === transition);
  return (
    <Formulaire sujet="Nom du bouton" element={element} depart={{ label: String(t?.label ?? '') }} bouton="Renommer" fermer={fermerFenetre} controler={(v) => ({ label: requis(v.label) })} op={(v) => changerTransition(f, transition, { label: v.label.trim() })}>
      {({ v, poser, erreurs }) => <ChampTexte label="Nom du bouton" requis valeur={v.label} erreur={erreurs.label} changer={(label) => poser({ label })} />}
    </Formulaire>
  );
}

/** Le formulaire posé dans le dessin, quand la fenêtre demandée en est un. */
export function carteDuCycle(f: Fiche, o: FenetreCycles | null): CarteSchema | null {
  if (!o || !('carte' in o) || !o.carte) return null;
  const commun = { fermer: fermerFenetre, ...(typeof o.carte === 'string' ? { pres: o.carte } : {}) };
  if (o.sorte === 'suivant') return { ...commun, titre: o.depuis ? `Après « ${libelleEtat(f, o.depuis)} »` : 'Nouvel état', contenu: <EtatSuivant f={f} element={o.cycle} depuis={o.depuis} /> };
  if (o.sorte === 'inserer') return { ...commun, titre: 'Insérer un état', contenu: <InsererEtat f={f} element={o.cycle} transition={o.transition} /> };
  if (o.sorte === 'nommer') return { ...commun, titre: 'Renommer le bouton', contenu: <NommerTransition f={f} element={o.cycle} transition={o.transition} /> };
  return o.sorte === 'transition' ? { ...commun, titre: 'Relier deux états', contenu: <CreerTransition f={f} element={o.cycle} de={o.de} vers={o.vers} /> } : null;
}

// ---- Gestes -------------------------------------------------------------------------------------------------------

const RAPPEL: [string, string][] = [
  ['Double-clic dans le vide', 'ajoute un état'],
  ['+ d\'un état', 'ajoute l\'état suivant'],
  ['Clic droit', 'montre tous les gestes'],
  ['Tirer le rond d\'un état', 'le relie à un autre, ou à un nouveau'],
  ['Tirer le bout d\'un trait choisi', 'le rebranche'],
  ['Double-clic sur un état, ou F2', 'le renomme'],
  ['A', 'ajoute l\'état suivant'],
  ['Suppr', 'supprime ce qui est choisi'],
  ['Ctrl + Z', 'annule la dernière saisie'],
];
export function useGestesDuCycle(f: Fiche) {
  const fermee = useLecture();
  const cycle = elementCycle(f);
  const { saisir } = useSaisie(cycle);
  const o = useMagasin(fenetre);
  const gestes = useMemo((): GestesSchema | undefined => {
    if (fermee) return undefined;
    const suivant = (depuis: string) => fenetre.poser({ sorte: 'suivant', cycle, depuis, carte: depuis });
    return {
      rappel: RAPPEL,
      suivant: { libelle: 'État suivant', faire: suivant },
      renommer: (code, label) => saisir({ op: 'modifierEtat', ...base(f), code, changements: { label } }),
      rebrancher: {
        bouts: 'deux',
        faire: (id, bout, vers) => {
          const { transition, de } = traitDe(id);
          void saisir((fiche) => {
            const t = transitionsDe(fiche ?? f).find((x) => x.id === transition);
            if (!t) return { erreur: 'Cette transition n\'existe plus.' };
            return changerTransition(f, transition, bout === 'arrivee' ? { to: vers } : { from: departs([...new Set(liste(t.from).map((x) => (x === de ? vers : x)))]) });
          });
        },
      },
      de: (c) => {
        if (!c) return [
          { libelle: 'Ajouter un état ici', icone: 'plus', faire: () => fenetre.poser({ sorte: 'suivant', cycle, carte: true }) },
          { libelle: 'Créer un circuit d\'approbation', icone: 'coche', faire: () => fenetre.poser({ sorte: 'circuit', cycle }) },
        ];
        if (c.sorte === 'bloc') {
          const e = (f.etats ?? []).find((x: any) => x.code === c.id);
          if (!e) return [];
          const [def, code] = [f.definition ?? {}, c.id];
          const poser = (changements: Record<string, unknown>) => () => void saisir({ op: 'modifierEtat', ...base(f), code, changements });
          const [fin, modifiable] = [liste(def.final).includes(code), modifiablesDe(f).includes(code)];
          const [depart, supprimer] = actionsDeLEtat(f, code, true) as [Action, Action];
          return [
            { libelle: 'Ajouter l\'état suivant', barre: 'État suivant', icone: 'plus', touche: 'A', faire: () => suivant(code) },
            { libelle: 'Renommer', barre: 'icone', icone: 'crayon', touche: 'F2', surPlace: 'nom' },
            depart,
            { libelle: fin ? 'Ne plus arrêter le cycle ici' : 'Arrêter le cycle ici', icone: 'coche', faire: poser({ final: !fin }) },
            { libelle: modifiable ? 'Ne plus laisser modifier la fiche' : 'Laisser modifier la fiche', icone: 'verrou', faire: poser({ modifiable: !modifiable }) },
            { ...supprimer, barre: 'icone' },
          ];
        }
        const { transition } = traitDe(c.id);
        const t = transitionsDe(f).find((x) => x.id === transition);
        if (!t) return [];
        const e = elementDuCycle(f, 'transition', transition);
        return [
          { libelle: 'Insérer un état au milieu', barre: 'Insérer un état', icone: 'plus', touche: 'A', faire: () => fenetre.poser({ sorte: 'inserer', cycle, transition, carte: c.id }) },
          { libelle: 'Renommer', barre: 'icone', icone: 'crayon', touche: 'F2', faire: () => fenetre.poser({ sorte: 'nommer', cycle, transition, carte: c.id }) },
          { libelle: 'Supprimer…', barre: 'icone', icone: 'corbeille', danger: true, touche: 'Suppr', faire: () => void confirmer({ titre: `Supprimer la transition « ${t.label ?? t.id} » ?`, element: cycle, cible: e, vers: adresseDePage(route.lire()), op: { op: 'supprimerTransition', ...base(f), transition } }) },
        ];
      },
    };
  }, [f, fermee]); // eslint-disable-line react-hooks/exhaustive-deps
  return { gestes, carte: carteDuCycle(f, o) };
}
