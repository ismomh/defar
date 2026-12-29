// Créer un écran (docs/conception-ecrans-scenarios.md, section 4) : les choix à gauche, sur une seule page, et l'écran
// rendu à côté pour une personne du jeu d'essai. Chaque choix est préparé par le serveur sans rien écrire ; « Créer »
// envoie les opérations préparées en une seule saisie, qu'« Annuler » défait d'un coup.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import { useFiche, useIndex } from '../../api/requetes';
import { saisir } from '../../api/saisies';
import { Alerte, Bouton, BoutonIcone, LienBouton, Replie, Segmente, Silhouette, Vide } from '../../atelier/base';
import { Case, ChampChoix, ChampEtiquettes, ChampTexte, lireTexte, type Option } from '../../atelier/champs';
import { useLecture } from '../../atelier/saisie';
import { aller, noterEnCours } from '../../cadre/route';
import { useLibelleModule } from '../../metier/Liens';
import { MODELES } from '../../metier/ecrans';
import { ChoixIcone } from '../../metier/ChoixIcone';
import { Rendu } from '../../metier/Rendu';
import { Conditions } from './Apercu';
import { adresseCreation } from './commun';
import { ChoixPersonne } from './Personne';

type Forme = 'list' | 'form' | 'masterDetail' | 'dashboard' | 'wizard' | 'calendar';
interface ChampObjet { chemin: string; label: string; type: string; requis?: boolean; lecture?: string; specimen?: boolean; long?: boolean }
interface Objet { label: { singulier: string }; champs: ChampObjet[]; formes: { id: Forme; impossible?: string }[]; transitions: { id: string; label: string }[]; lignes: { relation: string; label: string }[]; dates: string[]; miens: { chemin: string; label: string }[]; filtres: { nom: string; label: string }[]; ecrans: { id: string; titre: string; forme: string }[]; etat?: string }
interface Groupe { titre?: string; champs: string[]; lignes?: string[] }
type Choix = Record<string, any>;
interface Preparation { module: string; fonctionnalite: string; entite: string; forme: Forme; objet: Objet | null; objets: { nom: string; label: string; dans: string[] }[]; objetsCites?: Record<string, Objet>; choix: Choix; titre: string; nom?: string; menu: Record<string, any> | null; menus: { groupes: string[]; repris?: string; nouveau: string }; roles: { nom: string; label: string; ouvre?: boolean }[]; refus?: { champ?: string; message: string }; operations?: any[]; empreinteElement: string; ecrans: { id: string; titre: string; forme: string }[]; montre: string; apercu?: any; statique?: any; remarques?: { code: string; message: string; membres?: string[] }[] }
interface Demande { entite?: string; forme?: Forme; titre?: string; nom?: string | null; choix?: Choix | null; menu?: Record<string, any> | null; roles?: string[]; montre?: string | null; persona?: string }

const FORMES: Record<Forme, [string, string, string]> = {
  list: ['Retrouver et ouvrir', 'la liste', 'M4 6h32M4 11h32M4 16h32M4 21h32'], form: ['Saisir ou consulter', 'le formulaire', 'M4 5h14v5H4zM22 5h14v5H22zM4 15h14v5H4zM22 15h14v5H22z'],
  masterDetail: ['Traiter à la chaîne', 'l\'écran', 'M4 6h12M4 11h12M4 16h12M4 21h12M21 4h15v18H21z'], dashboard: ['Compter et suivre', 'le tableau de bord', 'M5 21v-7M10 21V9M15 21v-4M21 5h15v6H21zM21 15h15v6H21z'],
  wizard: ['Saisir par étapes', 'l\'assistant de saisie', 'M4 5h9M16 5h9M28 5h8M4 11h32v10H4z'], calendar: ['Placer sur des jours', 'le calendrier', 'M4 4h32v18H4zM4 10h32M15 10v12M26 10v12'],
};
const phrase = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1).replace(/\.$/, '')}.`;
const basculer = <T,>(l: T[] | undefined, x: T, oui: boolean) => (oui ? [...(l ?? []).filter((y) => y !== x), x] : (l ?? []).filter((y) => y !== x));
const groupesDe = (forme: Forme, ch: Choix): Groupe[] | null => (forme === 'wizard' ? ch.etapes : forme === 'form' ? ch.sections : null);

/** Choix gardés le temps de la visite : on peut aller voir ailleurs, puis revenir. */
const gardees = new Map<string, Demande>();

function usePreparation(module: string, fonctionnalite: string) {
  const cle = `${module}/${fonctionnalite}`;
  const demande = useRef<Demande>(gardees.get(cle) ?? {});
  const numero = useRef(0);
  const minuterie = useRef<number | undefined>(undefined);
  const [reponse, setReponse] = useState<Preparation | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [, redessiner] = useState(0);
  /** Seule la dernière demande partie compte. */
  const preparer = async (): Promise<Preparation | null> => {
    clearTimeout(minuterie.current);
    minuterie.current = undefined;
    const n = ++numero.current;
    setEnCours(true);
    try {
      const r = await appeler<Preparation>('POST', '/api/ecrans/preparer', { module, fonctionnalite, ...demande.current });
      if (n !== numero.current) return null;
      setReponse(r);
      setErreur(null);
      setEnCours(false);
      return r;
    } catch (e) {
      if (n === numero.current) { setErreur((e as Error).message); setEnCours(false); }
      return null;
    }
  };
  const { data: index } = useIndex();
  useEffect(() => { void preparer(); return () => clearTimeout(minuterie.current); }, [index?.empreinte]); // eslint-disable-line react-hooks/exhaustive-deps
  /** `frappe` : un texte se prépare à la pause, un choix tout de suite. */
  const changer = (d: Demande, { frappe = false } = {}) => {
    demande.current = { ...demande.current, ...d };
    gardees.set(cle, demande.current);
    redessiner((x) => x + 1);
    if (!frappe) { void preparer(); return; }
    clearTimeout(minuterie.current);
    setEnCours(true);
    minuterie.current = window.setTimeout(() => void preparer(), 300);
  };
  return { cle, demande: demande.current, reponse, erreur, enCours, enAttente: () => minuterie.current !== undefined, preparer, changer, oublier: () => gardees.delete(cle) };
}

interface PropsLigne { nom: string; label: string; coche: boolean; cocher: (v: boolean) => void; milieu?: ReactNode; rang: number; nombre: number; deplacer: (sens: -1 | 1) => void; ferme: boolean }
const LigneAOrdonner = ({ nom, label, coche, cocher, milieu, rang, nombre, deplacer, ferme }: PropsLigne) => (
  <li className="creation-ligne" data-ligne={nom}>
    <Case label={label} lecture={ferme} valeur={coche} changer={cocher} />
    <div className="creation-milieu">{milieu}</div>
    <div className="gestes">{coche && !ferme && <>
      <BoutonIcone petit nom={`Monter « ${label} »`} icone="haut" isDisabled={rang === 0} onPress={() => deplacer(-1)} />
      <BoutonIcone petit nom={`Descendre « ${label} »`} icone="bas" isDisabled={rang === nombre - 1} onPress={() => deplacer(1)} />
    </>}</div>
  </li>
);
/** Retenus d'abord, dans leur ordre, puis les autres. */
const ordonner = (o: Objet, retenus: string[]) => [...retenus.flatMap((x) => o.champs.find((k) => k.chemin === x) ?? []), ...o.champs.filter((k) => !retenus.includes(k.chemin))];
const deplace = (l: string[], x: string, sens: number) => { const i = l.indexOf(x); const s = [...l]; const j = i + sens; if (i < 0 || j < 0 || j >= s.length) return l; [s[i], s[j]] = [s[j]!, s[i]!]; return s; };

export default function Creation({ module, fonctionnalite }: { module: string; fonctionnalite: string }) {
  const p = usePreparation(module, fonctionnalite);
  const { data: index } = useIndex();
  const element = { sorte: 'fonctionnalite', module, nom: fonctionnalite };
  const fiche = useFiche(element);
  const nomDuModule = useLibelleModule();
  const fermee = useLecture();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const r = p.reponse;
  const d = p.demande;
  const modifiee = Boolean(d.choix || d.titre);
  useEffect(() => { noterEnCours('creation-ecran', modifiee ? 'Nouvel écran' : null); return () => noterEnCours('creation-ecran', null); }, [modifiee]);
  if (fiche.error) return <div className="page"><Vide titre="Cette fonctionnalité n'existe pas, ou n'existe plus" action={<LienBouton href="#/modele/ecrans">Revenir aux écrans</LienBouton>} /></div>;
  if (!r) return <div className="page"><h1 tabIndex={-1}>Créer un écran</h1>{p.erreur ? <Alerte ton="erreur" titre="L'écran ne peut pas être préparé"><p>{phrase(p.erreur)}</p></Alerte> : <Silhouette annonce="Lecture de ce que l'écran peut montrer…" />}</div>;
  if (!r.objet) return <div className="page"><h1 tabIndex={-1}>Créer un écran</h1><Vide titre="Il faut d'abord un objet" action={<LienBouton href={`#/modele/objets/${module}`} variante="principal">Ajouter un objet</LienBouton>}><p>Un écran montre les fiches d'un objet, et « {nomDuModule(module)} » n'en décrit pas encore.</p></Vide></div>;

  const o = r.objet;
  // Un autre objet ou une autre forme vient d'être demandé : les choix affichés étaient ceux d'avant, ils attendent.
  const change = p.enCours && !d.choix && ((d.forme ?? r.forme) !== r.forme || (d.entite ?? r.entite) !== r.entite);
  const forme = p.enCours ? d.forme ?? r.forme : r.forme;
  // Tant que la personne n'a rien choisi, les choix sont ceux que propose le serveur.
  const ch: Choix = d.choix ?? r.choix;
  const ferme = Boolean(fermee);
  const poser = (faire: (c: Choix) => void, plus: Demande = {}, options = {}) => { const c = structuredClone(ch); faire(c); p.changer({ entite: r.entite, forme, menu: d.menu === undefined ? r.menu : d.menu, choix: c, ...plus }, options); };
  const refusDe = (champ: string) => (r.refus?.champ === champ ? phrase(r.refus.message) : null);
  const nomInvalide = d.nom ? lireTexte(d.nom, { motif: '^[a-z][a-z0-9-]*$', messageMotif: 'Un nom technique commence par une minuscule, avec des tirets pour séparer les mots (ex. demandes-a-traiter).' }).erreur ?? null : null;
  const manque = nomInvalide ?? (r.refus ? phrase(r.refus.message) : null);
  const optionsChamps = (garder: (k: ChampObjet) => unknown): Option[] => o.champs.filter((k) => !k.specimen && garder(k)).map((k) => ({ valeur: k.chemin, libelle: k.label }));
  const choix = (label: string, valeur: any, options: Option[], changer: (v: any) => void, vide?: string, aide?: string) => <ChampChoix label={label} valeur={valeur ?? null} options={options} vide={vide} aide={aide} lecture={ferme} changer={changer} />;

  const colonnes = (filtres: boolean) => {
    const retenues: string[] = ch.colonnes ?? [];
    return (
      <fieldset className="creation-table"><legend>Colonnes, dans l'ordre</legend><ul>
        {ordonner(o, retenues).filter((k) => !k.specimen).map((k) => { const i = retenues.indexOf(k.chemin); return (
          <LigneAOrdonner key={k.chemin} nom={k.chemin} label={k.label} ferme={ferme} coche={i >= 0} rang={i} nombre={retenues.length} deplacer={(s) => poser((c) => { c.colonnes = deplace(c.colonnes, k.chemin, s); })}
            cocher={(v) => poser((c) => { c.colonnes = basculer(c.colonnes, k.chemin, v); if (!v) c.filtres = basculer(c.filtres, k.chemin, false); })}
            milieu={filtres && i >= 0 && <Case label={<>Filtre<span className="sr"> par {k.label}</span></>} lecture={ferme} valeur={(ch.filtres ?? []).includes(k.chemin)} changer={(v) => poser((c) => { c.filtres = basculer(c.filtres, k.chemin, v); })} />} />
        ); })}
      </ul></fieldset>
    );
  };
  /** Champs d'un formulaire (par section), d'un assistant (par étape), ou d'une fiche (sans rangement). */
  const champs = (mot: 'Section' | 'Étape' | null) => {
    const groupes: Groupe[] = groupesDe(forme, ch) ?? [{ champs: ch.champs ?? [] }];
    const lire = (c: Choix) => groupesDe(forme, c);
    return (
      <fieldset className="creation-table"><legend>Champs, dans l'ordre</legend><ul>
        {ordonner(o, groupes.flatMap((g) => g.champs ?? [])).filter((k) => (forme === 'form' || !k.specimen) && k.chemin !== (mot ? o.etat : null)).map((k) => {
          const g = groupes.findIndex((x) => (x.champs ?? []).includes(k.chemin));
          const liste = g < 0 ? [] : groupes[g]!.champs;
          const note = [k.requis && 'obligatoire', k.lecture, k.specimen && 'spécimen de signature'].filter(Boolean).join(', ');
          return (
            <LigneAOrdonner key={k.chemin} nom={k.chemin} label={note ? `${k.label} (${note})` : k.label} ferme={ferme} coche={g >= 0} rang={liste.indexOf(k.chemin)} nombre={liste.length}
              cocher={(v) => poser((c) => { const gs = lire(c); if (!gs) c.champs = basculer(c.champs, k.chemin, v); else if (v) gs.at(-1)!.champs = [...(gs.at(-1)!.champs ?? []), k.chemin]; else for (const s of gs) s.champs = basculer(s.champs, k.chemin, false); })}
              deplacer={(s) => poser((c) => { const gs = lire(c); if (gs) gs[g]!.champs = deplace(gs[g]!.champs, k.chemin, s); else c.champs = deplace(c.champs, k.chemin, s); })}
              milieu={mot && g >= 0 && groupes.length > 1 && <ChampChoix label={`${mot} de « ${k.label} »`} labelCache lecture={ferme} valeur={g} options={groupes.map((x, n) => ({ valeur: n, libelle: x.titre || `${mot} ${n + 1}` }))} changer={(n) => poser((c) => { lire(c)!.forEach((s, i) => { s.champs = i === n ? [...s.champs, k.chemin] : basculer(s.champs, k.chemin, false); }); })} />} />
          );
        })}
      </ul></fieldset>
    );
  };
  const rangements = (mot: 'Section' | 'Étape', min: number, max: number) => {
    const groupes = groupesDe(forme, ch) ?? [];
    return (
      <div className="creation-rangements" role="group" aria-label={`${mot}s`}>
        {groupes.map((g, i) => (
          <div key={i} className="creation-rangement"><ChampTexte label={`${mot} ${i + 1}`} lecture={ferme} valeur={g.titre ?? ''} changer={(t) => poser((c) => { groupesDe(forme, c)![i]!.titre = t; }, {}, { frappe: true })} />
            {!ferme && groupes.length > min && <BoutonIcone petit nom={`Retirer « ${g.titre || `${mot} ${i + 1}`} »`} icone="fermer" onPress={() => poser((c) => {
              // Ce que tenait la section retirée passe à sa voisine : rien ne disparaît sans qu'on le décoche.
              const gs = groupesDe(forme, c)!;
              const [parti] = gs.splice(i, 1);
              const voisin = gs[Math.max(0, i - 1)]!;
              voisin.champs = [...voisin.champs, ...parti!.champs];
              if (parti!.lignes?.length) voisin.lignes = [...(voisin.lignes ?? []), ...parti!.lignes];
            })} />}</div>
        ))}
        {!ferme && groupes.length < max && <Bouton petit icone="plus" onPress={() => poser((c) => { const gs = groupesDe(forme, c)!; gs.push({ titre: `${mot} ${gs.length + 1}`, champs: [], ...(forme === 'wizard' ? { lignes: [] } : {}) }); })}>{mot === 'Étape' ? 'Ajouter une étape' : 'Ajouter une section'}</Bouton>}
      </div>
    );
  };
  const coche = (cle: string, label: string, valeur: boolean) => <Case label={label} lecture={ferme} valeur={valeur} changer={(v) => poser((c) => { c[cle] = v; })} />;
  // Dans l'ordre du cycle, quel que soit celui des choix.
  const boutonsDuCycle = o.transitions.length > 0 && <ChampEtiquettes label="Boutons du cycle de vie" lecture={ferme} valeurs={ch.transitions ?? []} ajouter="Ajouter un bouton…" options={o.transitions.map((t) => ({ valeur: t.id, libelle: t.label }))} aide="Chacun n'apparaît qu'à qui peut agir, dans l'état voulu." changer={(v) => poser((c) => { c.transitions = o.transitions.map((t) => t.id).filter((t) => v.includes(t)); })} />;
  const lignesSaisies = o.lignes.length > 0 && <ChampEtiquettes label="Lignes saisies avec lui" lecture={ferme} valeurs={ch.lignes ?? []} ajouter="Ajouter des lignes…" options={o.lignes.map((l) => ({ valeur: l.relation, libelle: l.label }))} changer={(v) => poser((c) => { c.lignes = v; })} />;
  const filtre = choix('Données visibles', ch.filtre, [...o.miens.map((m) => ({ valeur: { miens: m.chemin }, libelle: `Les siennes (${m.label} connecté)` })), ...o.filtres.map((f) => ({ valeur: f.nom, libelle: `Règle : ${f.label}` }))], (v) => poser((c) => { c.filtre = v; }), 'Toutes celles que la personne peut lire');
  const ouvre = (label: string) => choix(label, ch.ouvre ? (ch.ouvre.ecran ? { ecran: ch.ouvre.ecran } : { nouveau: true }) : null, [{ valeur: { nouveau: true }, libelle: 'Un formulaire, créé avec' }, ...o.ecrans.filter((e) => ['form', 'wizard'].includes(e.forme)).map((e) => ({ valeur: { ecran: e.id }, libelle: `${e.titre} (existe déjà)` }))], (v) => poser((c) => { c.ouvre = v; }, v?.nouveau ? {} : { montre: null }), 'Rien');

  const contenu = () => {
    switch (forme) {
      case 'list': {
        const tri = String(ch.tri?.[0] ?? '');
        const textes = optionsChamps((k) => k.type === 'text');
        return <>
          {colonnes(true)}
          {ouvre('Une ligne ouvre')}
          {ch.ouvre && coche('creer', 'Bouton « Ajouter » en tête', ch.creer !== false)}
          {filtre}
          <div className="creation-paire">
            {choix('Trier par', tri.replace(/^-/, '') || null, optionsChamps((k) => !k.long && !['file', 'image', 'json'].includes(k.type)), (v) => poser((c) => { c.tri = v ? [`${tri.startsWith('-') ? '-' : ''}${v}`] : []; }), 'Sans ordre particulier')}
            {tri && choix('Sens', tri.startsWith('-') ? 'desc' : 'asc', [{ valeur: 'asc', libelle: 'Croissant' }, { valeur: 'desc', libelle: 'Décroissant' }], (v) => poser((c) => { c.tri = [`${v === 'desc' ? '-' : ''}${tri.replace(/^-/, '')}`]; }))}
          </div>
          {textes.length > 0 && <ChampEtiquettes label="Recherche d'un texte dans" lecture={ferme} valeurs={ch.recherche ?? []} options={textes} vide="Aucun champ" changer={(v) => poser((c) => { c.recherche = v; })} />}
        </>;
      }
      case 'form': return <>{champs('Section')}{rangements('Section', 1, 12)}{lignesSaisies}{coche('enregistrer', 'Bouton « Enregistrer »', ch.enregistrer !== false)}{coche('supprimer', 'Bouton « Supprimer »', ch.supprimer === true)}{boutonsDuCycle}</>;
      case 'masterDetail': return <>{colonnes(false)}{filtre}<h3>La fiche de la ligne choisie</h3>{champs(null)}{lignesSaisies}{coche('enregistrer', 'Bouton « Enregistrer »', ch.enregistrer === true)}{boutonsDuCycle}</>;
      case 'wizard': {
        const etapes: Groupe[] = ch.etapes ?? [];
        return <>{champs('Étape')}{rangements('Étape', 2, 10)}
          {o.lignes.map((l) => { const i = etapes.findIndex((e) => e.lignes?.includes(l.relation)); return <div key={l.relation}>{choix(`Étape des lignes « ${l.label} »`, i < 0 ? null : i, etapes.map((e, n) => ({ valeur: n, libelle: e.titre || `Étape ${n + 1}` })), (v) => poser((c) => { (c.etapes as Groupe[]).forEach((e, n) => { e.lignes = basculer(e.lignes, l.relation, n === v); }); }), 'Aucune')}</div>; })}
          <p className="aide">« Abandonner » et « Enregistrer » sont mis d'office à la fin.</p>{boutonsDuCycle}</>;
      }
      case 'calendar': {
        const date = (k: ChampObjet) => o.dates.includes(k.chemin);
        const typeDe = (c?: string | null) => o.champs.find((k) => k.chemin === c)?.type;
        return <>
          <div className="creation-paire">
            {choix('Date de début', ch.debut, optionsChamps(date), (v) => poser((c) => { c.debut = v; if (c.fin === v || typeDe(c.fin) !== typeDe(v)) c.fin = null; }))}
            {choix('Date de fin', ch.fin, optionsChamps((k) => date(k) && k.chemin !== ch.debut && k.type === typeDe(ch.debut)), (v) => poser((c) => { c.fin = v; }), 'Le même jour')}
            {choix('Texte affiché', ch.libelle, optionsChamps((k) => !k.long), (v) => poser((c) => { c.libelle = v; }))}
            {choix('S\'ouvre sur', ch.vue ?? 'month', [{ valeur: 'day', libelle: 'Le jour' }, { valeur: 'week', libelle: 'La semaine' }, { valeur: 'month', libelle: 'Le mois' }], (v) => poser((c) => { c.vue = v; }))}
            {choix('Une ligne du planning par', ch.ligne, optionsChamps((k) => ['relation', 'reference', 'enum'].includes(k.type)), (v) => poser((c) => { c.ligne = v; }), 'Un seul planning')}
            {choix('Couleur selon', ch.couleur, optionsChamps((k) => k.type === 'enum'), (v) => poser((c) => { c.couleur = v; }), 'Une seule couleur')}
          </div>
          {filtre}{ouvre('Un élément ouvre')}
        </>;
      }
      default: {
        const liste: Choix[] = ch.indicateurs ?? [];
        return <>
          {liste.map((x, i) => {
            const oi = r.objetsCites?.[x.entite] ?? o;
            const nombres = oi.champs.filter((k) => ['integer', 'decimal', 'amount'].includes(k.type));
            const mesures = [{ valeur: 'count', libelle: 'Combien il y en a' }, ...nombres.flatMap((k) => [{ valeur: `sum:${k.chemin}`, libelle: `Total : ${k.label}` }, { valeur: `avg:${k.chemin}`, libelle: `Moyenne : ${k.label}` }])];
            const groupes = [...oi.champs.filter((k) => ['enum', 'boolean', 'relation', 'reference'].includes(k.type)).map((k) => ({ valeur: k.chemin, libelle: k.label })), ...oi.dates.map((c) => ({ valeur: `month:${c}`, libelle: `${oi.champs.find((k) => k.chemin === c)?.label}, par mois` }))];
            const un = (faire: (y: Choix) => void, options = {}) => poser((c) => faire(c.indicateurs[i]), {}, options);
            return (
              <section key={i} className="creation-indicateur" aria-label={`Indicateur ${i + 1}`}>
                <div className="partie-tete"><h3>Indicateur {i + 1}</h3>{!ferme && liste.length > 1 && <div className="gestes"><BoutonIcone petit nom={`Retirer l'indicateur ${i + 1}`} icone="fermer" onPress={() => poser((c) => { c.indicateurs.splice(i, 1); })} /></div>}</div>
                <div className="creation-paire">
                  {choix('Montré par', x.genre, [{ valeur: 'chiffre', libelle: 'Un chiffre' }, { valeur: 'graphique', libelle: 'Un graphique' }, { valeur: 'tableau', libelle: 'Un tableau' }], (v) => un((y) => { y.genre = v; }))}
                  {choix('Objet', x.entite, r.objets.map((y) => ({ valeur: y.nom, libelle: y.label })), (v) => poser((c) => { c.indicateurs[i] = { genre: x.genre, entite: v, mesure: 'count', filtre: null }; }))}
                  {choix('Ce qu\'on compte', x.mesure ?? 'count', mesures, (v) => un((y) => { y.mesure = v; }))}
                  {x.genre !== 'chiffre' && choix('Réparti par', x.groupe, groupes, (v) => un((y) => { y.groupe = v; }))}
                  {oi.filtres.length > 0 && choix('Données comptées', x.filtre, oi.filtres.map((f) => ({ valeur: f.nom, libelle: `Règle : ${f.label}` })), (v) => un((y) => { y.filtre = v; }), 'Toutes')}
                  <ChampTexte label="Libellé" lecture={ferme} valeur={x.libelle ?? ''} aide="Vide : tiré des choix." changer={(t) => un((y) => { y.libelle = t.trim() || undefined; }, { frappe: true })} />
                </div>
              </section>
            );
          })}
          {!ferme && <Bouton petit icone="plus" onPress={() => poser((c) => { (c.indicateurs ??= []).push({ genre: 'chiffre', entite: r.entite, mesure: 'count', filtre: null }); })}>Ajouter un indicateur</Bouton>}
        </>;
      }
    }
  };

  const menu = d.menu === undefined ? r.menu : d.menu;
  const poserMenu = (m: Record<string, any> | null, options = {}) => p.changer({ menu: m }, options);
  const ouvrent = r.roles.filter((x) => x.ouvre);
  const autres = r.roles.filter((x) => !x.ouvre);
  const fonctionnalites = (index?.modules ?? []).flatMap((m) => (m.fonctionnalites ?? []).map((f) => ({ valeur: `${m.nom}/${f.nom}`, libelle: f.label, ...(index!.modules.length > 1 ? { detail: m.label } : {}) })));
  const dans = r.objets.find((x) => x.nom === r.entite)?.dans ?? [];

  const creer = async () => {
    if (occupe) return;
    setOccupe(true);
    setRefus(null);
    try {
      // Une frappe encore en attente : ce qui se crée est ce que la page vient de montrer.
      const pret = p.enAttente() || p.enCours ? await p.preparer() : r;
      if (!pret?.operations || nomInvalide) return;
      const f = (await fiche.refetch()).data;
      if (f?.empreinteElement !== pret.empreinteElement) { await p.preparer(); setRefus('La fonctionnalité vient de changer ailleurs. L\'écran a été préparé de nouveau : relisez-le, puis créez-le.'); return; }
      await saisir(element, { operations: pret.operations });
      p.oublier();
      noterEnCours('creation-ecran', null);
      aller(adresseDe({ sorte: 'ecran', module, fonctionnalite, nom: pret.nom! })!);
    } catch (e) { setRefus((e as Error).message); await p.preparer(); } finally { setOccupe(false); }
  };
  const annuler = () => { p.oublier(); noterEnCours('creation-ecran', null); aller('#/modele/ecrans'); };

  const a = r.apercu;
  const vu = a?.ecrans?.[0];
  const montre = r.ecrans.find((x) => x.id === r.montre);
  const remarques = [...new Map((r.remarques ?? []).map((x) => [x.message, x])).values()];
  const oubli = ['form', 'wizard'].includes(forme) ? r.remarques?.find((x) => x.code === 'obligatoire-oublie' && x.membres) : undefined;
  const remettre = () => poser((c) => {
    const gs = groupesDe(forme, c)!;
    const lignes = o.lignes.map((l) => l.relation);
    for (const m of oubli!.membres!) { if (!lignes.includes(m)) gs[0]!.champs.push(m); else if (forme === 'wizard') gs[0]!.lignes = [...(gs[0]!.lignes ?? []), m]; else c.lignes = [...(c.lignes ?? []), m]; }
  });

  return (
    <div className="creation">
      <section className="creation-choix" aria-labelledby="titre-creation">
        <h1 id="titre-creation" tabIndex={-1}>Créer un écran</h1>
        {fermee && <p className="fiche-lecture">En lecture : {fermee}</p>}
        <ChampChoix label="À partir de quel objet ?" lecture={ferme} valeur={r.entite} options={r.objets.map((x) => ({ valeur: x.nom, libelle: x.label, ...(x.dans.length ? { detail: `Se saisit dans ${x.dans.join(', ')}` } : {}) }))} changer={(entite) => p.changer({ entite, forme, choix: null, menu: undefined })} />
        {dans.length > 0 && <p className="aide">« {o.label.singulier} » se saisit d'ordinaire dans « {dans[0]} », avec les droits de celui-ci : un écran à part est rarement utile.</p>}
        <fieldset className="creation-formes" disabled={ferme}><legend className="champ-label">Quelle forme ?</legend>
          {o.formes.map((f) => (
            <label key={f.id} className={f.impossible ? 'est-impossible' : undefined}><input type="radio" name="forme" value={f.id} checked={f.id === forme} disabled={Boolean(f.impossible)} onChange={() => p.changer({ entite: r.entite, forme: f.id, choix: null, menu: undefined, montre: null })} />
              <svg width="40" height="26" viewBox="0 0 40 26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={FORMES[f.id][2]} /></svg>
              <strong>{MODELES[f.id]}</strong><small>{f.impossible ?? FORMES[f.id][0]}</small></label>
          ))}
        </fieldset>
        {forme === 'masterDetail' && <p className="aide">Une liste dont la ligne ouvre un formulaire montre déjà la fiche à côté : préférez-la, sauf pour traiter les fiches l'une après l'autre.</p>}
        <ChampTexte label="Titre" requis lecture={ferme} valeur={d.titre ?? r.titre} erreur={refusDe('titre')} changer={(titre) => p.changer({ titre }, { frappe: true })} />
        <h2>Que montre-t-il ?</h2>
        {change ? <Silhouette annonce="Les choix se préparent…" /> : contenu()}
        <h2>Qui l'ouvre, et d'où ?</h2>
        <Case label="Au menu de l'application" lecture={ferme} valeur={Boolean(menu)} changer={(v) => poserMenu(v ? {} : null)} />
        {menu && (r.menus.repris ? <p className="aide">Le groupe « {r.menus.repris} » reprend déjà toutes les entrées de ce module.</p>
          : choix('Groupe du menu', menu.groupe ?? r.menu?.groupe ?? null, [...new Set([...r.menus.groupes, r.menus.nouveau])].map((g) => ({ valeur: g, libelle: r.menus.groupes.includes(g) ? g : `${g} (nouveau groupe)` })), (groupe) => poserMenu({ ...menu, groupe })))}
        <p className="aide">{ouvrent.length ? `Rôles qui y ont accès : ${ouvrent.map((x) => x.label).join(', ')}.` : r.roles.length ? 'Aucun rôle n\'a encore accès à cette fonctionnalité.' : 'Ce module n\'a pas encore de rôle : personne ne verra l\'écran tant qu\'il n\'en a pas.'}</p>
        {autres.length > 0 && <ChampEtiquettes label="Donner l'accès à" lecture={ferme} valeurs={d.roles ?? []} vide="Aucun autre rôle" ajouter="Ajouter un rôle…" options={autres.map((x) => ({ valeur: x.nom, libelle: x.label }))} aide="Toute la fonctionnalité leur est ouverte, pas seulement cet écran." changer={(roles) => p.changer({ roles })} />}
        <Replie titre="Autres réglages" ouvert={Boolean(refusDe('nom') ?? nomInvalide) || undefined}>
          <ChampChoix label="Fonctionnalité" lecture={ferme} valeur={p.cle} options={fonctionnalites} changer={(v: string) => { const [m, f] = v.split('/'); gardees.set(v, { ...d, choix: null, entite: undefined, menu: undefined }); noterEnCours('creation-ecran', null); aller(adresseCreation(m!, f!)); }} />
          {menu && <><ChampTexte label="Libellé au menu" lecture={ferme} valeur={menu.libelle ?? ''} aide="Vide : le titre de l'écran." changer={(t) => poserMenu({ ...menu, libelle: t.trim() || undefined }, { frappe: true })} /><ChoixIcone label="Icône au menu" sujet={menu.libelle || d.titre || r.titre} lecture={ferme} valeur={menu.icone ?? null} changer={(v) => poserMenu({ ...menu, icone: v ?? undefined })} /></>}
          <ChampTexte label="Nom technique" lecture={ferme} valeur={d.nom ?? ''} invite={r.nom} erreur={nomInvalide ?? refusDe('nom')} aide="Vide : tiré du titre. Il ne se change plus ensuite." changer={(t) => p.changer({ nom: t.trim() || null }, { frappe: true })} />
        </Replie>
        <div className="creation-pied">
          <p className="formulaire-refus" role="status">{refus ?? (p.erreur ? phrase(p.erreur) : manque) ?? ''}</p>
          <div className="gestes"><Bouton variante="principal" empeche={fermee ?? manque} isDisabled={!r.operations && !manque} isPending={occupe} onPress={() => void creer()}>{`Créer ${FORMES[forme][1]}${r.ecrans?.length > 1 ? ' et son formulaire' : ''}`}</Bouton><Bouton variante="nu" onPress={annuler}>Annuler</Bouton></div>
        </div>
      </section>
      <section className="creation-rendu" aria-label="L'écran, tel qu'il sera" aria-busy={p.enCours || undefined}>
        {r.refus ? <Vide titre="L'écran s'affichera ici"><p>{phrase(r.refus.message)}</p></Vide> : <>
          {r.ecrans.length > 1 && <Segmente label="Écran montré" valeur={r.montre === r.ecrans[1]!.id ? 'compagnon' : 'ecran'} options={r.ecrans.map((x, i) => ({ valeur: i ? 'compagnon' : 'ecran', libelle: MODELES[x.forme] ?? x.forme }))} changer={(v) => p.changer({ montre: v === 'compagnon' ? 'compagnon' : null })} />}
          {a?.personas?.length > 0 && <ChoixPersonne personnes={a.personas} valeur={a.persona} changer={(persona) => p.changer({ persona })} />}
          <Rendu html={vu?.rendu ?? r.statique?.rendu ?? ''} titre={montre?.titre ?? r.titre} />
          <Conditions conditions={vu?.conditions ?? r.statique?.conditions} />
          <p className="aide">{vu ? 'Rempli avec le jeu d\'essai. L\'application aura son propre habillage.' : `Montré sans données : ${r.statique?.raison ?? 'le jeu d\'essai n\'a rien à montrer ici'}.`}</p>
          {remarques.length > 0 && <Alerte ton="attention" titre="À savoir avant de créer" actions={oubli && !ferme && <Bouton onPress={remettre}>Les ajouter</Bouton>}><ul>{remarques.map((x) => <li key={x.message}>{x.message}{x.code === 'role-sans-droit' && <> <a href={`#/modele/droits/${module}`}>Voir les droits</a></>}</li>)}</ul></Alerte>}
        </>}
      </section>
    </div>
  );
}
