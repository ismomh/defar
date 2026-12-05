// Joueur de scénarios à l'écran : il déroule les scénarios d'acceptation du modèle (scenarios.json)
// à travers l'interface, comme le ferait une personne. Chaque étape « as / action / expect » est faite
// par des clics et des saisies, et constatée sur ce que la page affiche (boutons présents ou absents,
// messages de refus, états, circuit d'approbation, notifications). Ce qui ne peut pas se faire ou se
// voir à l'écran est fait par l'API, comme l'exécuteur de référence, et consigné comme tel : le
// compte rendu dit, étape par étape, ce qui a été joué à l'écran et ce qui ne l'a pas été.
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

// Le modèle résolu et les scénarios sont lus tels quels : leur forme est celle de la fabrique.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Objet = Record<string, any>;
type Designation = string | { entity: string; key: string | number };
interface Instance { entity: string; id: string }

export interface Etape extends Objet {
  label?: string;
  as?: string;
  expect?: Objet;
}
export interface Scenario { id: string; label: string; at?: string; given?: Objet[]; steps: Etape[] }

/** « ecran » : fait et vu dans la page. « indirect » : le refus se voit à ce que la page ne propose pas l'action. « api » : hors de l'écran. */
export type Mode = 'ecran' | 'indirect' | 'api';
export interface Constat { etape: number; quoi: string; mode: Mode; detail: string }

interface Reponse { methode: string; url: string; status: number; corps: Objet | null }
interface Emplacement { nom: string; attributs: Objet; onglets: string[]; ferme: boolean; titre: boolean }

const SAISIES = new Set(['field', 'input', 'select', 'checkbox', 'radio', 'switch']);
const estObjet = (v: unknown): v is Objet => v !== null && typeof v === 'object' && !Array.isArray(v);
const estRef = (v: unknown): v is { ref: string } => estObjet(v) && typeof v.ref === 'string' && Object.keys(v).length === 1;
const cheminDe = (ref: string) => `/api/data/${ref.replace(':', '/')}`;
const adresseDe = (ecran: string, suite = '') => `/e/${ecran.replace(':', '/')}${suite}`;
const basic = (persona: string) => `Basic ${Buffer.from(`${persona}:essai`).toString('base64')}`;
const propre = (t: string) => t.replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Tous les composants d'un contenu d'écran (format JSON de wf), avec les onglets qui les contiennent. */
function parcourir(contenu: unknown, visiter: (e: Emplacement) => void, contexte: Omit<Emplacement, 'nom' | 'attributs'> = { onglets: [], ferme: false, titre: false }): void {
  if (Array.isArray(contenu)) {
    for (const n of contenu) parcourir(n, visiter, contexte);
    return;
  }
  if (!estObjet(contenu)) return;
  const cles = Object.keys(contenu);
  if (cles.length !== 1) return;
  const nom = cles[0]!.replace(/^wf-/, '');
  const corps = contenu[cles[0]!];
  const attributs: Objet = estObjet(corps) ? corps : {};
  visiter({ nom, attributs, ...contexte });
  const interieur = {
    onglets: nom === 'tab' ? [...contexte.onglets, String(attributs.label ?? '')] : contexte.onglets,
    ferme: contexte.ferme || ((nom === 'modal' || nom === 'drawer') && attributs.closed === true),
    titre: contexte.titre || nom === 'heading',
  };
  if (Array.isArray(corps)) parcourir(corps, visiter, interieur);
  else if (estObjet(corps)) {
    parcourir(corps.content, visiter, interieur);
    if (estObjet(corps.slots)) for (const c of Object.values(corps.slots)) parcourir(c, visiter, interieur);
  }
}

function emplacements(ecran: Objet, garder: (e: Emplacement) => boolean): Emplacement[] {
  const trouves: Emplacement[] = [];
  parcourir(ecran.content, (e) => { if (garder(e)) trouves.push(e); });
  return trouves;
}

/** Tableau principal d'un écran pour une entité : le premier tableau lié qui l'affiche, hors relations. */
function tableauPrincipal(ecran: Objet, entite: string): Emplacement | null {
  return emplacements(ecran, (e) => (e.nom === 'table' || e.nom === 'list') && Array.isArray(e.attributs.bind) && !e.attributs.relation && (e.attributs.entity ?? ecran.entity) === entite)[0] ?? null;
}

/** Motifs d'un refus : code du problème, codes de ses erreurs, règles en cause (avec et sans module). */
function motifs(probleme: Objet | null): string[] {
  const erreurs: Objet[] = Array.isArray(probleme?.errors) ? probleme.errors : [];
  return [...new Set([probleme?.code, ...erreurs.map((e) => e.code), ...erreurs.flatMap((e) => (e.rule ? [e.rule, String(e.rule).split(':').pop()] : []))].filter(Boolean))] as string[];
}

/** Premier nombre écrit dans un texte français (« 21 476,55 F CFA » → 21476.55). */
export function lireNombre(texte: string): number | null {
  const m = /-?\d[\d ]*(?:,\d+)?/.exec(propre(texte).replace(/−/g, '-'));
  return m ? Number(m[0].replace(/ /g, '').replace(',', '.')) : null;
}

export class Joueur {
  readonly constats: Constat[] = [];
  private noms = new Map<string, Instance>();
  private persona: string | null = null;
  private metas = new Map<string, Objet>();
  private reponses: Reponse[] = [];
  private reperes = { notifications: 0, evenements: 0, echecs: 0 };
  private rang = 0;
  private readonly fuseau: string;
  private readonly personaDe: Map<string, string>;

  constructor(
    private readonly page: Page,
    private readonly request: APIRequestContext,
    private readonly modele: Objet,
    private readonly essai: Objet,
    /** Réponses d'erreur que le navigateur consignera dans sa console et qui sont attendues. */
    private readonly tolerer: (status: number, adresse?: string) => void,
  ) {
    this.fuseau = modele.app.locale?.timezone ?? 'UTC';
    this.personaDe = new Map(Object.entries(essai.personas ?? {}).map(([id, p]) => [(p as Objet).login ?? id, id]));
    page.on('response', (r) => {
      const methode = r.request().method();
      const url = new URL(r.url()).pathname;
      if (!url.startsWith('/api/data/') || (methode === 'GET' && r.status() < 400)) return;
      const reponse: Reponse = { methode, url, status: r.status(), corps: null };
      this.reponses.push(reponse);
      r.json().then((c) => { reponse.corps = c as Objet; }, () => undefined);
    });
    // Quitter une page dont la saisie n'est pas enregistrée : le navigateur demande, on confirme.
    page.on('dialog', (d) => { void d.accept().catch(() => undefined); });
  }

  // ---------------------------------------------------------------- accès direct (mise en place, observation)

  private async appel(methode: string, chemin: string, options: { persona?: string | null; corps?: unknown; requete?: Objet } = {}): Promise<{ status: number; corps: Objet | null }> {
    const requete = Object.fromEntries(Object.entries(options.requete ?? {}).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));
    const r = await this.request.fetch(chemin, {
      method: methode,
      headers: options.persona ? { authorization: basic(options.persona) } : {},
      data: options.corps === undefined ? undefined : options.corps,
      params: requete,
      failOnStatusCode: false,
    });
    const texte = await r.text();
    let corps: Objet | null = null;
    try { corps = texte === '' ? null : JSON.parse(texte) as Objet; } catch { corps = { code: 'internal', detail: texte.slice(0, 300) }; }
    return { status: r.status(), corps };
  }

  private async exiger(methode: string, chemin: string, options: Parameters<Joueur['appel']>[2], quoi: string): Promise<Objet> {
    const r = await this.appel(methode, chemin, options);
    if (r.status >= 400) throw new Error(`${quoi} : ${r.corps?.code} — ${r.corps?.detail}`);
    return r.corps ?? {};
  }

  private async nouveaux(journal: 'notifications' | 'evenements' | 'echecs'): Promise<Objet[]> {
    const lu = await this.exiger('GET', `/api/essai/${journal}`, { requete: { depuis: this.reperes[journal] } }, `journal ${journal}`);
    this.reperes[journal] = lu.total;
    return lu.items as Objet[];
  }

  private async cible(d: Designation): Promise<Instance> {
    if (typeof d === 'string') {
      const connue = this.noms.get(d);
      if (!connue) throw new Error(`« ${d} » ne désigne aucune instance du scénario`);
      return connue;
    }
    const r = await this.exiger('POST', '/api/essai/resoudre', { corps: d }, `« ${d.key} » (${d.entity})`);
    return { entity: d.entity, id: r.id };
  }

  private async lien(ref: string, valeur: unknown): Promise<Instance | null> {
    if (valeur === null || valeur === undefined) return null;
    if (estRef(valeur)) return this.cible(valeur.ref);
    return this.cible({ entity: ref, key: valeur as string });
  }

  /** Texte qui désigne un enregistrement à l'écran (_display), lu sans contrôle de droits. */
  private async designation(instance: Instance): Promise<string> {
    const affichage = this.modele.entities[instance.entity]?.display;
    if (!affichage) return instance.id;
    const etat = await this.exiger('POST', '/api/essai/observer', { corps: { ...instance, paths: [affichage] } }, 'observation');
    const v = etat.values?.[affichage];
    return estObjet(v) ? String(v._display ?? '') : String(v ?? '');
  }

  /** Valeurs d'un scénario (relations par clé métier ou { ref }) → valeurs de l'API (identifiants). */
  private async valeursPour(ref: string, valeurs: Objet = {}): Promise<Objet> {
    const e = this.modele.entities[ref];
    const sortie: Objet = {};
    for (const [nom, v] of Object.entries(valeurs)) {
      const m = e?.members[nom];
      if (!m) throw new Error(`« ${nom} » n'est pas un attribut de ${ref}`);
      if (m.kind !== 'relation') sortie[nom] = v;
      else if (m.composition) sortie[nom] = await Promise.all(((v ?? []) as Objet[]).map((ligne) => this.valeursPour(m.target, Object.fromEntries(Object.entries(ligne).filter(([k]) => k !== '_ref')))));
      else if (Array.isArray(v)) sortie[nom] = await Promise.all(v.map(async (x) => (await this.lien(m.target, x))?.id ?? null));
      else sortie[nom] = (await this.lien(m.target, v))?.id ?? null;
    }
    return sortie;
  }

  private async meta(persona: string): Promise<Objet> {
    let m = this.metas.get(persona);
    if (!m) {
      m = await this.exiger('GET', '/api/meta/app', { persona }, `métadonnées de ${persona}`);
      this.metas.set(persona, m);
    }
    return m;
  }

  /** Nom affiché de l'utilisateur, relu à chaque fois : il change si sa fiche disparaît. */
  private async nomDe(persona: string): Promise<string> {
    const s = await this.exiger('GET', '/api/meta/session', { persona }, `session de ${persona}`);
    return String(s.label);
  }

  private note(quoi: string, mode: Mode, detail: string): void {
    this.constats.push({ etape: this.rang, quoi, mode, detail });
  }

  // ---------------------------------------------------------------- gestes

  async preparer(scenario: Scenario): Promise<void> {
    const depart = await this.exiger('POST', '/api/essai/reinitialiser', { corps: { clock: scenario.at ?? this.essai.clock ?? undefined, given: scenario.given ?? [] } }, 'mise en place du jeu d\'essai');
    for (const [nom, c] of Object.entries(depart.refs ?? {})) this.noms.set(nom, c as Instance);
    for (const journal of ['notifications', 'evenements', 'echecs'] as const) await this.nouveaux(journal);
  }

  /** Prend la place d'un persona : écran de connexion la première fois, barre du mode essai ensuite. */
  private async incarner(persona: string): Promise<void> {
    if (this.persona === persona) return;
    const nom = await this.nomDe(persona);
    const compte = this.page.getByRole('button', { name: `Compte de ${nom}`, exact: true });
    if (this.persona === null) {
      await this.page.goto('/');
      await this.page.locator(`[data-persona="${persona}"]`).click();
    } else {
      // La page reste où elle est : un enregistrement que le nouveau persona ne voit pas lui est
      // « introuvable » (404 attendu pour cette seule adresse).
      const ouvert = /^\/e\/[^/]+\/[^/]+\/([^/]+)$/.exec(new URL(this.page.url()).pathname)?.[1];
      if (ouvert && ouvert !== 'nouveau') this.tolerer(404, `/${ouvert}`);
      await this.page.getByRole('combobox', { name: 'Persona courant' }).click();
      await this.page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: this.essai.personas[persona].label }).first().click();
      const accord = this.page.getByRole('dialog').filter({ hasText: 'Changer de persona ?' });
      await expect(compte.or(accord).first()).toBeVisible();
      if (await accord.isVisible()) await accord.getByRole('button', { name: 'Continuer' }).click();
    }
    await expect(compte).toBeVisible();
    this.persona = persona;
  }

  private racine(): Locator {
    return this.page.locator('[data-ecran]');
  }

  /** Attend que la page ait fini d'écrire et de relire. */
  private async repos(): Promise<void> {
    await expect(this.page.locator('[data-ecran][aria-busy="true"], .df-ecran[aria-busy="true"]')).toHaveCount(0);
  }

  /** Écrans du persona qui montrent un enregistrement de l'entité, ceux qui portent le bouton voulu d'abord. */
  private ecransPour(meta: Objet, entite: string, besoin?: { transition?: string; operation?: string }): string[] {
    const rang = (e: Objet) => ({ form: 0, wizard: 0, masterDetail: 1, list: 3 } as Objet)[e.template] ?? 2;
    const porte = (e: Objet) => !besoin || emplacements(e, (x) => x.nom === 'button' && !x.ferme && (besoin.transition ? x.attributs.transition === besoin.transition : x.attributs.operation === besoin.operation)).length > 0;
    return Object.entries(meta.screens as Record<string, Objet>)
      .filter(([, e]) => e.entity === entite && ['form', 'wizard', 'masterDetail', 'list'].includes(e.template))
      .filter(([, e]) => e.template !== 'list' || tableauPrincipal(e, entite) !== null)
      .sort(([, a], [, b]) => (Number(!porte(a)) - Number(!porte(b))) || rang(a) - rang(b))
      .map(([ref]) => ref);
  }

  /** Ouvre un enregistrement par son adresse ; rend « ouvert », « introuvable », « refuse » ou « sans-ecran ». */
  private async ouvrir(instance: Instance, besoin?: { transition?: string; operation?: string }): Promise<{ etat: 'ouvert' | 'introuvable' | 'refuse' | 'sans-ecran'; ecran: Objet | null; ref: string | null }> {
    const meta = await this.meta(this.persona!);
    const ref = this.ecransPour(meta, instance.entity, besoin)[0];
    if (!ref) return { etat: 'sans-ecran', ecran: null, ref: null };
    const ecran = meta.screens[ref] as Objet;
    const dejaLa = this.page.locator(`[data-ecran="${ref}"][data-enregistrement="${instance.id}"]`);
    if (!(await dejaLa.count()) || !this.page.url().endsWith(instance.id)) await this.page.goto(adresseDe(ref, `/${instance.id}`));
    const erreur = this.page.locator('.df-erreur-de-page');
    await expect(dejaLa.or(erreur).first()).toBeVisible();
    if (await erreur.isVisible()) {
      const texte = propre(await erreur.innerText());
      return { etat: /introuvable/i.test(texte) ? 'introuvable' : 'refuse', ecran, ref };
    }
    await this.repos();
    return { etat: 'ouvert', ecran, ref };
  }

  private async activerOnglets(labels: string[]): Promise<void> {
    for (const label of labels) {
      const onglet = this.racine().locator('[role="tab"]').filter({ hasText: label }).first();
      if ((await onglet.getAttribute('aria-selected')) !== 'true') await onglet.click();
    }
  }

  /** Champ de l'écran lié à un attribut, amené à l'affichage (onglet ouvert) ; null si l'écran ne le montre pas. */
  private async champ(ecran: Objet, bind: string, options: { titre?: boolean } = {}): Promise<Locator | null> {
    const lies = emplacements(ecran, (e) => !e.ferme && ((SAISIES.has(e.nom) && e.attributs.bind === bind) || (e.nom === 'table' && e.attributs.relation === bind)));
    const choisi = lies.find((e) => !e.titre) ?? (options.titre ? lies[0] : undefined);
    const estGenere = ecran.template === 'list';
    if (!choisi && !estGenere) return null;
    if (choisi) await this.activerOnglets(choisi.onglets);
    if (choisi?.titre) return this.racine().locator(`.df-champ-titre[data-champ="${bind}"]`).first();
    if (choisi?.nom === 'table') return this.racine().locator('.df-composition:visible').first();
    const bloc = this.racine().locator(`.df-champ[data-champ="${bind}"]:visible`).first();
    return (await bloc.count()) ? bloc : null;
  }

  /** Le champ accepte-t-il une saisie ? */
  private async saisissable(bloc: Locator, membre: Objet): Promise<boolean> {
    if (membre.composition) return (await bloc.getByRole('button', { name: 'Ajouter une ligne' }).count()) > 0;
    return (await bloc.locator('.df-valeur').count()) === 0 && (await bloc.locator('input:not([disabled]), textarea:not([disabled]), [role="switch"]').count()) > 0;
  }

  private dateLocale(valeur: string, avecHeure: boolean): string {
    let [date, heure] = [valeur.slice(0, 10), valeur.slice(11, 16)];
    if (/(Z|[+-]\d{2}:\d{2})$/.test(valeur)) {
      const parties = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: this.fuseau, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(valeur)).map((p) => [p.type, p.value]));
      date = `${parties.year}-${parties.month}-${parties.day}`;
      heure = `${parties.hour}:${parties.minute}`;
    }
    const [a, m, j] = date.split('-');
    return avecHeure ? `${j}/${m}/${a} ${heure || '00:00'}` : `${j}/${m}/${a}`;
  }

  private async choisirDansLaListe(zone: Locator, recherche: string | null, libelle: string): Promise<void> {
    const saisie = zone.locator('input').first();
    await saisie.click();
    if (recherche !== null) await saisie.fill(recherche);
    // La liste déroulante de CETTE saisie (aria-controls) : celle d'une saisie voisine peut être
    // encore en train de se refermer.
    const controle = await saisie.getAttribute('aria-controls');
    const listes = controle ? this.page.locator('.ant-select-dropdown').filter({ has: this.page.locator(`[id="${controle}"]`) }) : this.page.locator('.ant-select-dropdown:visible');
    const option = listes.locator('.ant-select-item-option').filter({ hasText: libelle });
    const exacte = option.filter({ has: this.page.getByText(libelle, { exact: true }) });
    await expect(option.first()).toBeVisible();
    await ((await exacte.count()) ? exacte.first() : option.first()).click();
  }

  private async vider(zone: Locator, selecteur: string): Promise<void> {
    const croix = zone.locator(selecteur).first();
    if (!(await croix.count())) return;
    await zone.hover();
    await croix.click({ force: true });
  }

  /** Saisit une valeur dans la zone d'un champ, d'après le type de l'attribut. */
  private async saisir(zone: Locator, membre: Objet, valeur: unknown): Promise<void> {
    if (membre.kind === 'relation') {
      if (membre.relation === 'manyToMany') {
        // On repart d'une sélection vide, puis on choisit chaque élément.
        const retraits = zone.locator('.ant-select-selection-item-remove, .ant-tag-close-icon');
        while (await retraits.count()) await retraits.first().click();
        for (const v of (valeur ?? []) as unknown[]) {
          const cible = await this.lien(membre.target, v);
          const nom = await this.designation(cible!);
          await this.choisirDansLaListe(zone, nom, nom);
        }
        await this.page.keyboard.press('Escape');
        return;
      }
      const cible = await this.lien(membre.target, valeur);
      if (!cible) { await this.vider(zone, '.ant-select-clear'); return; }
      const nom = await this.designation(cible);
      await this.choisirDansLaListe(zone, nom, nom);
      return;
    }
    const saisie = zone.locator('input:not([type="file"]), textarea').first();
    switch (membre.type) {
      case 'boolean': {
        const bascule = zone.locator('[role="switch"], input[type="checkbox"]').first();
        const coche = (await bascule.getAttribute('aria-checked')) === 'true' || await bascule.isChecked().catch(() => false);
        if (coche !== (valeur === true)) await bascule.click();
        return;
      }
      case 'enum': {
        const libelle = (this.modele.enums[membre.enum]?.values as Objet[] | undefined)?.find((v) => v.code === valeur)?.label ?? String(valeur);
        if (await zone.locator('input[type="radio"]').count()) { await zone.getByRole('radio', { name: libelle, exact: true }).check(); return; }
        if (valeur === null) { await this.vider(zone, '.ant-select-clear'); return; }
        await this.choisirDansLaListe(zone, null, libelle);
        return;
      }
      case 'date':
      case 'datetime':
      case 'time': {
        if (valeur === null || valeur === '') { await this.vider(zone, '.ant-picker-clear'); return; }
        const texte = membre.type === 'time' ? String(valeur).slice(0, 5) : this.dateLocale(String(valeur), membre.type === 'datetime');
        await saisie.click();
        await saisie.fill(texte);
        await saisie.press('Enter');
        await expect(saisie).toHaveValue(texte);
        return;
      }
      case 'integer':
      case 'decimal':
      case 'amount':
        await saisie.fill(valeur === null ? '' : String(valeur).replace('.', ','));
        await saisie.blur();
        return;
      default:
        await saisie.fill(valeur === null ? '' : String(valeur));
    }
  }

  /** Saisit les lignes d'une composition : les lignes présentes sont retirées, puis chaque ligne est ajoutée et remplie. */
  private async saisirLignes(bloc: Locator, relation: Objet, lignes: Objet[]): Promise<void> {
    const enfant = this.modele.entities[relation.target];
    const retraits = bloc.getByRole('button', { name: /^Retirer la ligne/ });
    while (await retraits.count()) await retraits.first().click();
    for (const [rang, ligne] of lignes.entries()) {
      await bloc.getByRole('button', { name: 'Ajouter une ligne' }).click();
      const rangee = bloc.locator('tbody tr.ant-table-row').nth(rang);
      for (const [nom, valeur] of Object.entries(ligne)) {
        if (nom === '_ref') continue;
        const membre = enfant.members[nom];
        const cellule = rangee.locator('td').filter({ has: this.page.locator(`[aria-label="${membre.label}, ligne ${rang + 1}"]`) }).first();
        await expect(cellule, `cellule « ${membre.label} » de la ligne ${rang + 1}`).toBeVisible();
        await this.saisir(cellule, membre, valeur);
      }
    }
  }

  /** Attend la prochaine réponse à une écriture (validation refusée, écriture, transition) ou un message de la page. */
  private async issue(depuis: number, filtre: (r: Reponse) => boolean, sinon?: Locator): Promise<Reponse | null> {
    let trouvee: Reponse | undefined;
    await expect.poll(async () => {
      trouvee = this.reponses.slice(depuis).find((r) => r.corps !== null || r.status === 204 ? filtre(r) : false);
      return Boolean(trouvee) || (sinon ? await sinon.isVisible() : false);
    }, { message: 'la page devait répondre à l\'action', timeout: 10_000 }).toBe(true);
    return trouvee ?? null;
  }

  /** Une validation préalable qui a trouvé des erreurs, ou une écriture (réussie ou refusée). */
  private static estIssueDEcriture(r: Reponse): boolean {
    if (r.url.endsWith('/validate')) return r.status >= 400 || (r.corps?.errors?.length ?? 0) > 0;
    return true;
  }

  /**
   * Les messages d'un refus sont-ils affichés ? Un champ en erreur peut être dans un onglet fermé, signalé sur son titre.
   * Le refus d'une transition saisie dans sa fenêtre s'affiche dans cette fenêtre, qui couvre le formulaire.
   */
  private async constaterRefus(probleme: Objet | null, attendu: string | true, quoi: string, fenetre: Locator | null = null): Promise<void> {
    const trouves = motifs(probleme);
    if (typeof attendu === 'string') expect(trouves, `${quoi} : refus attendu « ${attendu} »`).toContain(attendu);
    const messages = ((probleme?.errors ?? []) as Objet[]).map((e) => String(e.message ?? '')).filter(Boolean);
    const textes = messages.length ? messages : [String(probleme?.detail ?? '')].filter(Boolean);
    expect(textes.length, `${quoi} : le refus porte un message`).toBeGreaterThan(0);
    for (const texte of textes) {
      if (fenetre && await fenetre.isVisible()) {
        await expect(fenetre.getByText(texte, { exact: false }).first(), `${quoi} : message de refus affiché dans la fenêtre « ${texte} »`).toBeVisible();
        continue;
      }
      const affiche = this.page.getByText(texte, { exact: false }).filter({ visible: true }).first();
      if (!(await affiche.isVisible())) {
        // Onglets signalés en erreur : on les ouvre jusqu'à voir le message.
        const signales = this.racine().locator('[role="tab"]').filter({ has: this.page.locator('[title="Cet onglet contient des erreurs"]') });
        for (let i = 0; i < await signales.count() && !(await affiche.isVisible()); i += 1) await signales.nth(i).click();
      }
      await expect(affiche, `${quoi} : message de refus affiché « ${texte} »`).toBeVisible();
    }
    if ((probleme?.status ?? 0) >= 400) this.tolerer(probleme!.status);
    this.note(quoi, 'ecran', `refus affiché : ${textes.join(' ; ')}`);
    // L'étape suivante du scénario part de l'état enregistré : la saisie refusée est abandonnée.
    await this.page.reload();
    await this.repos();
  }

  // ---------------------------------------------------------------- actions hors écran

  /** Fait l'action par l'API, comme l'exécuteur de référence, quand l'écran ne la permet pas. */
  private async parApi(etape: Etape, raison: string): Promise<{ status: number; corps: Objet | null; instance: Instance | null }> {
    const persona = etape.as ?? null;
    let r: { status: number; corps: Objet | null };
    let instance: Instance | null = null;
    if (etape.create) {
      r = await this.appel('POST', cheminDe(etape.create), { persona, corps: await this.valeursPour(etape.create, etape.with) });
      if (r.status < 300) instance = { entity: etape.create, id: r.corps!.id };
    } else if (etape.update !== undefined) {
      instance = await this.cible(etape.update);
      r = await this.appel('PATCH', `${cheminDe(instance.entity)}/${instance.id}`, { persona, corps: await this.valeursPour(instance.entity, etape.with) });
    } else if (etape.delete !== undefined) {
      instance = await this.cible(etape.delete);
      r = await this.appel('DELETE', `${cheminDe(instance.entity)}/${instance.id}`, { persona });
    } else if (etape.transition) {
      instance = await this.cible(etape.on);
      r = await this.appel('POST', `${cheminDe(instance.entity)}/${instance.id}/transitions/${etape.transition}`, { persona, corps: { values: await this.valeursPour(instance.entity, etape.with) } });
    } else if (etape.read !== undefined) {
      instance = await this.cible(etape.read);
      r = await this.appel('GET', `${cheminDe(instance.entity)}/${instance.id}`, { persona });
    } else if (etape.list) {
      r = await this.appel('GET', cheminDe(etape.list), { persona, requete: { size: 200, screen: etape.screen, q: etape.search, filter: etape.filter ? JSON.stringify({ rule: etape.filter }) : undefined } });
    } else if (etape.wait) {
      r = await this.appel('POST', '/api/essai/horloge', { corps: { avancer: etape.wait } });
    } else {
      const sur = etape.on === undefined ? null : await this.cible(etape.on);
      r = await this.appel('POST', '/api/essai/evenement', { corps: { event: etape.emit, payload: etape.with ?? {}, record: sur?.id ?? null } });
    }
    const x = etape.expect ?? {};
    const refusAttendu = x.refused !== undefined && x.refused !== false;
    expect(r.status, `erreur de l'application : ${r.corps?.detail}`).toBeLessThan(500);
    if (refusAttendu) {
      expect(r.status, 'l\'action devait être refusée').toBeGreaterThanOrEqual(400);
      if (typeof x.refused === 'string') expect(motifs(r.corps)).toContain(x.refused);
    } else expect(r.status, `l'action a été refusée : ${r.corps?.code} — ${r.corps?.detail}`).toBeLessThan(400);
    this.note('action', 'api', raison);
    // La page ne sait rien de ce qui vient de changer sans elle : elle sera relue.
    if (this.persona && !etape.read && !etape.list) await this.page.goto(this.page.url()).catch(() => undefined);
    return { ...r, instance };
  }

  // ---------------------------------------------------------------- actions à l'écran

  /** Champs à saisir : chacun doit être montré par l'écran et accepter une saisie. */
  private async preparerSaisie(ecran: Objet, entite: string, valeurs: Objet): Promise<{ blocs: Map<string, Locator>; absents: string[]; figes: string[] }> {
    const blocs = new Map<string, Locator>();
    const absents: string[] = [];
    const figes: string[] = [];
    for (const nom of Object.keys(valeurs)) {
      const membre = this.modele.entities[entite].members[nom];
      const bloc = await this.champ(ecran, nom);
      if (!bloc || !(await bloc.count())) absents.push(nom);
      else if (!(await this.saisissable(bloc, membre))) figes.push(nom);
      else blocs.set(nom, bloc);
    }
    return { blocs, absents, figes };
  }

  private async remplir(ecran: Objet, entite: string, valeurs: Objet): Promise<void> {
    for (const [nom, valeur] of Object.entries(valeurs)) {
      const membre = this.modele.entities[entite].members[nom];
      const bloc = (await this.champ(ecran, nom))!;
      if (membre.composition) await this.saisirLignes(bloc, membre, valeur as Objet[]);
      else await this.saisir(bloc, membre, valeur);
    }
  }

  /** Clique sur « Enregistrer » et rend l'issue : l'enregistrement, ou le problème affiché. */
  private async enregistrer(): Promise<{ enregistrement: Objet | null; probleme: Objet | null; rien: boolean }> {
    const depuis = this.reponses.length;
    // Seul compte le message apparu après le clic : celui d'une étape précédente peut être encore affiché.
    await this.page.locator('.ant-message-notice').evaluateAll((notices) => notices.forEach((n) => n.setAttribute('data-df-deja-vu', '')));
    const rien = this.page.locator('.ant-message-notice:not([data-df-deja-vu])').filter({ hasText: 'Aucune modification à enregistrer' });
    await this.racine().locator('[data-operation="save"]:visible').first().click();
    const r = await this.issue(depuis, Joueur.estIssueDEcriture, rien);
    if (!r) return { enregistrement: null, probleme: null, rien: true };
    if (r.url.endsWith('/validate')) return { enregistrement: null, probleme: { code: 'validation', status: 0, ...r.corps }, rien: false };
    if (r.status >= 400) return { enregistrement: null, probleme: r.corps, rien: false };
    await this.repos();
    return { enregistrement: r.corps, probleme: null, rien: false };
  }

  private async creer(etape: Etape): Promise<Instance | null> {
    const x = etape.expect ?? {};
    const entite = etape.create as string;
    const meta = await this.meta(etape.as!);
    const formulaires = this.ecransPour(meta, entite, { operation: 'save' });
    const ref = formulaires[0];
    const refus = x.refused !== undefined && x.refused !== false;
    if (!ref || meta.entities[entite]?.create !== true) {
      if (refus && ['forbidden', true].includes(x.refused)) {
        // Rien à l'écran ne permet de créer : ni écran, ni bouton.
        // Une liste de l'entité (un écran de formulaire sans identifiant serait une création).
        const listes = Object.entries(meta.screens as Record<string, Objet>)
          .filter(([, e]) => e.entity === entite && ['list', 'masterDetail'].includes(e.template) && tableauPrincipal(e, entite) !== null);
        for (const liste of listes.map(([r]) => r).slice(0, 1)) {
          await this.page.goto(adresseDe(liste));
          await expect(this.racine()).toBeVisible();
          await expect(this.racine().locator('[data-operation="create"]')).toHaveCount(0);
        }
        await this.parApi(etape, 'vérification du refus par l\'API');
        this.constats.pop();
        this.note('action', 'indirect', ref ? 'aucun bouton de création n\'est proposé' : 'aucun écran de cette entité n\'est accessible');
        return null;
      }
      return (await this.parApi(etape, 'aucun écran de création pour ce persona')).instance;
    }
    const ecran = meta.screens[ref] as Objet;
    await this.page.goto(adresseDe(ref, '/nouveau'));
    await expect(this.racine()).toBeVisible();
    await this.repos();
    const { absents, figes } = await this.preparerSaisie(ecran, entite, etape.with ?? {});
    if (absents.length || figes.length) {
      if (refus && figes.length && !absents.length && ['attribute-not-writable', 'forbidden'].includes(x.refused)) {
        await this.parApi(etape, 'vérification du refus par l\'API');
        this.constats.pop();
        this.note('action', 'indirect', `champ en lecture seule à l'écran : ${figes.join(', ')}`);
        return null;
      }
      const raison = [absents.length ? `l'écran ne montre pas : ${absents.join(', ')}` : '', figes.length ? `non saisissable à l'écran : ${figes.join(', ')}` : ''].filter(Boolean).join(' ; ');
      return (await this.parApi(etape, raison)).instance;
    }
    await this.remplir(ecran, entite, etape.with ?? {});
    const { enregistrement, probleme } = await this.enregistrer();
    if (probleme) {
      expect(refus, `la création a été refusée : ${JSON.stringify(probleme)}`).toBe(true);
      await this.constaterRefus(probleme, x.refused, 'action');
      return null;
    }
    expect(refus, 'la création devait être refusée, elle a réussi').toBe(false);
    await expect(this.page.locator('.ant-message-success').last()).toBeVisible();
    this.note('action', 'ecran', 'créé par le formulaire');
    return { entity: entite, id: enregistrement!.id };
  }

  private async modifier(etape: Etape, instance: Instance): Promise<void> {
    const x = etape.expect ?? {};
    const refus = x.refused !== undefined && x.refused !== false;
    const o = await this.ouvrir(instance, { operation: 'save' });
    if (o.etat !== 'ouvert') {
      if (refus && ((o.etat === 'introuvable' && x.refused === 'not-found') || (o.etat === 'refuse' && x.refused === 'forbidden'))) {
        this.tolerer(o.etat === 'introuvable' ? 404 : 403);
        this.note('action', 'ecran', o.etat === 'introuvable' ? 'page « introuvable » affichée' : 'page « accès refusé » affichée');
        return;
      }
      if (o.etat === 'introuvable') this.tolerer(404);
      await this.parApi(etape, o.etat === 'sans-ecran' ? 'aucun écran pour cet enregistrement' : `page d'erreur (${o.etat})`);
      if (refus && o.etat !== 'sans-ecran') { this.constats.pop(); this.note('action', 'indirect', 'l\'enregistrement ne s\'ouvre pas pour ce persona'); }
      return;
    }
    const bouton = this.racine().locator('[data-operation="save"]:visible');
    const { absents, figes } = await this.preparerSaisie(o.ecran!, instance.entity, etape.with ?? {});
    const sansBouton = (await bouton.count()) === 0;
    if (sansBouton || absents.length || figes.length) {
      if (refus && !absents.length && ['attribute-not-writable', 'forbidden', 'not-editable'].includes(x.refused)) {
        await this.parApi(etape, 'vérification du refus par l\'API');
        this.constats.pop();
        this.note('action', 'indirect', figes.length ? `champ en lecture seule à l'écran : ${figes.join(', ')}` : 'pas de bouton « Enregistrer »');
        return;
      }
      await this.parApi(etape, [absents.length ? `l'écran ne montre pas : ${absents.join(', ')}` : '', figes.length ? `non saisissable à l'écran : ${figes.join(', ')}` : '', sansBouton ? 'pas de bouton « Enregistrer »' : ''].filter(Boolean).join(' ; '));
      return;
    }
    await this.remplir(o.ecran!, instance.entity, etape.with ?? {});
    const { probleme, rien } = await this.enregistrer();
    if (probleme) {
      expect(refus, `la modification a été refusée : ${JSON.stringify(probleme)}`).toBe(true);
      await this.constaterRefus(probleme, x.refused, 'action');
      return;
    }
    expect(refus, 'la modification devait être refusée, elle a réussi').toBe(false);
    this.note('action', 'ecran', rien ? 'aucune différence à enregistrer' : 'modifié par le formulaire');
  }

  private async supprimer(etape: Etape, instance: Instance): Promise<void> {
    const x = etape.expect ?? {};
    const refus = x.refused !== undefined && x.refused !== false;
    const o = await this.ouvrir(instance, { operation: 'delete' });
    const bouton = this.racine().locator('[data-operation="delete"]:visible');
    if (o.etat !== 'ouvert' || !(await bouton.count())) {
      if (o.etat === 'introuvable') this.tolerer(404);
      await this.parApi(etape, o.etat === 'ouvert' ? 'pas de bouton « Supprimer »' : `l'enregistrement ne s'ouvre pas (${o.etat})`);
      if (refus && o.etat !== 'sans-ecran') { this.constats.pop(); this.note('action', 'indirect', o.etat === 'ouvert' ? 'pas de bouton « Supprimer »' : 'l\'enregistrement ne s\'ouvre pas pour ce persona'); }
      return;
    }
    const depuis = this.reponses.length;
    await bouton.first().click();
    await this.page.locator('.ant-modal-confirm:visible .ant-modal-confirm-btns button').last().click();
    const r = await this.issue(depuis, (rep) => rep.methode === 'DELETE');
    if (r!.status >= 400) {
      expect(refus, `la suppression a été refusée : ${JSON.stringify(r!.corps)}`).toBe(true);
      await this.constaterRefus(r!.corps, x.refused, 'action');
      return;
    }
    expect(refus, 'la suppression devait être refusée, elle a réussi').toBe(false);
    await expect(this.page.locator('.ant-message-success').last()).toBeVisible();
    this.note('action', 'ecran', 'supprimé après confirmation');
  }

  private async declencher(etape: Etape, instance: Instance): Promise<void> {
    const x = etape.expect ?? {};
    const refus = x.refused !== undefined && x.refused !== false;
    const transition = etape.transition as string;
    const o = await this.ouvrir(instance, { transition });
    const bouton = this.racine().locator(`[data-transition="${transition}"]:visible`);
    if (o.etat !== 'ouvert' || !(await bouton.count())) {
      const prevu = o.ecran ? emplacements(o.ecran, (e) => e.nom === 'button' && e.attributs.transition === transition).length > 0 : false;
      if (o.etat === 'introuvable') this.tolerer(404);
      await this.parApi(etape, o.etat !== 'ouvert' ? `l'enregistrement ne s'ouvre pas (${o.etat})` : prevu ? 'bouton absent' : 'aucun écran du persona ne porte ce bouton');
      if (refus && (o.etat === 'introuvable' || o.etat === 'refuse' || prevu)) {
        this.constats.pop();
        this.note('action', o.etat === 'ouvert' ? 'indirect' : 'ecran', o.etat === 'ouvert' ? 'le bouton de la transition n\'est pas proposé (aucun motif affiché)' : 'page « introuvable » affichée');
      }
      return;
    }
    // Bouton désactivé : la condition de la transition n'est pas remplie ; son motif est en infobulle.
    if (await bouton.first().isDisabled() && (await bouton.first().getAttribute('data-motif')) === 'condition') {
      expect(refus, 'la transition est proposée désactivée alors que le scénario la déclenche').toBe(true);
      await bouton.first().locator('xpath=ancestor::*[contains(@class, "df-transition-indisponible")][1]').hover();
      const bulle = this.page.locator('.ant-tooltip:visible');
      await expect(bulle).toBeVisible();
      const texte = propre(await bulle.innerText());
      expect(texte, 'le motif de l\'indisponibilité est affiché').toBe(propre(await bouton.first().getAttribute('aria-description') ?? ''));
      const regle = await bouton.first().getAttribute('data-regle');
      const probleme = { code: 'transition-not-available', detail: texte, errors: regle ? [{ path: '', code: 'rule', rule: regle, message: texte }] : [] };
      if (typeof x.refused === 'string') expect(motifs(probleme), `action : refus attendu « ${x.refused} »`).toContain(x.refused);
      await this.page.mouse.move(0, 0);
      this.note('action', 'ecran', `bouton désactivé, motif en infobulle : ${texte}`);
      return;
    }
    const definition = (this.modele.workflows as Objet[]).flatMap((w) => (w.entity === instance.entity ? w.transitions as Objet[] : [])).find((t) => t.id === transition);
    const exiges: string[] = definition?.requires ?? [];
    const hors = Object.keys(etape.with ?? {}).filter((nom) => !exiges.includes(nom));
    if (hors.length) {
      await this.parApi(etape, `la transition ne demande pas : ${hors.join(', ')}`);
      return;
    }
    const depuis = this.reponses.length;
    await bouton.first().click();
    // La validation à blanc de la transition (…/transitions/t/validate) ne compte que si elle a trouvé des erreurs.
    const estTransition = (r: Reponse) => (r.url.includes('/transitions/') && !r.url.endsWith('/validate')) || (Joueur.estIssueDEcriture(r) && (r.url.endsWith('/validate') || r.status >= 400));
    if (exiges.length) {
      const fenetre = this.page.locator('.ant-modal:visible').filter({ has: this.page.locator('[id^="df-transition-"]') });
      await expect(fenetre).toBeVisible();
      for (const nom of exiges) {
        if (!Object.hasOwn(etape.with ?? {}, nom)) continue;
        const membre = this.modele.entities[instance.entity].members[nom];
        await this.saisir(fenetre.locator('.ant-form-item').filter({ has: this.page.locator(`#df-transition-${nom}`) }), membre, etape.with![nom]);
      }
      await fenetre.locator('.ant-modal-footer button').last().click();
      const manque = fenetre.getByText(/est obligatoire/).first();
      const r = await this.issue(depuis, estTransition, manque);
      if (!r) {
        expect(refus, 'la page réclame un attribut que le scénario ne donne pas').toBe(true);
        if (typeof x.refused === 'string') expect(['required', 'validation']).toContain(x.refused);
        this.note('action', 'ecran', `refus affiché avant l'envoi : ${propre(await manque.innerText())}`);
        await fenetre.locator('.ant-modal-footer button').first().click();
        return;
      }
      await this.conclure(r, refus, x.refused, fenetre);
      return;
    }
    const confirmation = this.page.locator('.ant-modal-confirm:visible');
    const r0 = await this.issue(depuis, estTransition, confirmation);
    if (!r0) {
      await confirmation.locator('.ant-modal-confirm-btns button').last().click();
      await this.conclure((await this.issue(depuis, estTransition))!, refus, x.refused, null);
    } else await this.conclure(r0, refus, x.refused, null);
  }

  private async conclure(r: Reponse, refus: boolean, attendu: string | true, fenetre: Locator | null): Promise<void> {
    const echec = r.status >= 400 || r.url.endsWith('/validate');
    if (echec) {
      expect(refus, `la transition a été refusée : ${JSON.stringify(r.corps)}`).toBe(true);
      await this.constaterRefus(r.url.endsWith('/validate') ? { code: 'validation', status: 0, ...r.corps } : r.corps, attendu, 'action', fenetre);
      return;
    }
    expect(refus, 'la transition devait être refusée, elle a réussi').toBe(false);
    await expect(this.page.locator('.ant-message-success').last()).toBeVisible();
    await this.repos();
    this.note('action', 'ecran', 'bouton de la transition');
  }

  private async attendre(duree: string): Promise<void> {
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(duree);
    if (!m || m[3] || !this.persona) {
      await this.parApi({ wait: duree }, 'durée que la barre du mode essai ne propose pas');
      return;
    }
    const horloge = this.page.locator('.df-essai-horloge');
    const avancer = async (bouton: string, fois: number) => {
      for (let i = 0; i < fois; i += 1) {
        const avant = await horloge.getAttribute('data-instant');
        await this.page.getByRole('button', { name: bouton, exact: true }).click();
        await expect(horloge).not.toHaveAttribute('data-instant', avant ?? '');
      }
    };
    await avancer('+ 1 jour', Number(m[1] ?? 0));
    await avancer('+ 1 heure', Number(m[2] ?? 0));
    this.note('action', 'ecran', 'horloge avancée par la barre du mode essai');
  }

  // ---------------------------------------------------------------- constats

  /** Texte et saisies d'un champ, tels qu'ils se lisent à l'écran. */
  private async lire(bloc: Locator): Promise<{ texte: string; saisies: string[]; coche: boolean | null; radio: string | null }> {
    return bloc.evaluate((el) => {
      const zone = (el.querySelector('.ant-form-item-control-input') ?? el).cloneNode(true) as HTMLElement;
      const source = (el.querySelector('.ant-form-item-control-input') ?? el) as HTMLElement;
      const saisies = [...source.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type="file"]):not([type="radio"]):not([type="checkbox"]):not([type="search"]), textarea')].map((i) => i.value);
      const bascule = source.querySelector('[role="switch"]');
      const case_ = source.querySelector<HTMLInputElement>('input[type="checkbox"]');
      const radio = source.querySelector<HTMLInputElement>('input[type="radio"]:checked');
      for (const p of zone.querySelectorAll('[class*="placeholder"], .ant-input-data-count, .ant-input-number-suffix, .ant-radio-group, button')) p.remove();
      return {
        texte: zone.innerText ?? zone.textContent ?? '',
        saisies,
        coche: bascule ? bascule.getAttribute('aria-checked') === 'true' : case_ ? case_.checked : null,
        radio: radio ? (radio.closest('label')?.textContent ?? '') : source.querySelector('.ant-radio-group') ? '' : null,
      };
    });
  }

  /** Ce que l'écran devrait écrire pour une valeur attendue, d'après le type du membre au bout du chemin. */
  private async conforme(instance: Instance, chemin: string, attendu: unknown, bloc: Locator): Promise<string | null> {
    let entite: string | null = instance.entity;
    let membre: Objet | null = null;
    for (const nom of chemin.split('.')) {
      membre = entite ? this.modele.entities[entite]?.members[nom] ?? null : null;
      entite = membre?.kind === 'relation' ? membre.target : null;
    }
    const lu = await this.lire(bloc);
    const ecrits = [propre(lu.texte), ...lu.saisies.map(propre)].filter((t) => t !== '' && t !== '—');
    const tout = ecrits.join(' | ');
    const dit = (texte: string) => (ecrits.some((t) => t === texte) ? null : `« ${texte} » attendu, l'écran écrit « ${tout} »`);
    if (attendu === null || (Array.isArray(attendu) && attendu.length === 0)) return ecrits.length === 0 && lu.coche !== true ? null : `vide attendu, l'écran écrit « ${tout} »`;
    if (!membre) return `attribut inconnu du modèle : ${chemin}`;
    if (membre.kind === 'relation') {
      const etat = await this.exiger('POST', '/api/essai/observer', { corps: { ...instance, paths: [chemin] } }, 'observation');
      const observes = ([] as Objet[]).concat(etat.values[chemin] ?? []);
      const attendus = ([] as unknown[]).concat(attendu);
      if (observes.length !== attendus.length) return `${attendus.length} élément(s) attendu(s), ${observes.length} en réalité`;
      for (const [i, a] of attendus.entries()) {
        const o = observes[i]!;
        const bon = estRef(a) ? o.id === this.noms.get(a.ref)?.id : (o.key ?? o.id) === a;
        if (!bon) return `lien attendu ${JSON.stringify(a)}, obtenu ${o.key ?? o.id}`;
        if (!tout.includes(propre(String(o._display)))) return `« ${o._display} » attendu, l'écran écrit « ${tout} »`;
      }
      return null;
    }
    switch (membre.type) {
      case 'integer':
      case 'decimal':
      case 'amount': {
        const nombres = ecrits.map(lireNombre).filter((n): n is number => n !== null);
        return nombres.some((n) => Math.abs(n - Number(attendu)) < 1e-9) ? null : `${attendu} attendu, l'écran écrit « ${tout} »`;
      }
      case 'boolean':
        if (lu.coche !== null) return lu.coche === attendu ? null : `${attendu ? 'coché' : 'décoché'} attendu`;
        return dit(attendu ? 'Oui' : 'Non');
      case 'enum': {
        const libelle = (this.modele.enums[membre.enum]?.values as Objet[] | undefined)?.find((v) => v.code === attendu)?.label ?? String(attendu);
        if (lu.radio !== null) return propre(lu.radio) === libelle ? null : `« ${libelle} » attendu, le choix coché est « ${propre(lu.radio)} »`;
        return dit(libelle);
      }
      case 'date': return dit(this.dateLocale(String(attendu), false));
      case 'datetime': return dit(this.dateLocale(String(attendu), true));
      case 'time': return dit(String(attendu).slice(0, 5));
      default: return dit(propre(String(attendu)));
    }
  }

  private async constaterValeurs(instance: Instance, ecran: Objet | null, valeurs: Objet): Promise<void> {
    for (const [chemin, attendu] of Object.entries(valeurs)) {
      const bloc = ecran ? await this.champ(ecran, chemin, { titre: true }) : null;
      if (!bloc || !(await bloc.count())) {
        // L'écran ne montre pas cet attribut : la valeur est observée hors de l'écran.
        const etat = await this.exiger('POST', '/api/essai/observer', { corps: { ...instance, paths: [chemin] } }, 'observation');
        expect(etat.exists, `values : ${chemin} : l'instance existe`).toBe(true);
        this.note(`values.${chemin}`, 'api', ecran ? 'attribut que l\'écran ne montre pas' : 'aucun écran pour cet enregistrement');
        continue;
      }
      await expect.poll(() => this.conforme(instance, chemin, attendu, bloc), { message: `values : ${chemin}`, timeout: 8_000 }).toBeNull();
      this.note(`values.${chemin}`, 'ecran', 'valeur lue sur le champ');
    }
  }

  /** can / cannot : la présence du bouton sur un écran qui le prévoit. */
  private async constaterPouvoirs(instance: Instance, peut: string[], nePeutPas: string[]): Promise<void> {
    const meta = await this.meta(this.persona!);
    for (const [quoi, attendu] of [...peut.map((q) => [q, true] as const), ...nePeutPas.map((q) => [q, false] as const)]) {
      const besoin = quoi === 'update' ? { operation: 'save' } : quoi === 'delete' ? { operation: 'delete' } : { transition: quoi };
      const ref = this.ecransPour(meta, instance.entity, besoin)[0];
      const ecran = ref ? meta.screens[ref] as Objet : null;
      const genere = ecran?.template === 'list';
      const prevu = ecran !== null && (genere ? quoi === 'update' || quoi === 'delete' : emplacements(ecran, (e) => e.nom === 'button' && !e.ferme && (besoin.transition ? e.attributs.transition === besoin.transition : e.attributs.operation === besoin.operation)).length > 0);
      const nom = `${attendu ? 'can' : 'cannot'}.${quoi}`;
      if (!prevu) {
        this.note(nom, attendu ? 'api' : 'indirect', 'aucun écran du persona ne porte ce bouton');
        continue;
      }
      const o = await this.ouvrir(instance, besoin);
      expect(o.etat, `${nom} : l'enregistrement s'ouvre`).toBe('ouvert');
      const bouton = this.racine().locator(besoin.transition ? `[data-transition="${besoin.transition}"]:visible` : `[data-operation="${besoin.operation}"]:visible`);
      // Une transition dont seule la condition manque est proposée désactivée, avec son motif.
      const actif = bouton.and(this.page.locator(':not([disabled])'));
      if (attendu) {
        await expect(actif.first(), `${nom} : bouton proposé`).toBeVisible();
        this.note(nom, 'ecran', 'bouton proposé');
      } else {
        await expect(actif, `${nom} : bouton absent ou désactivé`).toHaveCount(0);
        const motif = await bouton.count() ? await bouton.first().getAttribute('aria-description') : null;
        this.note(nom, 'ecran', motif ? `bouton désactivé : ${motif}` : 'bouton absent');
      }
    }
  }

  private async constaterAttendus(instance: Instance, attendus: string[]): Promise<void> {
    const o = await this.ouvrir(instance);
    if (o.etat !== 'ouvert') {
      this.note('awaiting', 'api', 'l\'enregistrement ne s\'ouvre pas pour ce persona');
      return;
    }
    const noms = (await Promise.all(attendus.map((p) => this.nomDe(p)))).sort();
    const panneau = this.page.locator('.df-approbation');
    await expect.poll(async () => {
      if (!(await panneau.count())) return [];
      const textes = await panneau.locator('.ant-steps-item').allInnerTexts();
      return [...new Set(textes.flatMap((t) => /En attente de ([^\n]*?)(?:, depuis le|$)/m.exec(propre(t))?.[1]?.split(', ') ?? []))].sort();
    }, { message: 'awaiting : approbateurs attendus affichés dans le circuit', timeout: 8_000 }).toEqual(noms);
    this.note('awaiting', 'ecran', noms.length ? `circuit : en attente de ${noms.join(', ')}` : 'plus personne en attente dans le circuit');
  }

  /** Les notifications produites par l'étape : comparées à l'attendu, puis cherchées dans l'écran du destinataire. */
  private async constaterNotifications(attendues: Objet[] | undefined, produites: Objet[]): Promise<void> {
    if (!attendues) return;
    const forme = (l: Objet[]) => l.map((n) => `${n.template} → ${n.to}`).sort();
    expect(forme(produites.map((n) => ({ to: this.personaDe.get(n.to) ?? n.to, template: n.template }))), 'notifications produites').toEqual(forme(attendues));
    if (!produites.length) { this.note('notified', 'api', 'aucune notification : rien à voir'); return; }
    const parDestinataire = new Map<string, Objet[]>();
    for (const n of produites) parDestinataire.set(n.to, [...(parDestinataire.get(n.to) ?? []), n]);
    for (const [login, recues] of parDestinataire) {
      const persona = this.personaDe.get(login);
      const visibles = recues.filter((n) => (n.channels as string[]).includes('inApp'));
      if (!persona || !visibles.length) { this.note(`notified.${persona ?? login}`, 'api', persona ? 'notification hors de l\'application (courriel)' : 'destinataire sans persona'); continue; }
      await this.incarner(persona);
      await this.page.goto('/notifications');
      for (const n of visibles) {
        await expect(this.page.locator('.df-notification-non-lue').filter({ hasText: n.subject || n.label }).first(), `notification de ${persona} : ${n.subject || n.label}`).toBeVisible();
      }
      this.note(`notified.${persona}`, 'ecran', `notification non lue affichée : ${visibles.map((n) => n.subject || n.label).join(' ; ')}`);
    }
  }

  private async lister(etape: Etape): Promise<void> {
    const x = etape.expect ?? {};
    const entite = etape.list as string;
    const meta = await this.meta(etape.as!);
    const refus = x.refused !== undefined && x.refused !== false;
    const regle = etape.filter ?? null;
    // L'écran qui montre cette liste telle quelle : celui du scénario, sinon un tableau principal au même filtre.
    const candidats = Object.entries(meta.screens as Record<string, Objet>).filter(([ref, e]) => {
      const t = tableauPrincipal(e, entite);
      if (!t || t.nom !== 'table') return false;
      if (etape.screen) return ref === etape.screen && (!regle || t.attributs.filter === regle || !t.attributs.filter);
      return !etape.search && (t.attributs.filter ?? null) === regle;
    });
    const ecran = candidats[0];
    if (!ecran || refus || (etape.screen && regle && tableauPrincipal(ecran[1], entite)?.attributs.filter !== regle)) {
      // Un indicateur de tableau de bord compte parfois la même chose.
      const indicateur = !etape.screen && !etape.search && regle && x.count !== undefined && !x.contains && !x.excludes
        ? Object.entries(meta.screens as Record<string, Objet>).flatMap(([ref, e]) => emplacements(e, (k) => k.nom === 'kpi' && k.attributs.filter === regle && (k.attributs.entity ?? e.entity) === entite && !k.attributs.bind).map((k) => ({ ref, k })))[0]
        : undefined;
      if (indicateur) {
        await this.page.goto(adresseDe(indicateur.ref));
        const carte = this.racine().locator('.df-indicateur').filter({ hasText: String(indicateur.k.attributs.label) }).first();
        await expect.poll(async () => lireNombre(await carte.locator('.ant-statistic-content-value, .ant-statistic-content').first().innerText()), { message: `indicateur « ${indicateur.k.attributs.label} »` }).toBe(x.count);
        this.note('action', 'ecran', `indicateur « ${indicateur.k.attributs.label} » du tableau de bord`);
        this.note('count', 'ecran', 'valeur de l\'indicateur');
        return;
      }
      if (refus && etape.screen && !meta.screens[etape.screen]) {
        await this.page.goto(adresseDe(etape.screen));
        await expect(this.page.locator('.df-erreur-de-page')).toBeVisible();
        await this.parApi(etape, 'vérification du refus par l\'API');
        this.constats.pop();
        this.note('action', 'ecran', 'écran inaccessible : page d\'erreur affichée');
        return;
      }
      const r = await this.parApi(etape, refus ? 'refus vérifié par l\'API' : 'aucun écran du persona ne montre cette liste telle quelle');
      if (refus) {
        if (!Object.keys(meta.screens as Objet).some((ref) => (meta.screens[ref] as Objet).entity === entite)) { this.constats.pop(); this.note('action', 'indirect', 'aucun écran de cette entité dans le menu du persona'); }
        return;
      }
      const ids = new Set(((r.corps?.items ?? []) as Objet[]).map((i) => i.id));
      if (x.count !== undefined) { expect(r.corps?.total, 'count').toBe(x.count); this.note('count', 'api', 'liste lue par l\'API'); }
      for (const d of (x.contains ?? []) as Designation[]) expect(ids.has((await this.cible(d)).id), `contains ${JSON.stringify(d)}`).toBe(true);
      for (const d of (x.excludes ?? []) as Designation[]) expect(ids.has((await this.cible(d)).id), `excludes ${JSON.stringify(d)}`).toBe(false);
      return;
    }
    await this.page.goto(adresseDe(ecran[0]));
    const tableau = this.racine().locator('.df-tableau').first();
    await expect(tableau).toBeVisible();
    if (etape.search) {
      await tableau.getByRole('searchbox', { name: 'Rechercher dans la liste' }).or(tableau.locator('.df-recherche input')).first().fill(etape.search);
    }
    this.note('action', 'ecran', `liste de l'écran « ${ecran[1].title} »${etape.search ? `, recherche « ${etape.search} »` : ''}`);
    const rangees = tableau.locator('tbody tr.ant-table-row');
    const total = async () => {
      if (await tableau.locator('.ant-spin-spinning').count()) return -1;
      const ecrit = tableau.locator('.ant-pagination-total-text');
      return (await ecrit.count()) ? lireNombre(await ecrit.first().innerText()) : rangees.count();
    };
    if (x.count !== undefined) {
      await expect.poll(total, { message: 'count : nombre de lignes de la liste', timeout: 8_000 }).toBe(x.count);
      this.note('count', 'ecran', 'nombre de lignes du tableau');
    }
    for (const d of (x.contains ?? []) as Designation[]) {
      await expect(tableau.locator(`tr[data-row-key="${(await this.cible(d)).id}"]`), `contains ${JSON.stringify(d)}`).toBeVisible();
    }
    if (x.contains) this.note('contains', 'ecran', 'lignes présentes dans le tableau');
    if (x.excludes) {
      // La liste a fini de se charger quand son compte ne bouge plus.
      await expect.poll(total).not.toBe(-1);
      for (const d of x.excludes as Designation[]) await expect(tableau.locator(`tr[data-row-key="${(await this.cible(d)).id}"]`), `excludes ${JSON.stringify(d)}`).toHaveCount(0);
      this.note('excludes', 'ecran', 'lignes absentes du tableau');
    }
  }

  // ---------------------------------------------------------------- une étape

  async jouer(etape: Etape, rang: number): Promise<void> {
    this.rang = rang;
    const x = etape.expect ?? {};
    const refus = x.refused !== undefined && x.refused !== false;
    if (etape.as) await this.incarner(etape.as);
    let observee: Instance | null = null;

    if (etape.create) {
      observee = await this.creer(etape);
      if (observee && etape.name) this.noms.set(etape.name, observee);
    } else if (etape.update !== undefined) {
      observee = await this.cible(etape.update);
      await this.modifier(etape, observee);
    } else if (etape.delete !== undefined) {
      observee = await this.cible(etape.delete);
      await this.supprimer(etape, observee);
    } else if (etape.transition) {
      observee = await this.cible(etape.on);
      await this.declencher(etape, observee);
    } else if (etape.read !== undefined) {
      observee = await this.cible(etape.read);
      const o = await this.ouvrir(observee);
      if (o.etat === 'sans-ecran') await this.parApi(etape, 'aucun écran pour cet enregistrement');
      else if (refus) {
        expect(o.etat, 'la consultation devait être refusée').not.toBe('ouvert');
        if (x.refused === 'not-found') expect(o.etat).toBe('introuvable');
        this.tolerer(o.etat === 'introuvable' ? 404 : 403);
        this.note('action', 'ecran', o.etat === 'introuvable' ? 'page « introuvable » affichée' : 'page « accès refusé » affichée');
      } else {
        expect(o.etat, 'l\'enregistrement s\'ouvre').toBe('ouvert');
        this.note('action', 'ecran', 'enregistrement ouvert par son adresse');
      }
    } else if (etape.list) {
      await this.lister(etape);
    } else if (etape.wait) {
      await this.attendre(etape.wait);
    } else {
      await this.parApi(etape, 'événement d\'un tiers : il n\'a pas d\'écran');
      this.constats[this.constats.length - 1]!.mode = 'api';
    }

    // Ce que l'action a produit.
    const emis = (await this.nouveaux('evenements')).map((ev) => ev.event as string);
    const produites = await this.nouveaux('notifications');
    const echecs = await this.nouveaux('echecs');
    expect(echecs.map((e) => `${e.subscription} : ${e.message}`), 'réactions en échec').toEqual([]);
    if (x.emitted) {
      const reels = etape.emit ? emis.slice(1) : emis;
      expect([...reels].sort(), 'événements émis').toEqual([...(x.emitted as string[])].sort());
      this.note('emitted', 'api', 'les événements n\'ont pas d\'écran');
    }
    if (refus) return;

    if (observee && (x.values || x.can || x.cannot || x.awaiting || x.hidden)) {
      if (!etape.as) throw new Error('constats sur un enregistrement sans persona');
      await this.incarner(etape.as);
      const o = await this.ouvrir(observee);
      if (x.values) await this.constaterValeurs(observee, o.etat === 'ouvert' ? o.ecran : null, x.values);
      if (x.hidden) {
        for (const nom of x.hidden as string[]) {
          if (o.etat === 'ouvert') await expect(this.racine().locator(`[data-champ="${nom}"]`), `hidden : ${nom}`).toHaveCount(0);
          this.note(`hidden.${nom}`, o.etat === 'ouvert' ? 'ecran' : 'api', o.etat === 'ouvert' ? 'champ absent de l\'écran' : 'aucun écran pour cet enregistrement');
        }
      }
      if (x.can || x.cannot) await this.constaterPouvoirs(observee, x.can ?? [], x.cannot ?? []);
      if (x.awaiting) await this.constaterAttendus(observee, x.awaiting);
    }
    await this.constaterNotifications(x.notified, produites);
  }
}
