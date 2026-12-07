// Calendrier (wf-calendar, docs/contrat-api.md « Calendrier ») : les enregistrements de la liste filtrée
// de l'entité, placés sur les jours de la période affichée (mois, semaine, ou liste des jours). Avec
// lane, un planning : une ligne par valeur, les jours en colonnes. Aucun appel propre : la liste suffit
// (GET /api/data/…?size=200&sort=<from>&fields=…&filter=<règle ET critères ET fenêtre>).
// HTML et CSS faits ici (même structure de tableau que wf), commandes Ant Design ; sous 576 px, la vue
// Liste est imposée et la période gardée : jamais de défilement horizontal de la page.
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { Alert, Button, DatePicker, Empty, Grid, Segmented, Spin } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { estErreurApi } from '../api/client';
import type { Enregistrement, ParametresDeListe, Reference } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { instantVersLocal, lireDate, lireInstant } from '../formats/dates';
import { NON_RENSEIGNE } from '../modele/agregats';
import {
  abregeDuJour, ajouterJours, BORNE_CALENDRIER, cleDeLigne, comparerElements, empiler, fenetre, heureLocale, jourDeSemaine, jourEnToutesLettres,
  joursDe, joursDElement, ordonnerLignes, periodeVoisine, rangCouleur, requeteCalendrier, textesDe, titreDePeriode, type Periode, type TypeDePeriode, type Vue,
} from '../modele/calendrier';
import { ecransDeLEntite, libelleDeChemin, resoudreChemin, valeurAuChemin } from '../modele/modele';
import { texteDeValeur } from '../modele/valeurs';
import { cles } from '../outils';
import { useEcran } from './contexte';
import { liste, texte, type Composant } from './noeuds';
import { Criteres, cheminsFiltrables, expressionDeFiltre, type CriteresProposes } from './Tableau';
import './Calendrier.css';

const PAR_JOUR_EN_MOIS = 3;
const NOMS_DE_VUE: Record<Vue, string> = { month: 'mois', week: 'semaine', list: 'liste' };
const vueDeNom = (nom: string | null): Vue | null => (Object.entries(NOMS_DE_VUE).find(([, n]) => n === nom)?.[0] as Vue | undefined) ?? null;

interface Element {
  id: string;
  debut: number | string;
  fin: number | string | null;
  texte: string;
  /** Jours que touche l'élément (fuseau de l'application). */
  jours: string[];
  ligne: unknown;
  couleur: number | null;
  codeCouleur: string | null;
  libelleCouleur: string | null;
  /** Heure de début (date-heure), « 09:00 ». */
  heure: string | null;
  nom: string;
  adresse: string | null;
}

/** Jour d'aujourd'hui dans le fuseau de l'application : horloge de l'essai, sinon maintenant. */
function useAujourdhui(): string {
  const { api, publique, region } = useSocle();
  const essai = publique.auth.mode === 'essai';
  const horloge = useQuery({ queryKey: cles.essai('horloge'), queryFn: ({ signal }) => api.lireHorloge(signal), enabled: essai, staleTime: Infinity, retry: false });
  const instant = essai ? horloge.data?.instant : undefined;
  return (instantVersLocal(instant ?? new Date().toISOString(), region.fuseau) ?? new Date().toISOString()).slice(0, 10);
}

/** Vue et jour affichés : dans l'adresse pour le calendrier principal d'un écran calendar, sinon dans l'état du composant. */
function useNavigation(principal: boolean, vueInitiale: Vue, aujourdhui: string): [Vue, string | null, (vue: Vue, jour: string | null) => void] {
  const [parametres, setParametres] = useSearchParams();
  const [local, setLocal] = useState<{ vue: Vue; jour: string | null }>({ vue: vueInitiale, jour: null });
  if (!principal) return [local.vue, local.jour, (vue, jour) => setLocal({ vue, jour })];
  const vue = vueDeNom(parametres.get('vue')) ?? vueInitiale;
  const demande = parametres.get('date');
  // Une date impossible (31 février) ou hors des années 1000 à 9998 (an 0 que Date.UTC lirait 1900, semaine
  // qui déborderait sur l'an 10000) est ignorée : sinon la fenêtre ne se calcule pas.
  const annee = demande ? Number(demande.slice(0, 4)) : 0;
  const jour = demande && lireDate(demande) && annee >= 1000 && annee <= 9998 ? demande : null;
  return [vue, jour, (v, j) => setParametres((avant) => {
    const apres = new URLSearchParams(avant);
    apres.set('vue', NOMS_DE_VUE[v]);
    if (j && j !== aujourdhui) apres.set('date', j); else apres.delete('date');
    return apres;
  }, { replace: true })];
}

/** Dates d'un élément en toutes lettres : « mercredi 6 janvier 2027, 09:00 à 12:00 ». */
function datesEnLettres(e: Pick<Element, 'jours' | 'heure'>, type: TypeDePeriode, debut: unknown, fin: unknown, fuseau: string): string {
  const premier = e.jours[0]!;
  const dernier = e.jours[e.jours.length - 1]!;
  if (type === 'date') return premier === dernier ? jourEnToutesLettres(premier) : `du ${jourEnToutesLettres(premier)} au ${jourEnToutesLettres(dernier)}`;
  const heureFin = lireInstant(fin) !== null && (lireInstant(fin) ?? 0) > (lireInstant(debut) ?? 0) ? heureLocale(fin, fuseau) : null;
  if (!heureFin) return `${jourEnToutesLettres(premier)}, ${e.heure}`;
  if (premier === dernier) return `${jourEnToutesLettres(premier)}, ${e.heure} à ${heureFin}`;
  const jourDeFin = instantVersLocal(String(fin), fuseau)!.slice(0, 10);
  return `du ${jourEnToutesLettres(premier)} ${e.heure} au ${jourEnToutesLettres(jourDeFin)} ${heureFin}`;
}

export default function Calendrier({ c }: { c: Composant }) {
  const { api, region } = useSocle();
  const { cle, meta } = useApplication();
  const ecran = useEcran();
  const ecrans = Grid.useBreakpoint();
  const etroit = ecrans.sm === false;
  const entite: Reference | null = texte(c, 'entity') ?? ecran.entite;
  const definition = entite ? meta.entities[entite] : undefined;
  const from = texte(c, 'from') ?? '';
  const to = texte(c, 'to') ?? null;
  const lane = texte(c, 'lane') ?? null;
  const color = texte(c, 'color') ?? null;
  const bind = Array.isArray(c.attributs.bind) ? liste(c, 'bind') : texte(c, 'bind') ?? null;
  const regle = texte(c, 'filter') ?? null;
  const membres = definition?.members ?? {};
  const type: TypeDePeriode = membres[from]?.type === 'datetime' ? 'datetime' : 'date';
  const vueDeclaree = (VUES_ADMISES.includes(texte(c, 'view') as Vue) ? texte(c, 'view') : 'month') as Vue;

  const aujourdhui = useAujourdhui();
  let premierCalendrier: Composant | null = null;
  for (const n of ecran.contenu) {
    if (n.type === 'composant' && n.nom === 'calendar') { premierCalendrier = n; break; }
  }
  const principal = ecran.ecran.template === 'calendar' && premierCalendrier === c;
  const [vueChoisie, jourChoisi, naviguer] = useNavigation(principal, vueDeclaree, aujourdhui);
  // La liste montre la période de la dernière vue mois ou semaine.
  const [derniere, setDerniere] = useState<'month' | 'week'>(vueChoisie !== 'list' ? vueChoisie : vueDeclaree === 'week' ? 'week' : 'month');
  // Une vue mois ou semaine venue de l'adresse (lien, bouton Précédent du navigateur) compte aussi.
  useEffect(() => { if (vueChoisie !== 'list') setDerniere(vueChoisie); }, [vueChoisie]);
  const vueDeFenetre: 'month' | 'week' = vueChoisie === 'list' ? derniere : vueChoisie;
  const vueAffichee: Vue = etroit ? 'list' : vueChoisie;
  const jour = jourChoisi ?? aujourdhui;
  const periode = fenetre(vueDeFenetre, jour);
  const titre = titreDePeriode(vueDeFenetre, periode);
  const changerDeVue = (v: Vue) => {
    if (v !== 'list') setDerniere(v);
    naviguer(v, jourChoisi);
  };

  // ---- critères proposés (filters) et lecture de la liste
  const [filtres, setFiltres] = useState<Record<string, unknown>>({});
  const cheminsDeFiltre = useMemo(() => cheminsFiltrables(meta, entite, liste(c, 'filters')), [c, entite, meta]);
  const criteres: CriteresProposes = {
    entite, rechercheProposee: false, recherche: '', chercher: () => undefined, cheminsDeFiltre, filtres,
    filtrer: (chemin, valeur) => setFiltres((avant) => ({ ...avant, [chemin]: valeur })),
  };
  const parametres = useMemo<ParametresDeListe>(() => {
    const choisis = cheminsDeFiltre.map((chemin) => expressionDeFiltre(chemin, resoudreChemin(meta, entite, chemin).membre, filtres[chemin], region.fuseau)).filter((x) => x !== null);
    const r = requeteCalendrier({ from, to, lane, color, bind, filter: regle }, membres, periode, choisis);
    return { size: r.size, sort: [r.sort], fields: r.fields, filter: r.filter };
    // periode est recalculée à chaque rendu : ses bornes suffisent à la comparer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bind, cheminsDeFiltre, color, entite, filtres, from, lane, membres, meta, periode.debut, periode.fin, region.fuseau, regle, to]);
  const lisible = entite !== null && definition !== undefined && from !== '';
  const lecture = useQuery({
    queryKey: cles.liste(cle, entite ?? '', parametres),
    queryFn: ({ signal }) => api.lister(entite!, parametres, signal),
    enabled: lisible,
    placeholderData: keepPreviousData,
    retry: false,
  });

  // ---- éléments
  const membreDeLigne = lane ? resoudreChemin(meta, entite, lane).membre : null;
  const membreDeCouleur = color ? resoudreChemin(meta, entite, color).membre : null;
  const codesDeCouleur = useMemo(() => (membreDeCouleur?.enum ? meta.enums[membreDeCouleur.enum]?.values.map((v) => v.code) ?? [] : []), [membreDeCouleur, meta.enums]);
  const ecranDeLElement = useMemo(() => {
    const demande = texte(c, 'screen');
    if (demande && meta.screens[demande]) return demande;
    return entite ? ecransDeLEntite(meta, entite)[0] ?? null : null;
  }, [c, entite, meta]);
  const texteDeLigne = (valeur: unknown) => (valeur === null || valeur === undefined || valeur === '' ? NON_RENSEIGNE : texteDeValeur(meta, membreDeLigne, valeur, region) || NON_RENSEIGNE);

  const elements = useMemo<Element[]>(() => {
    const items: Enregistrement[] = lecture.data?.items ?? [];
    const textes = textesDe(bind);
    return items.map((e): Element => {
      const debut = e[from];
      const fin = to ? e[to] ?? null : null;
      const jours = joursDElement(debut, fin, type, region.fuseau);
      const valeurCouleur = color ? valeurAuChemin(e, color) : null;
      const couleur = color ? rangCouleur(valeurCouleur, codesDeCouleur) : null;
      const libelleCouleur = color && typeof valeurCouleur === 'string' ? texteDeValeur(meta, membreDeCouleur, valeurCouleur, region) : null;
      const ecrit = textes.length
        ? textes.map((chemin) => texteDeValeur(meta, resoudreChemin(meta, entite, chemin).membre, valeurAuChemin(e, chemin), region)).filter((t) => t !== '').join(' · ')
        : e._display ?? '';
      const ligne = lane ? valeurAuChemin(e, lane) ?? null : undefined;
      const heure = type === 'datetime' ? heureLocale(debut, region.fuseau) : null;
      const base = { jours, heure };
      const nom = [ecrit || (e._display ?? ''), lane ? texteDeLigne(ligne) : null, jours.length ? datesEnLettres(base, type, debut, fin, region.fuseau) : null, libelleCouleur].filter(Boolean).join(', ');
      return {
        id: e.id,
        debut: type === 'datetime' ? lireInstant(debut) ?? 0 : String(debut ?? ''),
        fin: fin === null ? null : type === 'datetime' ? lireInstant(fin) : String(fin),
        texte: ecrit || (e._display ?? ''),
        jours, ligne, couleur, libelleCouleur, heure, nom,
        codeCouleur: typeof valeurCouleur === 'string' ? valeurCouleur : null,
        adresse: ecranDeLElement ? adresses.enregistrement(ecranDeLElement, e.id) : null,
      };
    }).filter((e) => e.jours.length > 0).sort(comparerElements);
    // texteDeLigne ne dépend que de meta, membreDeLigne et region.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bind, codesDeCouleur, color, ecranDeLElement, entite, from, lane, lecture.data, membreDeCouleur, meta, region, to, type]);

  const lignes = useMemo(() => {
    if (!lane) return [];
    const m = membreDeLigne;
    const enumeration = m?.enum ? meta.enums[m.enum]?.values.map((v) => v.code) : undefined;
    return ordonnerLignes({ kind: m?.kind, type: m?.type, enum: enumeration, reference: m?.reference }, elements.map((e) => e.ligne));
  }, [elements, lane, membreDeLigne, meta.enums]);

  const legende = useMemo(() => {
    if (!color) return [];
    const presents = new Set(elements.map((e) => e.codeCouleur));
    return (membreDeCouleur?.enum ? meta.enums[membreDeCouleur.enum]?.values ?? [] : []).filter((v) => presents.has(v.code)).map((v) => ({ code: v.code, libelle: v.label, rang: rangCouleur(v.code, codesDeCouleur) }));
  }, [codesDeCouleur, color, elements, membreDeCouleur, meta.enums]);

  const total = lecture.data?.total ?? 0;
  const nomDuCalendrier = texte(c, 'label') ?? ecran.ecran.title;
  const libelleDeLigne = lane && entite ? libelleDeChemin(meta, resoudreChemin(meta, entite, lane)) : '';
  const sens = vueDeFenetre === 'week' ? 'Semaine' : 'Mois';

  let corps: ReactNode;
  if (!lisible) corps = <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Ce calendrier ne peut pas être affiché" />;
  else if (lecture.error) {
    corps = (
      <Alert type="error" showIcon title="Le calendrier n'a pas pu être lu" description={estErreurApi(lecture.error) ? lecture.error.detail : "Une erreur inattendue s'est produite."}
        action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
    );
  } else if (lecture.isPending) corps = <div className="df-attente"><Spin /></div>;
  else if (elements.length === 0) corps = <Empty className="df-cal-vide" image={Empty.PRESENTED_IMAGE_SIMPLE} description={texte(c, 'empty') ?? 'Aucun élément sur la période'} />;
  else if (vueAffichee === 'list') corps = <VueListe periode={periode} elements={elements} texteDeLigne={lane ? texteDeLigne : null} aujourdhui={aujourdhui} />;
  else if (lane) corps = <VuePlanning periode={periode} elements={elements} lignes={lignes} texteDeLigne={texteDeLigne} libelleDeLigne={libelleDeLigne} legende={`${nomDuCalendrier} — ${titre}`} aujourdhui={aujourdhui} type={type} />;
  else if (vueAffichee === 'week') corps = <VueSemaine periode={periode} elements={elements} legende={`${nomDuCalendrier} — ${titre}`} aujourdhui={aujourdhui} />;
  else corps = <VueMois periode={periode} elements={elements} legende={`${nomDuCalendrier} — ${titre}`} aujourdhui={aujourdhui} />;

  return (
    <section className={`df-calendrier df-cal-vue-${vueAffichee}`} aria-label={nomDuCalendrier} data-calendrier={texte(c, 'id') ?? ''} data-periode={`${periode.debut}/${periode.fin}`}
      data-total={lecture.data ? total : undefined} aria-busy={lecture.isFetching || undefined}>
      <div className="df-cal-barre">
        <div className="df-cal-navigation">
          <Button icon={<LeftOutlined />} aria-label={`${sens} précédent${sens === 'Semaine' ? 'e' : ''}`} onClick={() => naviguer(vueChoisie, periodeVoisine(vueDeFenetre, jour, -1))} />
          <Button onClick={() => naviguer(vueChoisie, null)}>Aujourd'hui</Button>
          <Button icon={<RightOutlined />} aria-label={`${sens} suivant${sens === 'Semaine' ? 'e' : ''}`} onClick={() => naviguer(vueChoisie, periodeVoisine(vueDeFenetre, jour, 1))} />
          <DatePicker
            className="df-cal-saut"
            picker={vueDeFenetre}
            allowClear={false}
            value={dayjs(jour)}
            format={vueDeFenetre === 'week' ? '[semaine du] DD/MM/YYYY' : 'MMMM YYYY'}
            aria-label={vueDeFenetre === 'week' ? 'Aller à la semaine' : 'Aller au mois'}
            onChange={(d: Dayjs | null) => { if (d) naviguer(vueChoisie, d.format('YYYY-MM-DD')); }}
          />
        </div>
        {etroit ? null : (
          <Segmented
            className="df-cal-vues"
            aria-label="Vue du calendrier"
            value={vueChoisie}
            onChange={(v) => changerDeVue(v as Vue)}
            options={[{ value: 'month', label: 'Mois' }, { value: 'week', label: 'Semaine' }, { value: 'list', label: 'Liste' }]}
          />
        )}
      </div>
      <h2 className="df-cal-titre" aria-live="polite">{titre.charAt(0).toUpperCase() + titre.slice(1)}</h2>
      <Criteres d={criteres} />
      {total > BORNE_CALENDRIER ? (
        <Alert type="warning" showIcon title={`${BORNE_CALENDRIER} éléments affichés sur ${total} : choisissez la semaine ou filtrez`} />
      ) : null}
      {corps}
      {legende.length ? (
        <ul className="df-cal-legende" aria-label={`Légende : ${membreDeCouleur?.label ?? ''}`}>
          {legende.map((l) => <li key={l.code}><i className={classeDeCouleur(l.rang)} aria-hidden="true" />{l.libelle}</li>)}
        </ul>
      ) : null}
    </section>
  );
}

const VUES_ADMISES: Vue[] = ['month', 'week', 'list'];
const classeDeCouleur = (rang: number | null) => (rang === null ? 'df-cal-neutre' : `df-graphique-c${rang + 1}`);

/** Un élément dans un jour (ou une barre sur plusieurs) : lien vers sa fiche, nom complet pour les lecteurs d'écran. */
function Puce({ e, premierJour, dernierJour, barre = false, prefixe }: { e: Element; premierJour: string; dernierJour: string; barre?: boolean; prefixe?: string }) {
  const avant = e.jours[0]! < premierJour;
  const apres = e.jours[e.jours.length - 1]! > dernierJour;
  const contenu = (
    <>
      {avant ? <span className="df-cal-suite" aria-hidden="true">‹ </span> : null}
      {e.heure && !avant ? <span className="df-cal-heure">{e.heure} </span> : null}
      {prefixe ? <span className="df-cal-prefixe">{prefixe} · </span> : null}
      <span className="df-cal-texte">{e.texte}</span>
      {apres ? <span className="df-cal-suite" aria-hidden="true"> ›</span> : null}
    </>
  );
  const classe = `df-cal-element ${classeDeCouleur(e.couleur)}${barre ? ' df-cal-barre-element' : ''}`;
  return e.adresse
    ? <Link className={classe} to={e.adresse} aria-label={e.nom} title={e.nom} data-enregistrement={e.id}>{contenu}</Link>
    : <span className={classe} aria-label={e.nom} title={e.nom} data-enregistrement={e.id} role="img">{contenu}</span>;
}

interface ProprietesDeVue { periode: Periode; elements: Element[]; aujourdhui: string; legende?: string }

function EnTeteDeJour({ jour, aujourdhui, long = false }: { jour: string; aujourdhui: string; long?: boolean }) {
  const numero = Number(jour.slice(8, 10));
  return (
    <th scope="col" aria-current={jour === aujourdhui ? 'date' : undefined} className={jour === aujourdhui ? 'df-cal-aujourdhui' : undefined}>
      <abbr title={jourEnToutesLettres(jour)}>{abregeDuJour(jour)}</abbr>{long ? ` ${numero}` : <span className="df-cal-numero-colonne">{numero}</span>}
    </th>
  );
}

function VueMois({ periode, elements, aujourdhui, legende }: ProprietesDeVue) {
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(new Set());
  const premier = ajouterJours(periode.debut, 1 - jourDeSemaine(periode.debut));
  const dernier = ajouterJours(periode.fin, 7 - jourDeSemaine(periode.fin));
  const jours = joursDe({ debut: premier, fin: dernier });
  const semaines = Array.from({ length: jours.length / 7 }, (_, i) => jours.slice(i * 7, i * 7 + 7));
  return (
    <div className="df-cal-cadre">
      <table className="df-cal-mois">
        <caption className="df-masque">{legende}</caption>
        <thead><tr>{jours.slice(0, 7).map((j) => <th key={j} scope="col"><abbr title={NOMS_LONGS[jourDeSemaine(j) - 1]}>{abregeDuJour(j)}</abbr></th>)}</tr></thead>
        <tbody>
          {semaines.map((semaine) => (
            <tr key={semaine[0]}>
              {semaine.map((j) => {
                if (j < periode.debut || j > periode.fin) return <td key={j} className="df-cal-hors" aria-hidden="true" />;
                const duJour = elements.filter((e) => e.jours.includes(j));
                const ouvert = ouverts.has(j);
                const montres = ouvert ? duJour : duJour.slice(0, PAR_JOUR_EN_MOIS);
                return (
                  <td key={j} className={j === aujourdhui ? 'df-cal-aujourdhui' : undefined} aria-current={j === aujourdhui ? 'date' : undefined}>
                    <div className="df-cal-jour"><span className="df-masque">{jourEnToutesLettres(j)}</span><span aria-hidden="true">{Number(j.slice(8, 10))}</span></div>
                    <ul className="df-cal-elements">
                      {montres.map((e) => <li key={e.id}><Puce e={e} premierJour={j} dernierJour={j} /></li>)}
                    </ul>
                    {duJour.length > PAR_JOUR_EN_MOIS ? (
                      <Button type="link" size="small" className="df-cal-autres" aria-expanded={ouvert}
                        onClick={() => setOuverts((avant) => { const apres = new Set(avant); if (ouvert) apres.delete(j); else apres.add(j); return apres; })}>
                        {ouvert ? 'Moins' : `+ ${duJour.length - PAR_JOUR_EN_MOIS} autre${duJour.length - PAR_JOUR_EN_MOIS > 1 ? 's' : ''}`}
                      </Button>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const NOMS_LONGS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

function VueSemaine({ periode, elements, aujourdhui, legende }: ProprietesDeVue) {
  const jours = joursDe(periode);
  return (
    <div className="df-cal-cadre">
      <table className="df-cal-semaine">
        <caption className="df-masque">{legende}</caption>
        <thead><tr>{jours.map((j) => <EnTeteDeJour key={j} jour={j} aujourdhui={aujourdhui} long />)}</tr></thead>
        <tbody>
          <tr>
            {jours.map((j) => (
              <td key={j} className={j === aujourdhui ? 'df-cal-aujourdhui' : undefined}>
                <ul className="df-cal-elements">
                  {elements.filter((e) => e.jours.includes(j)).map((e) => <li key={e.id}><Puce e={e} premierJour={j} dernierJour={j} /></li>)}
                </ul>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function VuePlanning({ periode, elements, lignes, texteDeLigne, libelleDeLigne, aujourdhui, legende, type }: ProprietesDeVue & {
  lignes: unknown[]; texteDeLigne(v: unknown): string; libelleDeLigne: string; type: TypeDePeriode;
}) {
  const jours = joursDe(periode);
  return (
    <div className="df-cal-cadre">
      <table className={`df-cal-planning df-cal-planning-${jours.length > 7 ? 'mois' : 'semaine'}`}>
        <caption className="df-masque">{legende}</caption>
        <thead>
          <tr>
            <th scope="col" className="df-cal-coin">{libelleDeLigne}</th>
            {jours.map((j) => <EnTeteDeJour key={j} jour={j} aujourdhui={aujourdhui} long={jours.length <= 7} />)}
          </tr>
        </thead>
        <tbody>
          {lignes.map((ligne) => {
            const cle = cleDeLigne(ligne);
            const siens = elements.filter((e) => cleDeLigne(e.ligne) === cle)
              .map((e) => ({ e, jours: e.jours.filter((j) => j >= periode.debut && j <= periode.fin) }))
              .filter((x) => x.jours.length > 0);
            const parId = new Map(siens.map((x) => [x.e.id, x]));
            const rangees = empiler(siens.map((x) => ({ id: x.e.id, jours: x.jours })));
            return (
              <Fragment key={cle}>
                {rangees.map((ids, r) => {
                  const cellules: ReactNode[] = [];
                  for (let i = 0; i < jours.length;) {
                    const j = jours[i]!;
                    const x = ids.map((id) => parId.get(id)!).find((y) => y.jours[0] === j);
                    if (!x) { cellules.push(<td key={j} className={j === aujourdhui ? 'df-cal-aujourdhui' : undefined} />); i += 1; continue; }
                    if (type === 'date') {
                      cellules.push(<td key={j} colSpan={x.jours.length} className="df-cal-occupe"><Puce e={x.e} premierJour={x.jours[0]!} dernierJour={x.jours[x.jours.length - 1]!} barre /></td>);
                      i += x.jours.length;
                    } else {
                      // Une date-heure : une puce dans chaque jour qu'elle touche.
                      for (const k of x.jours) cellules.push(<td key={k} className="df-cal-occupe"><Puce e={x.e} premierJour={k} dernierJour={k} /></td>);
                      i += x.jours.length;
                    }
                  }
                  return (
                    <tr key={`${cle}-${r}`} className={r > 0 ? 'df-cal-sous-rangee' : undefined}>
                      {r === 0 ? <th scope="row" rowSpan={rangees.length} data-ligne={cle}>{texteDeLigne(ligne)}</th> : null}
                      {cellules}
                    </tr>
                  );
                })}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function VueListe({ periode, elements, texteDeLigne, aujourdhui }: ProprietesDeVue & { texteDeLigne: ((v: unknown) => string) | null }) {
  const jours = joursDe(periode).filter((j) => elements.some((e) => e.jours.includes(j)));
  return (
    <ol className="df-cal-liste">
      {jours.map((j) => (
        <li key={j} aria-current={j === aujourdhui ? 'date' : undefined}>
          <h3 className={j === aujourdhui ? 'df-cal-aujourdhui' : undefined}>{jourEnToutesLettres(j, false)}</h3>
          <ul className="df-cal-elements">
            {elements.filter((e) => e.jours.includes(j)).map((e) => (
              <li key={e.id} data-ligne={texteDeLigne ? cleDeLigne(e.ligne) : undefined}>
                <Puce e={e} premierJour={j} dernierJour={j} prefixe={texteDeLigne ? texteDeLigne(e.ligne) : undefined} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

