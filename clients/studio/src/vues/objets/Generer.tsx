// « Générer… » depuis un objet (docs/conception-generer-depuis-un-objet.md, maquette UX-GO) : un cycle de vie pris d'un
// modèle, des écrans, le menu et les droits, chacun facultatif, et leur aperçu à côté. Le serveur prépare chaque choix
// sans rien écrire ; « Générer » écrit tout en une seule saisie, qu'« Annuler » défait d'un coup.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { appeler } from '../../api/client';
import { useIndex } from '../../api/requetes';
import { defaire, generer } from '../../api/saisies';
import type { Element } from '../../api/types';
import { Alerte, Bouton, LienBouton, Replie, Segmente, Silhouette, Vide } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte, type Option } from '../../atelier/champs';
import { Icone, type NomIcone } from '../../atelier/Icone';
import { useLecture } from '../../atelier/saisie';
import { essayer } from '../../cadre/Cadre';
import { aller, noterEnCours } from '../../cadre/route';
import { MODELES } from '../../metier/ecrans';
import { ChoixIcone } from '../../metier/ChoixIcone';
import { useLibelleModule } from '../../metier/Liens';
import { dessinDuModele, Niveau, quiTient, type DefinitionModele, type Modele } from '../../metier/modelesDeCycle';
import { Rendu } from '../../metier/Rendu';
import { Schema } from '../../schema';
import { Conditions } from '../ecrans/Apercu';
import { ChoixPersonne } from '../ecrans/Personne';

type Forme = 'form' | 'list' | 'masterDetail' | 'dashboard' | 'calendar';
type Attribution = { role: string } | { nouveau: string };
interface Preparation {
  label: { singulier: string; pluriel: string }; impossible: string | null; sansCycle: string | null; cycleExistant: { fonctionnalite: string; label: string } | null;
  modeles: Modele[]; modele: string | null; cycle: DefinitionModele | null; places: { id: string; label: string; choix: Attribution }[]; roles: { nom: string; label: string }[];
  fonctionnalites: { nom: string; label: string; cycle: boolean }[]; fonctionnalite: string | null;
  ecrans: { forme: Forme; impossible: string | null; dejaLa: string | null; titre: string; titrePropose: string; coche: boolean }[];
  menu: { libelle: string; icone: string | null; groupe: string | null } | null; menus: { groupes: string[]; repris: string | null; nouveau: string }; droits: boolean; personnes: boolean; prevenir: boolean; messages?: string[];
  refus: { message: string; champ: string | null } | null; remarques: string[]; phrases: { role: string; nouveau: boolean; texte: string }[]; ajoutes: string[]; crees: { forme: Forme; titre: string }[]; entrees: string[]; nouvellesPersonnes?: string[];
  montre: string | null; inventees?: boolean; apercu: any; statique?: any; empreinteElement: string;
}
interface Demande { modele?: string | null; acteurs?: Record<string, Attribution>; fonctionnalite?: string | null; ecrans?: Forme[]; titres?: Record<string, string>; menu?: { libelle?: string; icone?: string | null; groupe?: string | null } | null; droits?: boolean; personnes?: boolean; prevenir?: boolean; montre?: string; persona?: string }
interface Resultat { cycle: Element | null; ecrans: { titre: string; forme: Forme; element: Element }[]; entrees: string[]; roles: string[]; personnes: string[]; messages: string[]; droits: boolean }

const AIDES: Record<Forme, string> = {
  form: 'Saisir et consulter ; porte les boutons du cycle.', list: 'Retrouver, filtrer, ouvrir une fiche.', masterDetail: 'Ce qui attend quelqu\'un, l\'un après l\'autre.',
  dashboard: 'Combien, et dans quel état.', calendar: 'Placer les fiches sur leurs dates.',
};
const NOMS: Record<Forme, string> = { form: 'Fiche', list: 'Liste', masterDetail: 'À traiter', dashboard: 'Tableau de bord', calendar: 'Calendrier' };
const EN_VUE = 3;
const NOUVELLE = '@nouvelle';
const phrase = (t: string) => `${t.charAt(0).toUpperCase()}${t.slice(1).replace(/\.$/, '')}.`;
const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

/** Choix gardés le temps de la visite : on peut aller voir ailleurs, puis revenir. */
const gardees = new Map<string, Demande>();

function usePreparation(module: string, entite: string, depart: Demande) {
  const cle = `${module}/${entite}`;
  const demande = useRef<Demande>({ ...(gardees.get(cle) ?? {}), ...depart });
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
      const r = await appeler<Preparation>('POST', '/api/objets/generer/preparer', { module, entite, ...demande.current });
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
    clearTimeout(minuterie.current);
    if (!frappe) { void preparer(); return; }
    setEnCours(true);
    minuterie.current = window.setTimeout(() => void preparer(), 300);
  };
  return { demande: demande.current, reponse, erreur, enCours, enAttente: () => minuterie.current !== undefined, preparer, changer, oublier: () => { gardees.delete(cle); demande.current = {}; } };
}

/** Modèles de cycle au choix : les premiers, puis tous. Celui qui est pris reste toujours en vue. */
function ChoixDuModele({ modeles, valeur, changer, lecture }: { modeles: Modele[]; valeur: string | null; changer: (nom: string | null) => void; lecture: boolean }) {
  const [tous, setTous] = useState(false);
  const vus = tous || modeles.length <= EN_VUE + 1 ? modeles : modeles.filter((m, i) => i < EN_VUE || m.nom === valeur);
  const ligne = (nom: string | null, titre: string, aide: string | undefined, marque?: ReactNode) => (
    <label key={nom ?? '@aucun'} className="generer-modele"><input type="radio" name="modele-de-cycle" checked={valeur === nom} disabled={lecture} onChange={() => changer(nom)} /><strong>{titre}</strong>{marque ?? <span />}{aide && <small>{aide}</small>}</label>
  );
  return (
    <fieldset className="generer-modeles"><legend className="sr">Modèle de cycle de vie</legend>
      {vus.map((m) => ligne(m.nom, m.definition.label, m.definition.description, <Niveau m={m} />))}
      {ligne(null, 'Aucun', 'Une fiche se crée et se modifie, sans étapes.')}
      {vus.length < modeles.length && <button type="button" className="lien" onClick={() => setTous(true)}>Tous les modèles ({modeles.length})</button>}
    </fieldset>
  );
}

export default function Generer({ module, entite, modele, sansEcrans }: { module: string; entite: string; modele?: string | null; sansEcrans?: boolean }) {
  const p = usePreparation(module, entite, { ...(modele ? { modele, montre: 'cycle' } : {}), ...(sansEcrans ? { ecrans: [] } : {}) });
  const nomDuModule = useLibelleModule();
  const fermee = useLecture();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [fait, setFait] = useState<Resultat | null>(null);
  const element: Element = { sorte: 'entite', module, nom: entite };
  const cle = `generer:${module}/${entite}`;
  const r = p.reponse;
  const d = p.demande;
  const modifiee = !fait && Boolean(d.titres || d.acteurs);
  useEffect(() => { noterEnCours(cle, modifiee ? 'Ce que vous alliez générer' : null); return () => noterEnCours(cle, null); }, [modifiee, cle]);
  if (!r) return <div className="page"><h1 tabIndex={-1}>Générer depuis un objet</h1>{p.erreur ? <Alerte ton="erreur" titre="Rien ne peut être préparé ici" actions={<LienBouton href="#/modele/objets">Revenir aux objets</LienBouton>}><p>{phrase(p.erreur)}</p></Alerte> : <Silhouette annonce="Lecture de l'objet…" />}</div>;

  const nom = r.label.singulier;
  if (fait) return <Fait nom={nom} module={module} element={element} fait={fait} annuler={async () => { if (await defaire('annuler')) setFait(null); }} />;
  if (r.impossible) return <div className="page"><h1 tabIndex={-1}>Générer pour « {nom} »</h1><Vide titre="Cet objet n'a pas d'écrans à lui" action={<LienBouton href={adresseDe(element)!}>Revenir à l'objet</LienBouton>}><p>{r.impossible}</p></Vide></div>;

  const ferme = Boolean(fermee);
  const refusDe = (champ: string) => (r.refus?.champ === champ ? phrase(r.refus.message) : null);
  const coches = d.ecrans ?? r.ecrans.filter((e) => e.coche).map((e) => e.forme);
  const cocher = (forme: Forme, oui: boolean) => { const ecrans = oui ? [...coches, forme] : coches.filter((f) => f !== forme); p.changer({ ecrans, ...(oui ? { montre: forme } : {}) }); };
  const choixDuRole = (a: Attribution) => ('role' in a ? r.roles.find((x) => x.nom === a.role)?.label ?? a.role : a.nouveau);
  const nomDe = (place: string) => { const x = r.places.find((y) => y.id === place); return x ? choixDuRole(d.acteurs?.[place] ?? x.choix) : place; };
  const attribuer = (place: { id: string; label: string; choix: Attribution }) => {
    const v = d.acteurs?.[place.id] ?? place.choix;
    const options: Option[] = [...r.roles.map((x) => ({ valeur: { role: x.nom }, libelle: x.label })), { valeur: { nouveau: place.label }, libelle: `Nouveau rôle «\u00a0${place.label}\u00a0»` }];
    return <ChampChoix key={place.id} label={place.label} lecture={ferme} valeur={v} options={options} changer={(x) => p.changer({ acteurs: { ...d.acteurs, [place.id]: x } })} />;
  };
  const menu = r.menu;
  const poserMenu = (m: Demande['menu'], options = {}) => p.changer({ menu: m === null ? null : { ...d.menu, ...m } }, options);
  const crees = r.crees.length;
  const compte = [r.cycle && '1 cycle de vie', crees && pluriel(crees, 'écran'), r.entrees.length && pluriel(r.entrees.length, 'entrée de menu', 'entrées de menu'), r.droits && r.phrases.length && 'les droits'].filter(Boolean);
  const manque = r.refus ? phrase(r.refus.message) : null;

  const ecrire = async () => {
    if (occupe) return;
    setOccupe(true);
    setRefus(null);
    try {
      // Une frappe encore en attente : ce qui s'écrit est ce que la page vient de montrer.
      const pret = p.enAttente() || p.enCours ? await p.preparer() : r;
      if (!pret || pret.refus) return;
      const rep = await generer(element, { module, entite, ...d }, pret.empreinteElement);
      noterEnCours(cle, null);
      if (rep.genere) setFait(rep.genere as Resultat);
    } catch (e) { setRefus((e as Error).message); await p.preparer(); } finally { setOccupe(false); }
  };

  const onglets = [...(r.cycle ? [{ valeur: 'cycle', libelle: 'Cycle de vie' }] : []), ...r.crees.map((e) => ({ valeur: e.forme as string, libelle: NOMS[e.forme] }))];
  const vu = r.apercu?.ecrans?.[0];
  const deja = r.ecrans.filter((e) => e.dejaLa);
  return (
    <div className="creation generer">
      <section className="creation-choix" aria-labelledby="titre-generer">
        <div><p className="aide">Objet · {nomDuModule(module)}</p><h1 id="titre-generer" tabIndex={-1}>Générer pour « {nom} »</h1><p className="aide">Tout est facultatif : décochez ce que vous ne voulez pas.</p></div>
        {fermee && <p className="fiche-lecture">En lecture : {fermee}</p>}

        <h2>Cycle de vie</h2>
        {r.cycleExistant ? <p>Déjà là, et gardé tel quel : <a href={adresseDe({ sorte: 'cycle', module, fonctionnalite: r.cycleExistant.fonctionnalite, nom: 'workflow' })!}>{r.cycleExistant.label}</a>.</p>
          : r.sansCycle ? <p className="aide">{r.sansCycle}</p>
            : <ChoixDuModele modeles={r.modeles} lecture={ferme} valeur={d.modele === undefined ? r.modele : d.modele} changer={(nomDuModele) => p.changer({ modele: nomDuModele, acteurs: undefined, montre: 'cycle' })} />}
        {refusDe('modele') && <p className="champ-erreur" role="alert">{refusDe('modele')}</p>}
        {r.cycle && <>
          <h3>Qui tient chaque rôle du modèle</h3>
          <div className="creation-paire">{r.places.map(attribuer)}</div>
          {r.ajoutes.length > 0 && <p className="aide">Ajoute à l'objet : {r.ajoutes.map((x) => `« ${x} »`).join(', ')}.</p>}
          <Case label="Prévenir la personne de la demande à chaque décision" lecture={ferme} valeur={r.prevenir} changer={(prevenir) => p.changer({ prevenir })} />
          {r.prevenir && r.messages && <p className="aide">{r.messages.length ? `Messages créés : ${r.messages.map((x) => `« ${x} »`).join(', ')}.` : 'Ce modèle n\'a pas de décision prise par quelqu\'un d\'autre : aucun message.'}</p>}
        </>}

        <h2>Écrans</h2>
        <ul className="generer-ecrans">
          {r.ecrans.map((e) => {
            const oui = !e.impossible && coches.includes(e.forme);
            return (
              <li key={e.forme} data-forme={e.forme}>
                <Case label={NOMS[e.forme]} lecture={ferme || Boolean(e.impossible)} valeur={oui} changer={(v) => cocher(e.forme, v)} />
                {oui ? <ChampTexte label={`Titre de l'écran « ${NOMS[e.forme]} »`} labelCache lecture={ferme} valeur={d.titres?.[e.forme] ?? e.titre} invite={e.titrePropose} erreur={refusDe(`titre:${e.forme}`)} changer={(t) => p.changer({ titres: { ...d.titres, [e.forme]: t } }, { frappe: true })} />
                  : <span className="aide">{e.impossible ?? (e.dejaLa ? `« ${e.dejaLa} » existe déjà, et reste tel quel.` : AIDES[e.forme])}</span>}
              </li>
            );
          })}
        </ul>
        {deja.length > 0 && <p className="aide">Un écran coché s'ajoute à ceux qui existent ; aucun n'est remplacé.</p>}
        {(refusDe('ecrans') ?? refusDe('forme')) && <p className="champ-erreur" role="alert">{refusDe('ecrans') ?? refusDe('forme')}</p>}

        <h2>Menu</h2>
        <Case label="Au menu de l'application" lecture={ferme || !coches.length} valeur={Boolean(menu) && coches.length > 0} changer={(v) => poserMenu(v ? {} : null)} />
        {menu && coches.length > 0 && <>
          <div className="creation-paire">
            <ChampTexte label="Libellé" lecture={ferme} valeur={d.menu?.libelle ?? menu.libelle} invite={r.label.pluriel} changer={(libelle) => poserMenu({ libelle }, { frappe: true })} />
            {r.menus.repris ? <p className="aide">Dans « {r.menus.repris} », qui reprend toutes les entrées de ce module.</p>
              : <ChampChoix label="Groupe" lecture={ferme} valeur={menu.groupe} options={[...new Set([...r.menus.groupes, r.menus.nouveau])].map((g) => ({ valeur: g, libelle: r.menus.groupes.includes(g) ? g : `${g} (nouveau groupe)` }))} changer={(groupe) => poserMenu({ groupe })} />}
            <ChoixIcone label="Icône" sujet={d.menu?.libelle ?? menu.libelle} lecture={ferme} valeur={menu.icone} changer={(icone) => poserMenu({ icone })} />
          </div>
          {r.entrees.length > 1 && <p className="aide">Entrées créées : {r.entrees.map((x) => `« ${x} »`).join(', ')}.</p>}
        </>}

        <h2>Droits</h2>
        <Case label="Donner les droits qui vont avec" lecture={ferme} valeur={r.droits} changer={(droits) => p.changer({ droits })} />
        {r.droits ? <>
          {!r.cycle && r.places.map((x) => attribuer({ ...x, label: 'Qui s\'en sert' }))}
          <dl className="generer-droits">{r.phrases.map((x) => <div key={x.role}><dt>{x.role}{x.nouveau && <small> nouveau</small>}</dt><dd>{x.texte}</dd></div>)}</dl>
          <p className="aide">Ils se règlent ensuite sur la page Droits.</p>
        </> : <p className="aide">Personne ne verra ces écrans tant que les droits ne sont pas donnés.</p>}
        {refusDe('acteurs') && <p className="champ-erreur" role="alert">{refusDe('acteurs')}</p>}

        <Replie titre="Autres réglages" ouvert={Boolean(refusDe('fonctionnalite')) || undefined}>
          <ChampChoix label="Fonctionnalité" lecture={ferme} valeur={r.fonctionnalite ?? NOUVELLE} erreur={refusDe('fonctionnalite')} aide="Elle réunit les écrans et les droits d'un même travail." options={[{ valeur: NOUVELLE, libelle: `Nouvelle : ${r.label.pluriel}` }, ...r.fonctionnalites.map((f) => ({ valeur: f.nom, libelle: f.label, ...(f.cycle ? { detail: 'Porte déjà un cycle de vie' } : {}) }))]} changer={(v) => p.changer({ fonctionnalite: v === NOUVELLE ? null : v })} />
          <Case label="Ajouter au jeu d'essai une personne par nouveau rôle" lecture={ferme || !r.droits} valeur={r.personnes} changer={(personnes) => p.changer({ personnes })} />
          {(r.nouvellesPersonnes?.length ?? 0) > 0 && <p className="aide">{r.nouvellesPersonnes!.join(' ; ')}</p>}
        </Replie>

        <div className="creation-pied">
          <p className="formulaire-refus" role="status">{refus ?? (p.erreur ? phrase(p.erreur) : manque) ?? ''}</p>
          {!manque && <p className="aide">{compte.length ? `Sera créé : ${compte.join(', ')}.` : 'Rien n\'est coché.'}</p>}
          <div className="gestes"><Bouton variante="principal" empeche={fermee ?? manque} isPending={occupe} onPress={() => void ecrire()}>Générer</Bouton><Bouton variante="nu" onPress={() => { p.oublier(); noterEnCours(cle, null); aller(adresseDe(element)!); }}>Annuler</Bouton></div>
        </div>
      </section>

      <section className="creation-rendu" aria-label="Aperçu, rien n'est encore écrit" aria-busy={p.enCours || undefined}>
        {onglets.length ? <Segmente label="Aperçu" valeur={r.montre ?? onglets[0]!.valeur} options={onglets} changer={(montre) => p.changer({ montre })} /> : <Vide titre="L'aperçu s'affichera ici"><p>{manque ?? 'Cochez un cycle de vie ou un écran.'}</p></Vide>}
        {r.cycle && r.montre === 'cycle' ? <Cycle modele={r.modele!} d={r.cycle} nomDe={nomDe} />
          : r.montre && !r.refus && <>
            {r.apercu?.personas?.length > 0 && <ChoixPersonne personnes={r.apercu.personas} valeur={r.apercu.persona} changer={(persona) => p.changer({ persona })} />}
            <Rendu html={vu?.rendu ?? r.statique?.rendu ?? ''} titre={r.crees.find((e) => e.forme === r.montre)?.titre ?? nom} />
            <Conditions conditions={vu?.conditions ?? r.statique?.conditions} />
            <p className="aide">{!vu ? `Montré sans données : ${r.statique?.raison ?? 'le jeu d\'essai n\'a rien à montrer ici'}.` : r.inventees ? 'Fiches inventées pour l\'aperçu : elles ne seront pas créées.' : 'Rempli avec le jeu d\'essai.'}</p>
          </>}
        {r.remarques.length > 0 && <Alerte ton="attention" titre="À savoir avant de générer"><ul>{r.remarques.map((x) => <li key={x}>{phrase(x)}</li>)}</ul></Alerte>}
      </section>
    </div>
  );
}

function Cycle({ modele, d, nomDe }: { modele: string; d: DefinitionModele; nomDe: (place: string) => string }) {
  const { noeuds, liens } = dessinDuModele(d);
  return (
    <>
      <Schema nom={d.label} cle={`modele:${modele}`} noeuds={noeuds} liens={liens} hauteur={360} legende={<span>Double trait : état final</span>} />
      <table className="tableau"><caption className="sr">Boutons du cycle</caption><thead><tr><th scope="col">Bouton</th><th scope="col">Qui</th></tr></thead>
        <tbody>{d.transitions.map((t) => <tr key={t.id}><td>{t.label}</td><td>{quiTient(d, t, nomDe)}</td></tr>)}</tbody></table>
      <p className="aide">Ce cycle sera une copie : il se modifie librement, et changer le modèle plus tard n'y touche pas.</p>
    </>
  );
}

/** Ce qui vient d'être écrit, chaque élément avec le lien qui l'ouvre. */
function Fait({ nom, module, element, fait, annuler }: { nom: string; module: string; element: Element; fait: Resultat; annuler: () => void }) {
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titre.current?.focus(); }, []);
  const lignes: [NomIcone, string, string, string][] = [
    ...(fait.cycle ? [['cycles', 'Son cycle de vie', `${adresseDe(fait.cycle)}?vue=schema`, 'Ouvrir le schéma'] as [NomIcone, string, string, string]] : []),
    ...fait.ecrans.map((e): [NomIcone, string, string, string] => ['ecrans', `${MODELES[e.forme] ?? NOMS[e.forme]} « ${e.titre} »`, adresseDe(e.element)!, 'Ouvrir l\'écran']),
    ...(fait.entrees.length ? [['menu', `${pluriel(fait.entrees.length, 'entrée', 'entrées')} de menu : ${fait.entrees.map((x) => `« ${x} »`).join(', ')}`, '#/modele/application', 'Voir le menu'] as [NomIcone, string, string, string]] : []),
    ...(fait.droits ? [['droits', fait.roles.length ? `Droits donnés, avec ${pluriel(fait.roles.length, 'nouveau rôle', 'nouveaux rôles')} : ${fait.roles.join(', ')}` : 'Droits donnés', `#/modele/droits/${module}`, 'Voir les droits'] as [NomIcone, string, string, string]] : []),
    ...(fait.messages.length ? [['automatismes', `${pluriel(fait.messages.length, 'message', 'messages')} à la personne de la demande : ${fait.messages.map((x) => `« ${x} »`).join(', ')}`, `${adresseDe(fait.cycle!)}?vue=schema`, 'Voir le cycle'] as [NomIcone, string, string, string]] : []),
    ...(fait.personnes.length ? [['personne', `Au jeu d'essai : ${fait.personnes.join(' ; ')}`, '#/modele/essai', 'Voir le jeu d\'essai'] as [NomIcone, string, string, string]] : []),
  ];
  return (
    <div className="page generer-fait">
      <h1 ref={titre} tabIndex={-1}>« {nom} » {fait.ecrans.length ? 'est prêt à essayer' : 'a son cycle de vie'}</h1>
      <p>Tout a été écrit en une seule fois dans le brouillon.</p>
      <ul>{lignes.map(([icone, texte, href, lien]) => <li key={texte}><Icone nom={icone} taille={16} /><span>{texte}</span><a href={href}>{lien}</a></li>)}</ul>
      <div className="gestes"><Bouton variante="principal" icone="jouer" onPress={() => void essayer()}>Essayer</Bouton><LienBouton href={adresseDe(element)!}>Revenir à l'objet</LienBouton><Bouton variante="nu" onPress={annuler}>Tout annuler</Bouton></div>
    </div>
  );
}
