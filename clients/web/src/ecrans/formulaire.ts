// État d'un formulaire : l'enregistrement servi par l'API, la saisie posée dessus, les erreurs rendues
// par le serveur, et les écritures (création, modification partielle, suppression, transition).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { ErreurApi, estErreurApi } from '../api/client';
import type { Enregistrement, Entite, ErreurDeChamp, PermissionsDeCreation, Reference, Valeurs } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { libelleParDefaut } from '../modele/modele';
import { corpsDEcriture, estVide, valeursEgales } from '../modele/valeurs';
import { dossiersRecents } from '../modele/dossiersRecents';
import { cles } from '../outils';

export interface Formulaire {
  entite: Reference;
  definition: Entite;
  creation: boolean;
  id: string | null;
  chargement: boolean;
  /** Erreur de lecture de l'enregistrement (introuvable, refusé). */
  erreur: ErreurApi | null;
  enregistrement: Enregistrement | null;
  /** Valeurs affichées : celles du serveur, recouvertes par la saisie. */
  valeurs: Valeurs;
  modifie: boolean;
  /** Messages d'erreur par chemin (« fin », « lignes.2.quantite »). */
  erreurs: Record<string, string[]>;
  /** Erreurs qui ne portent sur aucun champ affiché. */
  alertes: string[];
  /** Écriture en cours : « save », « delete », ou le nom d'une transition. */
  occupation: string | null;
  /** Création : ce qu'on peut faire d'un enregistrement neuf (transitions permises dès la création). */
  permissionsDeCreation: PermissionsDeCreation | null;
  definir(nom: string, valeur: unknown): void;
  /**
   * Enregistre (création ou modification). En création, `transition` crée puis la déclenche dans la même
   * transaction, avec les attributs qu'elle exige (`exiges`) ; `dejaValide` saute la validation préalable
   * (l'assistant vient de valider sa dernière étape).
   */
  enregistrer(options?: OptionsDEnregistrement): Promise<Enregistrement | null>;
  /** Corps qu'enverrait l'enregistrement : valeurs à créer, ou modifications avec id et _version. */
  corps(): Valeurs;
  /** Affiche des erreurs de validation : sur les champs de `affiches`, les autres dans l'alerte de tête. */
  afficherErreurs(erreurs: ErreurDeChamp[], affiches?: ReadonlySet<string>): void;
  /** Supprime ; `ensuite` (quitter la page) s'exécute avant la relecture des données, pour que la page de l'enregistrement disparu ne le redemande pas. */
  supprimer(ensuite?: () => void): Promise<boolean>;
  /** Déclenche une transition ; rend l'enregistrement, { id } s'il n'est plus visible, null en cas d'échec. */
  declencher(transition: string, valeurs?: Valeurs): Promise<Enregistrement | null>;
  abandonner(): void;
  /** Dépose la saisie pour le conteneur suivant du même enregistrement. */
  emporter(): void;
  recharger(): Promise<void>;
}

export interface OptionsDEnregistrement {
  transition?: string;
  exiges?: Valeurs;
  dejaValide?: boolean;
}

interface Saisie {
  /** Enregistrement auquel la saisie se rapporte : elle est oubliée quand on en change. */
  pour: string;
  valeurs: Valeurs;
  erreurs: Record<string, string[]>;
  alertes: string[];
}

const SAISIE_VIDE: Omit<Saisie, 'pour'> = { valeurs: {}, erreurs: {}, alertes: [] };

/** Répartit les erreurs d'une réponse 422 entre les champs affichés et l'alerte de tête. */
export function repartirErreurs(erreurs: ErreurDeChamp[], definition: Entite | undefined, affiches: ReadonlySet<string>): Pick<Saisie, 'erreurs' | 'alertes'> {
  const parChamp: Record<string, string[]> = {};
  const alertes: string[] = [];
  for (const e of erreurs) {
    const premier = e.path.split('.')[0] ?? '';
    if (e.path === '') alertes.push(e.message);
    else if (!affiches.has(premier) || (definition && !definition.members[premier])) { // un membre hors de vue n'a pas de champ à l'écran
      const libelle = definition?.members[premier]?.label ?? libelleParDefaut(premier);
      // Les messages du serveur citent souvent déjà le champ (« Salle » est obligatoire).
      alertes.push(e.message.includes(libelle) ? e.message : `${libelle} : ${e.message}`);
    } else (parChamp[e.path] ??= []).push(e.message);
  }
  return { erreurs: parChamp, alertes };
}

/** Membres à envoyer à la création : ceux que l'utilisateur peut écrire et qui portent une valeur ou ont été saisis. */
export function membresACreer(definition: Entite, valeurs: Valeurs, saisis: Valeurs): string[] {
  return Object.values(definition.members)
    .filter((m) => m.access === 'write' && !m.computed && !m.state)
    .filter((m) => !(m.kind === 'relation' && m.relation === 'oneToMany' && !m.composition))
    .filter((m) => Object.hasOwn(saisis, m.name) || !estVide(valeurs[m.name]))
    .map((m) => m.name);
}

/**
 * Saisie qui change de conteneur (de la fiche à côté à sa pleine page, ou l'inverse) : déposée par l'écran qu'on
 * quitte, reprise par celui qui montre le même enregistrement. En mémoire seulement, et jamais au-delà du trajet.
 */
let enTransit: { cle: string; ecran: Reference; saisie: Saisie; expire: number } | null = null;
const DUREE_DU_TRAJET = 10_000;

export interface OptionsDeFormulaire {
  /** Écran qui porte le formulaire : lui seul peut reprendre une saisie qu'il a laissée. */
  ecran?: Reference;
  entite: Reference;
  /** Identifiant de l'enregistrement, ou null. */
  id: string | null;
  creation: boolean;
  /** Membres auxquels un champ de l'écran est lié : leurs erreurs s'affichent sur place. */
  affiches: ReadonlySet<string>;
}

export function useFormulaire(options: OptionsDeFormulaire | null): Formulaire | null {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const memoire = useQueryClient();
  const { message, notification, modal } = App.useApp();

  const entite = options?.entite ?? '';
  const definition = meta.entities[entite];
  const id = options?.creation ? null : options?.id ?? null;
  const creation = Boolean(options?.creation);
  const actif = options !== null && definition !== undefined;
  // Créer sans le droit de créer : on ne demande pas les valeurs initiales, la page dit le refus.
  const creationInterdite = creation && definition !== undefined && definition.create !== true;
  const pour = `${entite}|${creation ? 'nouveau' : id ?? ''}`;

  const lecture = useQuery({
    queryKey: cles.enregistrement(cle, entite, id ?? ''),
    queryFn: ({ signal }) => api.lire(entite, id!, signal),
    enabled: actif && id !== null,
    retry: false,
  });
  const defauts = useQuery({
    queryKey: cles.defauts(cle, entite),
    queryFn: ({ signal }) => api.defauts(entite, signal),
    enabled: actif && creation && !creationInterdite,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const [saisieGardee, setSaisie] = useState<Saisie>(() => (
    enTransit && enTransit.cle === cle && enTransit.ecran === options?.ecran && enTransit.saisie.pour === pour && enTransit.expire > Date.now() ? enTransit.saisie : { pour, ...SAISIE_VIDE }
  ));
  // Reprise une fois montée ; un formulaire monté entre-temps pour autre chose n'y touche pas.
  useEffect(() => { if (enTransit?.saisie === saisieGardee) enTransit = null; }, [saisieGardee]);
  const saisie = saisieGardee.pour === pour ? saisieGardee : { pour, ...SAISIE_VIDE };
  // L'écriture en cours se rapporte à un enregistrement : après une suppression, elle reste posée jusqu'à ce que
  // la page le quitte, pour que rien ne reparte vers l'enregistrement disparu.
  const [occupationGardee, setOccupationGardee] = useState<{ pour: string; action: string } | null>(null);
  const occupation = occupationGardee?.pour === pour ? occupationGardee.action : null;
  const setOccupation = useCallback((action: string | null) => setOccupationGardee(action === null ? null : { pour, action }), [pour]);

  const enregistrement = creation ? null : lecture.data ?? null;
  // _allowed des valeurs par défaut n'est pas une valeur : ce sont les permissions d'un enregistrement neuf.
  const [valeursParDefaut, permissionsDeCreation] = useMemo((): [Valeurs | null, PermissionsDeCreation | null] => {
    if (!defauts.data) return [null, null];
    const { _allowed, ...reste } = defauts.data;
    return [reste, _allowed ?? null];
  }, [defauts.data]);
  const base: Valeurs | null = creation ? valeursParDefaut : enregistrement;
  const valeurs = useMemo<Valeurs>(() => ({ ...(base ?? {}), ...saisie.valeurs }), [base, saisie.valeurs]);
  const modifies = useMemo(
    () => Object.keys(saisie.valeurs).filter((nom) => !valeursEgales(saisie.valeurs[nom], base?.[nom])),
    [base, saisie.valeurs],
  );
  const affiches = options?.affiches;

  const definir = useCallback((nom: string, valeur: unknown) => {
    setSaisie((avant) => {
      const courante = avant.pour === pour ? avant : { pour, ...SAISIE_VIDE };
      // Une erreur signalée sur le champ (ou sur une ligne de sa composition) tombe dès qu'on le corrige.
      const erreurs = Object.fromEntries(Object.entries(courante.erreurs).filter(([chemin]) => chemin !== nom && !chemin.startsWith(`${nom}.`)));
      return { ...courante, valeurs: { ...courante.valeurs, [nom]: valeur }, erreurs };
    });
  }, [pour]);

  const oublierLaSaisie = useCallback(() => setSaisie({ pour, ...SAISIE_VIDE }), [pour]);

  const ecran = options?.ecran;
  const emporter = useCallback(() => {
    if (ecran) enTransit = { cle, ecran, saisie: saisieGardee, expire: Date.now() + DUREE_DU_TRAJET };
  }, [cle, ecran, saisieGardee]);

  const recharger = useCallback(async () => {
    oublierLaSaisie();
    await memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
  }, [cle, memoire, oublierLaSaisie]);

  /**
   * Affiche des erreurs de validation : sur les champs affichés, sinon dans l'alerte de tête. `saisis`
   * nomme des champs montrés ailleurs que dans l'écran (fenêtre d'une transition).
   */
  const montrerLesErreurs = useCallback((erreurs: ErreurDeChamp[], detail?: string, saisis: string[] = [], surPlace?: ReadonlySet<string>) => {
    const reparties = repartirErreurs(erreurs, definition, new Set([...(surPlace ?? affiches ?? []), ...saisis]));
    if (!erreurs.length && detail) reparties.alertes.push(detail);
    setSaisie((avant) => ({ ...(avant.pour === pour ? avant : { pour, ...SAISIE_VIDE }), ...reparties }));
    if (erreurs.length || detail) message.error(erreurs.length > 1 ? `${erreurs.length} erreurs à corriger` : 'Une erreur à corriger');
  }, [affiches, definition, message, pour]);

  /** Affiche une erreur d'écriture : sur les champs (422), en proposant de recharger (conflit), sinon en notification. */
  const signaler = useCallback((e: unknown, action: string, saisis?: string[], enTete = false) => {
    if (!estErreurApi(e)) {
      notification.error({ title: action, description: "Une erreur inattendue s'est produite." });
      return;
    }
    if (e.status === 422) {
      montrerLesErreurs(e.erreurs, e.detail, saisis);
      return;
    }
    if (e.status === 409 && e.code === 'conflict') {
      modal.confirm({
        title: 'Enregistrement modifié entre-temps',
        content: "Quelqu'un d'autre a modifié cet enregistrement depuis que vous l'avez ouvert. Rechargez-le pour voir sa dernière version ; votre saisie en cours sera perdue.",
        okText: 'Recharger',
        cancelText: 'Continuer la saisie',
        onOk: () => recharger(),
      });
      return;
    }
    const precisions = e.erreurs.map((x) => x.message).filter((m) => m && m !== e.detail);
    if (enTete) {
      // Refus d'une création suivie d'une transition (garde, permission) : rien n'est créé, la saisie reste,
      // le motif s'affiche en tête de l'écran.
      setSaisie((avant) => ({ ...(avant.pour === pour ? avant : { pour, ...SAISIE_VIDE }), erreurs: {}, alertes: [e.detail, ...precisions] }));
      return;
    }
    notification.error({ title: `${action} : ${e.titre.toLowerCase()}`, description: [e.detail, ...precisions].join(' — '), duration: 8 });
  }, [modal, montrerLesErreurs, notification, pour, recharger]);

  /**
   * Écrit après avoir fait valider par le serveur (POST …/validate) : une saisie invalide est ainsi
   * signalée sans tentative d'écriture. Rend null quand la validation a trouvé des erreurs.
   */
  const ecrire = useCallback(async (corps: Valeurs, idExistant: string | null): Promise<Enregistrement | null> => {
    const erreurs = await api.valider(entite, idExistant === null ? corps : { ...corps, id: idExistant });
    if (erreurs.length) {
      montrerLesErreurs(erreurs);
      return null;
    }
    return idExistant === null ? api.creer(entite, corps) : api.modifier(entite, idExistant, corps);
  }, [api, entite, montrerLesErreurs]);

  /** Corps d'écriture : en création, les membres à créer ; en modification, les modifications, id et _version. */
  const corps = useCallback((): Valeurs => {
    if (!definition) return {};
    if (creation) return corpsDEcriture(meta, definition.members, valeurs, membresACreer(definition, valeurs, saisie.valeurs));
    const envoi = corpsDEcriture(meta, definition.members, valeurs, modifies);
    if (id !== null) envoi.id = id;
    if (enregistrement?._version !== undefined) envoi._version = enregistrement._version;
    return envoi;
  }, [creation, definition, enregistrement?._version, id, meta, modifies, saisie.valeurs, valeurs]);

  const enregistrer = useCallback(async (options: OptionsDEnregistrement = {}): Promise<Enregistrement | null> => {
    if (!definition || occupation) return null;
    const { transition, exiges = {}, dejaValide = false } = creation ? options : { ...options, transition: undefined };
    if (!creation && enregistrement && modifies.length === 0) {
      message.info('Aucune modification à enregistrer');
      return enregistrement;
    }
    setOccupation(transition ?? 'save');
    setSaisie((avant) => ({ ...avant, erreurs: {}, alertes: [] }));
    try {
      let resultat: Enregistrement | null;
      if (creation) {
        const envoi = { ...corps(), ...corpsDEcriture(meta, definition.members, exiges, Object.keys(exiges)) };
        if (transition) {
          // Validation à blanc de la création, puis de la création suivie de la transition : un refus de
          // validation s'affiche sans réponse 422, une garde fausse sans rien créer.
          const erreurs = dejaValide ? [] : await api.valider(entite, envoi);
          const toutes = erreurs.length ? erreurs : await api.validerCreationEtTransition(entite, envoi, transition);
          if (toutes.length) {
            montrerLesErreurs(toutes, undefined, Object.keys(exiges));
            return null;
          }
          resultat = await api.creer(entite, envoi, transition);
        } else resultat = dejaValide ? await api.creer(entite, envoi) : await ecrire(envoi, null);
      } else {
        const envoi = corps();
        delete envoi.id;
        resultat = dejaValide ? await api.modifier(entite, id!, envoi) : await ecrire(envoi, id!);
      }
      if (!resultat) return null;
      if (resultat._allowed) memoire.setQueryData(cles.enregistrement(cle, entite, resultat.id), resultat);
      if (!creation) oublierLaSaisie();
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      if (!transition) message.success(creation ? `${definition.label.singular} : création enregistrée` : 'Modifications enregistrées');
      return resultat;
    } catch (e) {
      signaler(e, 'Enregistrement', Object.keys(exiges), Boolean(transition));
      return null;
    } finally {
      setOccupation(null);
    }
  }, [api, cle, corps, creation, definition, ecrire, enregistrement, entite, id, memoire, message, meta, modifies.length, montrerLesErreurs, occupation, oublierLaSaisie, setOccupation, signaler]);

  const afficherErreurs = useCallback((erreurs: ErreurDeChamp[], surPlace?: ReadonlySet<string>) => {
    montrerLesErreurs(erreurs, undefined, [], surPlace);
  }, [montrerLesErreurs]);

  const supprimer = useCallback(async (ensuite?: () => void): Promise<boolean> => {
    if (!definition || id === null || occupation) return false;
    setOccupation('delete');
    try {
      await api.supprimer(entite, id);
      dossiersRecents.oublier(entite, id);
      oublierLaSaisie();
      ensuite?.();
      // Les lectures de l'enregistrement disparu (lui-même, ses conditions, ses lignes liées) ne sont pas
      // relues : la page qui les montre est en train de se fermer, et le serveur répondrait 404. Elles
      // sont oubliées dès que plus rien ne les affiche ; tout le reste est relu.
      const disparu = (cleDeRequete: readonly unknown[]) => cleDeRequete.some((x) => x === id
        || (typeof x === 'string' && x.includes(`"${id}"`)) // corps des conditions, sérialisé
        || (typeof x === 'object' && x !== null && (x as { id?: unknown }).id === id));
      await memoire.cancelQueries({ predicate: (q) => disparu(q.queryKey) });
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle), predicate: (q) => !disparu(q.queryKey) });
      const oublier = () => memoire.removeQueries({ predicate: (q) => disparu(q.queryKey) && q.getObserversCount() === 0 });
      window.setTimeout(oublier, 1000);
      message.success(`${definition.label.singular} : suppression enregistrée`);
      return true;
    } catch (e) {
      setOccupation(null);
      signaler(e, 'Suppression');
      return false;
    }
  }, [api, cle, definition, entite, id, memoire, message, occupation, oublierLaSaisie, setOccupation, signaler]);

  const declencher = useCallback(async (transition: string, exiges: Valeurs = {}): Promise<Enregistrement | null> => {
    if (!definition || id === null || !enregistrement || occupation) return null;
    setOccupation(transition);
    setSaisie((avant) => ({ ...avant, erreurs: {}, alertes: [] }));
    try {
      let version = enregistrement._version;
      // Les attributs exigés partent avec la transition ; le reste de la saisie est enregistré avant elle.
      const aEnregistrer = modifies.filter((nom) => !Object.hasOwn(exiges, nom));
      if (aEnregistrer.length && enregistrement._allowed?.update) {
        const corps = corpsDEcriture(meta, definition.members, valeurs, aEnregistrer);
        if (version !== undefined) corps._version = version;
        const enregistre = await ecrire(corps, id);
        if (!enregistre) return null;
        memoire.setQueryData(cles.enregistrement(cle, entite, id), enregistre);
        version = enregistre._version;
      }
      const corps = { values: corpsDEcriture(meta, definition.members, exiges, Object.keys(exiges)), _version: version };
      // Validation à blanc d'abord : un refus de validation s'affiche sans réponse 422.
      const erreurs = await api.validerTransition(entite, id, transition, corps);
      if (erreurs.length) {
        montrerLesErreurs(erreurs, undefined, Object.keys(exiges));
        return null;
      }
      const resultat = await api.declencher(entite, id, transition, corps);
      oublierLaSaisie();
      if (resultat._allowed) memoire.setQueryData(cles.enregistrement(cle, entite, id), resultat);
      else memoire.removeQueries({ queryKey: cles.enregistrement(cle, entite, id) });
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      return resultat;
    } catch (e) {
      // Les attributs exigés sont saisis dans la fenêtre de la transition : leurs erreurs s'y affichent.
      signaler(e, 'Action', Object.keys(exiges));
      // L'état a pu changer sans nous (transition devenue indisponible) : on relit, la saisie est gardée.
      if (estErreurApi(e) && e.status === 409 && e.code !== 'conflict') void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      return null;
    } finally {
      setOccupation(null);
    }
  }, [api, cle, definition, ecrire, enregistrement, entite, id, memoire, meta, modifies, montrerLesErreurs, occupation, oublierLaSaisie, setOccupation, signaler, valeurs]);

  return useMemo<Formulaire | null>(() => {
    if (!actif || !definition) return null;
    const erreurBrute = creationInterdite ? new ErreurApi(403, { code: 'forbidden' }) : creation ? defauts.error : lecture.error;
    return {
      entite,
      definition,
      creation,
      id,
      chargement: creation ? !creationInterdite && defauts.isPending : id !== null && lecture.isPending,
      erreur: erreurBrute ? (estErreurApi(erreurBrute) ? erreurBrute : new ErreurApi(0)) : null,
      enregistrement,
      valeurs,
      modifie: modifies.length > 0,
      erreurs: saisie.erreurs,
      alertes: saisie.alertes,
      occupation,
      permissionsDeCreation,
      definir,
      enregistrer,
      corps,
      afficherErreurs,
      supprimer,
      declencher,
      abandonner: oublierLaSaisie,
      emporter,
      recharger,
    };
  }, [actif, afficherErreurs, corps, creation, creationInterdite, declencher, defauts.error, defauts.isPending, definir, definition, emporter, enregistrement, enregistrer, entite, id, lecture.error, lecture.isPending, modifies.length, occupation, oublierLaSaisie, permissionsDeCreation, recharger, saisie.alertes, saisie.erreurs, supprimer, valeurs]);
}
