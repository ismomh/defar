// État d'un formulaire : l'enregistrement servi par l'API, la saisie posée dessus, les erreurs rendues
// par le serveur, et les écritures (création, modification partielle, suppression, transition).
import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { ErreurApi, estErreurApi } from '../api/client';
import type { Enregistrement, Entite, ErreurDeChamp, Reference, Valeurs } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { libelleParDefaut } from '../modele/modele';
import { corpsDEcriture, estVide, valeursEgales } from '../modele/valeurs';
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
  definir(nom: string, valeur: unknown): void;
  enregistrer(): Promise<Enregistrement | null>;
  /** Supprime ; `ensuite` (quitter la page) s'exécute avant la relecture des données, pour que la page de l'enregistrement disparu ne le redemande pas. */
  supprimer(ensuite?: () => void): Promise<boolean>;
  /** Déclenche une transition ; rend l'enregistrement, { id } s'il n'est plus visible, null en cas d'échec. */
  declencher(transition: string, valeurs?: Valeurs): Promise<Enregistrement | null>;
  abandonner(): void;
  recharger(): Promise<void>;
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
    else if (!affiches.has(premier)) {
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

export interface OptionsDeFormulaire {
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

  const [saisieGardee, setSaisie] = useState<Saisie>({ pour, ...SAISIE_VIDE });
  const saisie = saisieGardee.pour === pour ? saisieGardee : { pour, ...SAISIE_VIDE };
  const [occupation, setOccupation] = useState<string | null>(null);

  const enregistrement = creation ? null : lecture.data ?? null;
  const base: Valeurs | null = creation ? defauts.data ?? null : enregistrement;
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

  const recharger = useCallback(async () => {
    oublierLaSaisie();
    await memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
  }, [cle, memoire, oublierLaSaisie]);

  /**
   * Affiche des erreurs de validation : sur les champs affichés, sinon dans l'alerte de tête. `saisis`
   * nomme des champs montrés ailleurs que dans l'écran (fenêtre d'une transition).
   */
  const montrerLesErreurs = useCallback((erreurs: ErreurDeChamp[], detail?: string, saisis: string[] = []) => {
    const reparties = repartirErreurs(erreurs, definition, new Set([...(affiches ?? []), ...saisis]));
    if (!erreurs.length && detail) reparties.alertes.push(detail);
    setSaisie((avant) => ({ ...(avant.pour === pour ? avant : { pour, ...SAISIE_VIDE }), ...reparties }));
    message.error(erreurs.length > 1 ? `${erreurs.length} erreurs à corriger` : 'Une erreur à corriger');
  }, [affiches, definition, message, pour]);

  /** Affiche une erreur d'écriture : sur les champs (422), en proposant de recharger (conflit), sinon en notification. */
  const signaler = useCallback((e: unknown, action: string, saisis?: string[]) => {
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
    notification.error({ title: `${action} : ${e.titre.toLowerCase()}`, description: [e.detail, ...precisions].join(' — '), duration: 8 });
  }, [modal, montrerLesErreurs, notification, recharger]);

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

  const enregistrer = useCallback(async (): Promise<Enregistrement | null> => {
    if (!definition || occupation) return null;
    if (!creation && enregistrement && modifies.length === 0) {
      message.info('Aucune modification à enregistrer');
      return enregistrement;
    }
    setOccupation('save');
    setSaisie((avant) => ({ ...avant, erreurs: {}, alertes: [] }));
    try {
      let resultat: Enregistrement | null;
      if (creation) {
        resultat = await ecrire(corpsDEcriture(meta, definition.members, valeurs, membresACreer(definition, valeurs, saisie.valeurs)), null);
      } else {
        const corps = corpsDEcriture(meta, definition.members, valeurs, modifies);
        if (enregistrement?._version !== undefined) corps._version = enregistrement._version;
        resultat = await ecrire(corps, id!);
      }
      if (!resultat) return null;
      memoire.setQueryData(cles.enregistrement(cle, entite, resultat.id), resultat);
      if (!creation) oublierLaSaisie();
      void memoire.invalidateQueries({ queryKey: cles.donnees(cle) });
      message.success(creation ? `${definition.label.singular} : création enregistrée` : 'Modifications enregistrées');
      return resultat;
    } catch (e) {
      signaler(e, 'Enregistrement');
      return null;
    } finally {
      setOccupation(null);
    }
  }, [cle, creation, definition, ecrire, enregistrement, entite, id, memoire, message, meta, modifies, occupation, oublierLaSaisie, saisie.valeurs, signaler, valeurs]);

  const supprimer = useCallback(async (ensuite?: () => void): Promise<boolean> => {
    if (!definition || id === null || occupation) return false;
    setOccupation('delete');
    try {
      await api.supprimer(entite, id);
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
      signaler(e, 'Suppression');
      return false;
    } finally {
      setOccupation(null);
    }
  }, [api, cle, definition, entite, id, memoire, message, occupation, oublierLaSaisie, signaler]);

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
  }, [api, cle, definition, ecrire, enregistrement, entite, id, memoire, meta, modifies, montrerLesErreurs, occupation, oublierLaSaisie, signaler, valeurs]);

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
      definir,
      enregistrer,
      supprimer,
      declencher,
      abandonner: oublierLaSaisie,
      recharger,
    };
  }, [actif, creation, creationInterdite, declencher, defauts.error, defauts.isPending, definir, definition, enregistrement, enregistrer, entite, id, lecture.error, lecture.isPending, modifies.length, occupation, oublierLaSaisie, recharger, saisie.alertes, saisie.erreurs, supprimer, valeurs]);
}
