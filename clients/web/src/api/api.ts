// Opérations du contrat d'API (docs/contrat-api.md), une méthode par point d'entrée.
import { ClientHttp, type ValeurDeRequete } from './client';
import type { Question, Reponse as ReponseAPourquoi } from '../essai/pourquoi';
import type {
  Agregat, ChangementDeParametre, Enregistrement, EntreeDeModification, EntreeDHistorique, ErreurDeChamp, Fichier, FichierRecu, MetaApplication, MetaPublique, MetaSession, Notification, Page,
  Acteur, ListeDesReprises, LotDeReprise, NouveauRemplacement, Parametre, ParametresDeListe, ParametresDAgregat, ParametresDExport, PartieNonImplementee, PermissionsDeCreation, Persona, Reference, Remplacement, Tache, Valeurs,
} from './types';

/** « module:Nom » → { module, nom }. */
export function decouperReference(ref: Reference): { module: string; nom: string } {
  const i = ref.indexOf(':');
  if (i <= 0 || i === ref.length - 1) throw new Error(`référence non qualifiée : ${ref}`);
  return { module: ref.slice(0, i), nom: ref.slice(i + 1) };
}

const segment = (s: string) => encodeURIComponent(s);

/** Corps d'une transition : les attributs exigés (s'il y en a) et la version lue. */
function corpsDeTransition(corps: { values?: Valeurs; _version?: number }): { values?: Valeurs; _version?: number } {
  const envoi: { values?: Valeurs; _version?: number } = {};
  if (corps.values && Object.keys(corps.values).length) envoi.values = corps.values;
  if (corps._version !== undefined) envoi._version = corps._version;
  return envoi;
}

/** Chemin des données d'une entité : /data/{module}/{Entité}. */
export function cheminDesDonnees(entite: Reference): string {
  const { module, nom } = decouperReference(entite);
  return `/data/${segment(module)}/${segment(nom)}`;
}

/** Chemin d'un paramètre applicatif : /settings/{module}/{nom}. */
export function cheminDuParametre(ref: Reference): string {
  const { module, nom } = decouperReference(ref);
  return `/settings/${segment(module)}/${segment(nom)}`;
}

/** Chemin d'une reprise de données : /imports/{module}/{nom}. */
export function cheminDeReprise(ref: string): string {
  const { module, nom } = decouperReference(ref);
  return `/imports/${segment(module)}/${segment(nom)}`;
}

/** Paramètres d'une liste, tels qu'ils s'écrivent dans l'URL. */
export function requeteDeListe(parametres: ParametresDeListe = {}): Record<string, ValeurDeRequete> {
  return {
    page: parametres.page,
    size: parametres.size,
    sort: parametres.sort?.length ? parametres.sort.join(',') : undefined,
    q: parametres.q?.trim() || undefined,
    filter: parametres.filter === undefined || parametres.filter === null ? undefined : JSON.stringify(parametres.filter),
    fields: parametres.fields?.length ? parametres.fields.join(',') : undefined,
    screen: parametres.screen,
  };
}

/** Paramètres d'un agrégat, tels qu'ils s'écrivent dans l'URL (listes séparées par des virgules). */
export function requeteDAgregat(parametres: ParametresDAgregat): Record<string, ValeurDeRequete> {
  return {
    source: parametres.source,
    group: parametres.group?.length ? parametres.group.join(',') : undefined,
    measure: parametres.measure.join(','),
    sort: parametres.sort?.length ? parametres.sort.join(',') : undefined,
    limit: parametres.limit,
    filter: parametres.filter === undefined || parametres.filter === null ? undefined : JSON.stringify(parametres.filter),
  };
}

export class Api {
  constructor(readonly http: ClientHttp) {}

  // ---- métadonnées
  metaPublique(signal?: AbortSignal): Promise<MetaPublique> {
    return this.http.appeler('GET', '/meta/public', { anonyme: true, signal });
  }

  metaSession(signal?: AbortSignal): Promise<MetaSession> {
    return this.http.get('/meta/session', undefined, signal);
  }

  metaApplication(signal?: AbortSignal): Promise<MetaApplication> {
    return this.http.get('/meta/app', undefined, signal);
  }

  // ---- données
  lister(entite: Reference, parametres?: ParametresDeListe, signal?: AbortSignal): Promise<Page<Enregistrement>> {
    return this.http.get(cheminDesDonnees(entite), requeteDeListe(parametres), signal);
  }

  /** Regroupements et mesures sur les enregistrements que voit l'utilisateur. */
  agreger(entite: Reference, parametres: ParametresDAgregat, signal?: AbortSignal): Promise<Agregat> {
    return this.http.get(`${cheminDesDonnees(entite)}/aggregate`, requeteDAgregat(parametres), signal);
  }

  lire(entite: Reference, id: string, signal?: AbortSignal): Promise<Enregistrement> {
    return this.http.get(`${cheminDesDonnees(entite)}/${segment(id)}`, undefined, signal);
  }

  /** Document d'un enregistrement, à la demande (PDF « Document non définitif »), lu comme un fichier. */
  document(entite: Reference, id: string, nom: string, signal?: AbortSignal): Promise<Blob> {
    return this.http.appeler('GET', `${cheminDesDonnees(entite)}/${segment(id)}/_documents/${segment(nom)}`, { brut: true, signal });
  }

  /** Historique des actes du cycle de vie d'un enregistrement, le plus ancien d'abord (permis à qui lit l'enregistrement). */
  historique(entite: Reference, id: string, parametres: { page?: number; size?: number } = {}, signal?: AbortSignal): Promise<Page<EntreeDHistorique>> {
    return this.http.get(`${cheminDesDonnees(entite)}/${segment(id)}/_history`, parametres, signal);
  }

  /** Journal des modifications d'un enregistrement et de ses lignes (droit history). */
  modifications(entite: Reference, id: string, parametres: { page?: number; size?: number; order?: 'asc' | 'desc'; kind?: string } = {}, signal?: AbortSignal): Promise<Page<EntreeDeModification>> {
    return this.http.get(`${cheminDesDonnees(entite)}/${segment(id)}/_changes`, parametres, signal);
  }

  /** Suppressions et exports d'une entité (droit history, sans filtre, sur toutes les structures). */
  sorties(entite: Reference, parametres: { page?: number; size?: number; order?: 'asc' | 'desc'; kind: string }, signal?: AbortSignal): Promise<Page<EntreeDeModification>> {
    return this.http.get(`${cheminDesDonnees(entite)}/_changes`, parametres, signal);
  }

  /** Valeurs par défaut d'un nouvel enregistrement, et `_allowed` : ce qu'on peut faire d'un enregistrement neuf. */
  defauts(entite: Reference, signal?: AbortSignal): Promise<Valeurs & { _allowed?: PermissionsDeCreation }> {
    return this.http.get(`${cheminDesDonnees(entite)}/defaults`, undefined, signal);
  }

  /** Crée ; avec une transition, crée puis la déclenche dans la même transaction (rien n'est créé au moindre refus). */
  creer(entite: Reference, valeurs: Valeurs, transition?: string): Promise<Enregistrement> {
    return this.http.appeler('POST', cheminDesDonnees(entite), { corps: valeurs, requete: transition ? { transition } : undefined });
  }

  modifier(entite: Reference, id: string, valeurs: Valeurs): Promise<Enregistrement> {
    return this.http.patch(`${cheminDesDonnees(entite)}/${segment(id)}`, valeurs);
  }

  /** Valide un enregistrement sans l'enregistrer (avec id : une modification) ; rend les erreurs de validation. */
  async valider(entite: Reference, valeurs: Valeurs, signal?: AbortSignal): Promise<ErreurDeChamp[]> {
    const reponse = await this.http.post<{ errors?: ErreurDeChamp[] }>(`${cheminDesDonnees(entite)}/validate`, valeurs, signal);
    return Array.isArray(reponse?.errors) ? reponse.errors : [];
  }

  /**
   * Création suivie d'une transition, jouée à blanc : rend les erreurs de validation ; les autres refus
   * (garde 409, permission 403, transition inconnue 400) sont des ErreurApi.
   */
  async validerCreationEtTransition(entite: Reference, valeurs: Valeurs, transition: string): Promise<ErreurDeChamp[]> {
    const reponse = await this.http.appeler<{ errors?: ErreurDeChamp[] }>('POST', `${cheminDesDonnees(entite)}/validate`, { corps: valeurs, requete: { transition } });
    return Array.isArray(reponse?.errors) ? reponse.errors : [];
  }

  /** Validation d'une étape d'assistant : les erreurs jugeables aux étapes 1 à n, chacune avec son étape. */
  async validerEtape(ecran: Reference, etape: number, valeurs: Valeurs, signal?: AbortSignal): Promise<ErreurDeChamp[]> {
    const { module, nom } = decouperReference(ecran);
    const reponse = await this.http.appeler<{ errors?: ErreurDeChamp[] }>('POST', `/screens/${segment(module)}/${segment(nom)}/validate`, { corps: valeurs, requete: { step: etape }, signal });
    return Array.isArray(reponse?.errors) ? reponse.errors : [];
  }

  supprimer(entite: Reference, id: string): Promise<void> {
    return this.http.supprimer(`${cheminDesDonnees(entite)}/${segment(id)}`);
  }

  /** Enregistrements liés par une relation vers plusieurs éléments. */
  lies(entite: Reference, id: string, relation: string, parametres?: ParametresDeListe, signal?: AbortSignal): Promise<Page<Enregistrement>> {
    return this.http.get(`${cheminDesDonnees(entite)}/${segment(id)}/${segment(relation)}`, requeteDeListe(parametres), signal);
  }

  /** Déclenche une transition ; rend l'enregistrement, ou { id } s'il n'est plus visible pour l'appelant. */
  declencher(entite: Reference, id: string, transition: string, corps: { values?: Valeurs; _version?: number }): Promise<Enregistrement> {
    return this.http.post(`${cheminDesDonnees(entite)}/${segment(id)}/transitions/${segment(transition)}`, corpsDeTransition(corps));
  }

  /**
   * Validation à blanc d'une transition : mêmes contrôles que pour la déclencher, rien n'est enregistré.
   * Rend les erreurs de validation ; les autres refus (403, 404, 409) sont des ErreurApi.
   */
  async validerTransition(entite: Reference, id: string, transition: string, corps: { values?: Valeurs; _version?: number }): Promise<ErreurDeChamp[]> {
    const reponse = await this.http.post<{ errors?: ErreurDeChamp[] }>(`${cheminDesDonnees(entite)}/${segment(id)}/transitions/${segment(transition)}/validate`, corpsDeTransition(corps));
    return Array.isArray(reponse?.errors) ? reponse.errors : [];
  }

  /**
   * Conditions d'affichage d'un écran (attribut when) et valeurs des membres calculés qu'il montre, évaluées sur les
   * valeurs en cours de saisie.
   */
  async conditions(ecran: Reference, valeurs: Valeurs, signal?: AbortSignal): Promise<{ conditions: Record<string, boolean>; computed: Valeurs }> {
    const { module, nom } = decouperReference(ecran);
    const reponse = await this.http.post<{ conditions?: Record<string, boolean>; computed?: Valeurs }>(`/screens/${segment(module)}/${segment(nom)}/conditions`, valeurs, signal);
    return { conditions: reponse?.conditions ?? {}, computed: reponse?.computed ?? {} };
  }

  /** Exporte un tableau d'un écran : le serveur relit toutes ses lignes et écrit le fichier. */
  exporter(ecran: Reference, parametres: ParametresDExport, signal?: AbortSignal): Promise<FichierRecu> {
    const { module, nom } = decouperReference(ecran);
    const { filter, q, sort } = requeteDeListe({ filter: parametres.filter, q: parametres.q, sort: parametres.sort });
    return this.http.appeler('GET', `/screens/${segment(module)}/${segment(nom)}/export`, { requete: { format: parametres.format, table: parametres.table, filter, q, sort }, nomme: true, signal });
  }

  // ---- workflow
  taches(parametres: { page?: number; size?: number } = {}, signal?: AbortSignal): Promise<Page<Tache>> {
    return this.http.get('/tasks', parametres, signal);
  }

  async nombreDeTaches(signal?: AbortSignal): Promise<number> {
    return (await this.http.get<{ count: number }>('/tasks/count', undefined, signal)).count;
  }

  // ---- remplacements (routes servies seulement si un circuit admet un remplaçant)
  /** Remplacements donnés et reçus par l'utilisateur ; geres : ceux des modules dont il gère les remplacements. */
  remplacements(parametres: { page?: number; size?: number; geres?: boolean } = {}, signal?: AbortSignal): Promise<Page<Remplacement>> {
    return this.http.get('/replacements', { page: parametres.page, size: parametres.size, scope: parametres.geres ? 'managed' : undefined }, signal);
  }

  nommerUnRemplacant(corps: NouveauRemplacement): Promise<Remplacement> {
    return this.http.post('/replacements', corps);
  }

  arreterUnRemplacement(id: string): Promise<Remplacement> {
    return this.http.post(`/replacements/${segment(id)}/stop`);
  }

  /** Personnes de l'annuaire dont le nom contient le texte (deux lettres au moins) ; absente : la personne à remplacer. */
  async candidatsAuRemplacement(q: string, parametres: { absente?: boolean; modules?: string[] } = {}, signal?: AbortSignal): Promise<Acteur[]> {
    const requete = { q, role: parametres.absente ? 'absent' : undefined, modules: parametres.modules?.length ? parametres.modules.join(',') : undefined };
    return (await this.http.get<{ items: Acteur[] }>('/replacements/candidates', requete, signal)).items;
  }

  // ---- paramètres applicatifs (routes servies seulement si le modèle en déclare)
  /** Tous les paramètres, lisibles par tout utilisateur connecté, dans l'ordre du modèle. */
  async parametres(signal?: AbortSignal): Promise<Parametre[]> {
    return (await this.http.get<{ items: Parametre[] }>('/settings', undefined, signal)).items;
  }

  /** Change la valeur ; la version lue fait refuser (409) un changement fait entre-temps par un autre. */
  modifierParametre(ref: Reference, valeur: unknown, version: number): Promise<Parametre> {
    return this.http.appeler('PUT', cheminDuParametre(ref), { corps: { value: valeur, _version: version } });
  }

  /** Ramène le paramètre à son défaut. */
  revenirAuDefaut(ref: Reference, version: number): Promise<Parametre> {
    return this.http.appeler('DELETE', cheminDuParametre(ref), { corps: { _version: version } });
  }

  /** Journal du paramètre, le plus récent d'abord ; réservé au droit write (403 sinon). */
  journalDuParametre(ref: Reference, parametres: { page?: number; size?: number } = {}, signal?: AbortSignal): Promise<Page<ChangementDeParametre>> {
    return this.http.get(`${cheminDuParametre(ref)}/history`, parametres, signal);
  }

  // ---- notifications
  notifications(parametres: { page?: number; size?: number; unread?: boolean } = {}, signal?: AbortSignal): Promise<Page<Notification>> {
    return this.http.get('/notifications', { page: parametres.page, size: parametres.size, unread: parametres.unread ? 'true' : undefined }, signal);
  }

  /** Une notification de l'utilisateur ; aussi celle du seul canal email, que la liste ne montre pas. */
  notification(id: string, signal?: AbortSignal): Promise<Notification> {
    return this.http.get(`/notifications/${segment(id)}`, undefined, signal);
  }

  async nombreDeNotifications(signal?: AbortSignal): Promise<number> {
    return (await this.http.get<{ count: number }>('/notifications/count', undefined, signal)).count;
  }

  marquerLue(id: string): Promise<void> {
    return this.http.post(`/notifications/${segment(id)}/read`);
  }

  // ---- fichiers
  /** Dépose un fichier ; entity et attribute font contrôler accept et maxSize par le serveur. */
  deposer(fichier: File, attache?: { entite: Reference; attribut: string }): Promise<Fichier> {
    const formulaire = new FormData();
    // Les champs de contrôle d'abord, le fichier ensuite : un serveur peut alors refuser sans tout lire.
    if (attache) {
      formulaire.append('entity', attache.entite);
      formulaire.append('attribute', attache.attribut);
    }
    formulaire.append('file', fichier, fichier.name);
    return this.http.appeler('POST', '/files', { formulaire });
  }

  /** Contenu d'un fichier (l'authentification passe par un en-tête : une simple adresse ne suffit pas). */
  telecharger(id: string, signal?: AbortSignal): Promise<Blob> {
    return this.http.appeler('GET', `/files/${segment(id)}`, { brut: true, signal });
  }

  // ---- reprise de données (docs/contrat-api.md, « Reprise de données »)
  reprises(signal?: AbortSignal): Promise<ListeDesReprises> {
    return this.http.get('/imports', undefined, signal);
  }

  /** Contrôle à blanc d'un fichier : rend le lot contrôlé et la première page de ses lignes refusées. */
  controlerUnFichier(reprise: string, fichier: Blob, nom: string): Promise<LotDeReprise> {
    const formulaire = new FormData();
    formulaire.append('file', fichier, nom);
    return this.http.appeler('POST', `${cheminDeReprise(reprise)}/check`, { formulaire });
  }

  lotsDeReprise(reprise: string, parametres: { page?: number; size?: number } = {}, signal?: AbortSignal): Promise<Page<LotDeReprise>> {
    return this.http.get(`${cheminDeReprise(reprise)}/runs`, { page: parametres.page, size: parametres.size }, signal);
  }

  lotDeReprise(reprise: string, lot: string, parametres: { outcome?: string; column?: string; page?: number; size?: number } = {}, signal?: AbortSignal): Promise<LotDeReprise> {
    return this.http.get(`${cheminDeReprise(reprise)}/runs/${segment(lot)}`, { ...parametres }, signal);
  }

  /** Application tout ou rien : le même fichier et l'empreinte du plan confirmé. */
  appliquerUnLot(reprise: string, lot: string, fichier: Blob, nom: string, plan: string): Promise<LotDeReprise> {
    const formulaire = new FormData();
    formulaire.append('plan', plan);
    formulaire.append('file', fichier, nom);
    return this.http.appeler('POST', `${cheminDeReprise(reprise)}/runs/${segment(lot)}/apply`, { formulaire });
  }

  /** Compte rendu CSV d'un lot, sans valeur de cellule. */
  compteRenduDuLot(reprise: string, lot: string, signal?: AbortSignal): Promise<Blob> {
    return this.http.appeler('GET', `${cheminDeReprise(reprise)}/runs/${segment(lot)}/report`, { brut: true, signal });
  }

  // ---- mode essai
  async personas(signal?: AbortSignal): Promise<Record<string, Persona>> {
    return (await this.http.appeler<{ personas: Record<string, Persona> }>('GET', '/essai/personas', { anonyme: true, signal })).personas;
  }

  /** Avance l'horloge de l'essai d'une durée ISO 8601 (PT1H, P1D) ; rend le nouvel instant. */
  async avancerHorloge(duree: string): Promise<string> {
    return (await this.http.appeler<{ instant: string }>('POST', '/essai/horloge', { anonyme: true, corps: { avancer: duree } })).instant;
  }

  /** « Pourquoi ? » : réponse du studio qui mène l'essai (src/essai/pourquoi.tsx). */
  async pourquoi(question: Question, signal?: AbortSignal): Promise<ReponseAPourquoi> {
    return this.http.post<ReponseAPourquoi>('/essai/pourquoi', question, signal);
  }

  /** Ce que la personne ne voit pas sur un écran, et que la page ne peut pas savoir. */
  async absentsDeLEcran(question: Question, signal?: AbortSignal): Promise<(Pick<Question, 'sujet' | 'champ' | 'transition' | 'operation'> & { libelle: string })[]> {
    return (await this.http.post<{ absents: (Question & { libelle: string })[] }>('/essai/pourquoi', question, signal)).absents;
  }

  /** Correction nommée par la réponse : le studio la recalcule, l'écrit au brouillon, et l'essai la suit. */
  async corriger(demande: Question & { cle: string }): Promise<{ libelle: string; raison?: string; annuler: { numero: number; brouillon: string } | null }> {
    return this.http.post('/essai/corriger', demande);
  }

  async annulerLaCorrection(saisie: { numero: number; brouillon: string }): Promise<void> {
    await this.http.post('/essai/annuler', saisie);
  }

  /** Instant de l'horloge de l'essai ; reelle : elle n'est pas figée et suit l'heure réelle. */
  async lireHorloge(signal?: AbortSignal): Promise<{ instant: string; reelle: boolean }> {
    const { instant, frozen } = await this.http.appeler<{ instant: string; frozen: boolean }>('GET', '/essai/horloge', { anonyme: true, signal });
    return { instant, reelle: !frozen };
  }

  /** Recharge le jeu d'essai ; rend l'instant de l'horloge. */
  async reinitialiser(): Promise<string> {
    return (await this.http.appeler<{ instant: string }>('POST', '/essai/reinitialiser', { anonyme: true, corps: {} })).instant;
  }

  async nonImplementes(signal?: AbortSignal): Promise<PartieNonImplementee[]> {
    return (await this.http.appeler<{ items: PartieNonImplementee[] }>('GET', '/essai/non-implementes', { anonyme: true, signal })).items;
  }
}
