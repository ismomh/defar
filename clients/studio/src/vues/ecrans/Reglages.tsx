// Réglages du composant choisi, sous le plan : son texte, sa place, ce qu'il montre, qui le voit et quand.
import { adresseDe } from '../../../../../src/studio/adresses.js';
import type { Fiche } from '../../api/types';
import { Bouton, BoutonIcone, Ligne, Replie } from '../../atelier/base';
import { Case, ChampChoix, ChampTexte, type Option } from '../../atelier/champs';
import { confirmer, Formulaire, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { Fragment, useState } from 'react';
import {
  blocDe, deplacerDUnCran, composantsDe, elementEcran, libelleDe, natureDe, NOM_DU_LIBELLE, optionsAffichage, OUVERTURES, peutOuvrir, planDeLEcran, proprietes, NOMS_DES_LARGEURS, raisonAbsent, rangements, sujetDe, surComposant, surLargeur, surVues, trouver, typeDe, VUES_MAX,
  type AvecChoix, type Composant, type Geste, type GesteVue, type Largeur, type VueDeListe,
} from '../../metier/ecrans';
import { largeurDe } from '../../../../../src/studio/agencement-ecran.js';
import { ProprieteIcone } from '../../metier/ChoixIcone';
import { LienCondition } from '../../metier/condition/LienCondition';
import { LienElement } from '../../metier/Liens';
import { avecActuel } from '../../metier/cycles';
import { colonnageDe, copierBloc, peutSeCopier, peutToutRanger, reglagesDe, surColonnage, type Reglage } from '../../metier/reglages-ecran';
import { choisir, useReglagesEcran, useSchemaEcrans } from './commun';
import { useGeste } from './Plan';

const liste = <T,>(x: T | T[] | undefined | null): T[] => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const objetDe = (f: Fiche) => { const [module, nom] = String(f.entite ?? '').includes(':') ? f.entite.split(':') : [f.module, f.entite]; return f.entite ? { module, nom } : null; };

/** Colonnes d'un tableau : leur ordre, celles qui servent de filtre ; leur titre vient de l'objet. */
function Colonnes({ f, c }: { f: Fiche; c: Composant }) {
  const fermee = useLecture();
  const { occupe, envoyer } = useGeste(f);
  const p = proprietes(c);
  const chemins = liste<string>(p.bind);
  const local = !p.relation && (!p.entity || p.entity === f.entite || p.entity === f.entiteLocale) && p.measure === undefined;
  const filtres = liste<string>(p.filters);
  const filtrables = new Set<string>(local ? f.ajouts?.filtrables ?? [] : []);
  const objet = objetDe(f);
  const restants = local ? (f.chemins ?? []).filter((x: any) => !chemins.includes(x.chemin)) : [];
  return (
    <section className="reglage-liste" aria-labelledby="titre-colonnes">
      <h5 id="titre-colonnes">{typeDe(c) === 'list' ? 'Ce que montre chaque ligne' : 'Colonnes'}</h5>
      <ul className="lignes">{chemins.map((x, i) => {
        const nom = c.colonnes?.[i] ?? x;
        return (
          <li key={x} className="ligne-regle">
            <div>{local && objet ? <LienElement element={{ sorte: 'membre', module: objet.module, entite: objet.nom, nom: x.split('.')[0]! }}>{nom}</LienElement> : nom}
              {(filtrables.has(x) || filtres.includes(x)) && <Case label={<>Filtre<span className="sr"> sur {nom}</span></>} lecture={Boolean(fermee) || occupe} valeur={filtres.includes(x)} changer={(valeur) => void envoyer(c, { geste: 'filtre', chemin: x, valeur })} />}</div>
            {!fermee && <div className="gestes">
              {i > 0 && <BoutonIcone petit nom={`Monter la colonne ${nom}`} icone="haut" isDisabled={occupe} onPress={() => void envoyer(c, { geste: 'colonne', chemin: x, sens: 'monter' })} />}
              {i < chemins.length - 1 && <BoutonIcone petit nom={`Descendre la colonne ${nom}`} icone="bas" isDisabled={occupe} onPress={() => void envoyer(c, { geste: 'colonne', chemin: x, sens: 'descendre' })} />}
              {chemins.length > 1 && <BoutonIcone petit nom={`Retirer la colonne ${nom}`} icone="fermer" isDisabled={occupe} onPress={() => void envoyer(c, { geste: 'colonneRetirer', chemin: x })} />}
            </div>}
          </li>
        );
      })}</ul>
      {!fermee && restants.length > 0 && <ChampChoix label="Ajouter une colonne" valeur={null} options={restants.map((x: any) => ({ valeur: x.chemin, libelle: x.label }))} changer={(chemin) => void envoyer(c, { geste: 'colonneAjouter', chemin })} />}
      <p className="aide">Le titre d'une colonne se change dans l'objet{objet && <>, et qui la voit dans <a href={adresseDe({ sorte: 'droits', module: objet.module } as any)!}>les droits</a></>}.</p>
    </section>
  );
}

/** Vues d'une liste : des onglets au-dessus d'elle ; elles ne donnent aucun droit. */
function Vues({ f, c }: { f: Fiche; c: Composant }) {
  const fermee = useLecture();
  const element = elementEcran(f);
  const { occupe, saisir } = useSaisie(element);
  const [ajoute, setAjoute] = useState(false);
  const type = typeDe(c)!;
  const p = proprietes(c);
  const vues: VueDeListe[] = p.views ?? [];
  const geste = (g: GesteVue) => (x: Fiche | undefined) => surVues(x ?? f, c.pointeur, type, g);
  const regles = (f.reglesFiltre ?? []).filter((r: any) => !r.entite || r.entite === c.liste!.entite);
  const filtres: Option[] = regles.map((r: any) => ({ valeur: r.nom, libelle: r.label }));
  const colonnes = new Set([...liste<string>(p.bind), ...vues.flatMap((v) => v.sort ?? []).map((x) => x.replace(/^-/, ''))]);
  const chemins = [f.entite, f.entiteLocale].includes(c.liste!.entite) ? (f.chemins ?? []).filter((x: any) => !x.chemin.includes('.') || colonnes.has(x.chemin)) : [];
  const tris: Option[] = chemins.flatMap((x: any) => [{ valeur: x.chemin, libelle: `${x.label}, croissant` }, { valeur: `-${x.chemin}`, libelle: `${x.label}, décroissant` }]);
  const plein = vues.length >= VUES_MAX;
  const ouvrirAjout = () => setAjoute(true);
  return (
    <section className="reglage-liste" aria-labelledby="titre-vues">
      <h5 id="titre-vues">Vues</h5>
      <p className="aide">{vues.length ? 'Des onglets au-dessus de la liste ; le premier est ouvert d\'office.' : 'Des onglets au-dessus de la liste, par exemple « À traiter » ou « En retard ».'} Une vue ne donne aucun droit.</p>
      {vues.map((v, i) => {
        const ecrite = v.filter !== undefined && typeof v.filter !== 'string';
        const montre = ecrite ? 'une règle avec ses paramètres' : v.filter === undefined ? 'toute la liste' : regles.find((r: any) => r.nom === v.filter)?.label ?? String(v.filter);
        const retirer = () => void confirmer({ titre: vues.length > 2 ? `Retirer la vue « ${v.label} » ?` : `Retirer la vue « ${v.label} » ? Il n'en resterait qu'une : les onglets disparaissent.`, verbe: 'Retirer', sansUtilise: true, element, op: geste({ geste: 'retirer', nom: v.name }) });
        return (
          <Replie key={v.name} titre={v.label} niveau={4} resume={montre === v.label ? undefined : montre}>
            <Propriete label="Nom de l'onglet" requis valeur={v.label} op={(valeur) => geste({ geste: 'label', nom: v.name, valeur })} />
            <Propriete label="Elle montre" type="choix" vide="Toute la liste" valeur={v.filter ?? null} options={avecActuel(filtres, v.filter, ecrite ? 'Une règle avec ses paramètres' : `Règle : ${String(v.filter)}`)} op={(valeur) => geste({ geste: 'filter', nom: v.name, valeur })} />
            {f.entiteLocale && c.liste!.entite === f.entiteLocale && <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="filter" entite={f.entiteLocale} element={element} actuelle={v.filter} si={`Garder dans « ${v.label} » les fiches dont`} oui="La fiche est dans la vue" suite={(r, x) => geste({ geste: 'filter', nom: v.name, valeur: r.nom })(x) as any} />}
            {tris.length > 0 && <Propriete label="Triée par" type="choix" vide="Le tri de la liste" valeur={v.sort?.length === 1 ? v.sort[0] : null} options={tris} aide={(v.sort?.length ?? 0) > 1 ? 'Triée sur plusieurs champs : choisir un tri les remplace.' : undefined} op={(valeur) => geste({ geste: 'sort', nom: v.name, valeur })} />}
            {!fermee && <div className="gestes">
              {i > 0 && <Bouton petit isDisabled={occupe} onPress={() => void saisir(geste({ geste: 'monter', nom: v.name }))}>Avancer</Bouton>}
              {i < vues.length - 1 && <Bouton petit isDisabled={occupe} onPress={() => void saisir(geste({ geste: 'descendre', nom: v.name }))}>Reculer</Bouton>}
              <Bouton petit variante="danger" onPress={retirer}>Retirer…</Bouton>
            </div>}
          </Replie>
        );
      })}
      {ajoute ? (
        <Formulaire sujet="Nouvelle vue" element={element} depart={{ label: '', filtre: null as string | null }} controler={(v) => ({ label: v.label.trim() ? null : 'Donnez un nom à l\'onglet.', filtre: v.filtre ? null : 'Choisissez ce qu\'elle montre.' })} op={(v) => geste({ geste: 'ajouter', label: v.label, filtre: v.filtre })} fermer={() => setAjoute(false)}>
          {({ v, poser, erreurs }) => <>
            <ChampTexte label="Nom de l'onglet" requis valeur={v.label} erreur={erreurs.label} changer={(label) => poser({ label })} aide={vues.length ? undefined : 'Un premier onglet, « Toutes », vient avec elle.'} />
            <ChampChoix label="Elle montre" requis valeur={v.filtre} erreur={erreurs.filtre} options={filtres} changer={(filtre) => poser({ filtre })} />
          </>}
        </Formulaire>
      ) : !fermee && !plein && (
        <div className="gestes">{filtres.length > 0 && <Bouton petit icone="plus" onPress={ouvrirAjout}>Ajouter une vue</Bouton>}
          {f.entiteLocale && c.liste!.entite === f.entiteLocale && <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="filter" entite={f.entiteLocale} element={element} si="Une nouvelle vue garde les fiches dont" oui="La fiche est dans la vue" sujet="une nouvelle vue, à son nom" suite={(r, x) => surVues(x ?? f, c.pointeur, type, { geste: 'ajouter', label: r.label, filtre: r.nom }) as any} />}
        </div>
      )}
      {c.liste!.ouvre && <Propriete label="Une ligne s'ouvre" type="choix" vide="Comme d'habitude : à côté" valeur={p.open ?? null} options={OUVERTURES} aide="Une proposition : chacun peut choisir autrement." op={(valeur) => (x) => surComposant(x ?? f, c.pointeur, type, { geste: 'ouverture', valeur })} />}
    </section>
  );
}

/** Écrans du module qu'un bouton peut ouvrir : ceux du même objet d'abord. */
export function useEcransAOuvrir(f: Fiche, garder?: unknown): Option[] {
  const { data } = useSchemaEcrans(f.module ?? null);
  const autres = (data?.noeuds ?? []).filter((n) => n.module === f.module && n.nom !== f.nom);
  return avecActuel([...autres.filter((n) => n.entite === f.entite), ...autres.filter((n) => n.entite !== f.entite)].map((n) => ({ valeur: n.nom, libelle: n.label, detail: n.fonctionnaliteLabel })), garder, String(garder ?? ''));
}

/** Réglages propres au composant : ce que montre un tableau, ce que compte un graphique, comment se présente un champ. */
function Propres({ f, c, reglages }: { f: Fiche; c: Composant; reglages: Reglage[] }) {
  const type = typeDe(c)!;
  const op = (r: Reglage) => (v: any) => (x: Fiche | undefined) => { const e = r.ecrire(v); return 'erreur' in e ? e : surComposant(x ?? f, c.pointeur, type, { geste: 'reglage', ...e }); };
  return <>{reglages.map((r) => (r.type === 'icone'
    ? <Ligne key={r.cle} label={r.label}><ProprieteIcone labelCache label={r.label} sujet={libelleDe(c).texte ?? libelleDe(c).type} usage={type === 'button' || type === 'dropdown' ? 'bouton' : 'menu'} valeur={r.valeur} element={elementEcran(f)} op={op(r)} /></Ligne>
    : <Fragment key={r.cle}>
      <Propriete label={r.label} type={r.type} valeur={r.valeur} options={r.options} vide={r.vide} ajouter={r.ajouter} aide={r.aide} requis={r.requis} op={op(r)} />
      {r.cle === 'filter' && r.objet && <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="filter" entite={r.objet} element={elementEcran(f)} actuelle={r.valeur} si="Garder les fiches dont" oui="La fiche est montrée" suite={(x, g) => op(r)(x.nom)(g) as any} />}
    </Fragment>
  ))}</>;
}

export function Reglages({ f, c, vus }: { f: Fiche; c: Composant; vus: Set<string> | null }) {
  const fermee = useLecture();
  const { occupe, envoyer } = useGeste(f);
  const element = elementEcran(f);
  const type = typeDe(c)!;
  const nature = natureDe(c);
  const p = proprietes(c);
  const l = libelleDe(c);
  const sujet = sujetDe(c);
  const tous = composantsDe(f);
  const ecrans = useEcransAOuvrir(f, p.screen);
  const op = (g: (v: any) => Geste, suivre = false) => (v: any) => (x: Fiche | undefined): AvecChoix => {
    const r = surComposant(x ?? f, c.pointeur, type, g(v));
    if (suivre && r.choisir !== undefined) suivi = r.choisir;
    return r;
  };
  let suivi: string | null | undefined;
  const places = rangements(f, c);
  const { data: donnees } = useReglagesEcran(element);
  const propres = reglagesDe(f, c, donnees);
  const colonnage = ['section', 'onglet', 'etape'].includes(nature) ? colonnageDe(f, c, natureDe) : null;
  const melange = ['section', 'onglet', 'etape'].includes(nature) && !colonnage && peutToutRanger(f, c);
  const largeur = largeurDe(tous, c.pointeur) as Largeur | null;
  const { saisir } = useSaisie(element);
  const copier = async () => {
    let vers: AvecChoix['choisir'];
    const r = await saisir((x) => { const a = trouver(x ?? f, c.pointeur); const g = a ? copierBloc(x ?? f, a) : { erreur: 'ce bloc a changé de place' }; vers = (g as AvecChoix).choisir; return g; });
    if (r && vers) choisir(f, vers);
  };
  const requis = c.cleLibelle === 'content' || ['onglet', 'etape'].includes(nature);
  const enfants = (planDeLEcran(tous) as any[]).filter((x) => x.c && x.pointeur.startsWith(`${c.pointeur}/`)).length;
  const objet = objetDe(f);
  const membre = nature === 'champ' ? liste<string>(p.bind)[0] : undefined;
  const retirer = () => void confirmer({
    titre: `Retirer ${sujet}${enfants ? ` et ce qu'il contient (${enfants})` : ''} de l'écran ?`, verbe: 'Retirer', sansUtilise: true, element,
    op: (x) => surComposant(x ?? f, c.pointeur, type, { geste: 'retirer' }),
    apres: () => choisir(f, null),
  });
  return (
    <section className="reglages" aria-labelledby="titre-reglages" key={c.pointeur}>
      <div className="partie-tete"><h4 id="titre-reglages" tabIndex={-1}>{l.texte ? `« ${l.texte} »` : l.type}</h4><div className="gestes"><BoutonIcone petit nom="Fermer ces réglages" icone="fermer" onPress={() => choisir(f, null)} /></div></div>
      <p className="aide">{[l.type, c.libelleDomaine && c.libelleDomaine !== l.texte ? `dans l'objet : ${c.libelleDomaine}` : ''].filter(Boolean).join(' · ')}</p>
      {vus && !vus.has(c.pointeur) && <p className="aide">{raisonAbsent(f, c)}</p>}
      {c.cleLibelle && <Propriete label={NOM_DU_LIBELLE[c.cleLibelle] ?? 'Libellé'} valeur={p[c.cleLibelle]} requis={requis} invite={c.libelleDomaine} aide={c.libelleDomaine ? 'Vide : le libellé de l\'objet.' : undefined} op={op((valeur) => ({ geste: 'libelle', valeur }))} />}
      {places.length > 1 && <Propriete label="Rangé dans" type="choix" valeur={blocDe(tous, c.pointeur)} options={places} op={op((valeur) => ({ geste: 'ranger', valeur }), true)} apres={() => { if (suivi !== undefined) choisir(f, suivi); }} />}
      {peutOuvrir(c) && (ecrans.length > 0 || p.screen) && <Propriete label="Ouvre l'écran" type="choix" valeur={p.screen ?? null} vide="Aucun" options={ecrans} op={op((valeur) => ({ geste: 'ecran', valeur }))} />}
      <Propres f={f} c={c} reglages={propres} />
      {(colonnage || melange) && <Propriete label="Champs rangés sur" type="choix" valeur={colonnage ? Math.min(3, colonnage.valeur) : null} vide={colonnage ? undefined : 'Des largeurs différentes'} options={[1, 2, 3].map((n) => ({ valeur: n, libelle: n > 1 ? `${n} colonnes` : 'Une colonne' }))} aide={colonnage ? 'Toujours une seule sur un téléphone.' : 'En choisir un nombre leur donne à tous la même largeur.'} op={(n) => (x) => { const a = trouver(x ?? f, c.pointeur); return n === null ? { erreur: 'choisissez un nombre de colonnes' } : a ? surColonnage(x ?? f, a, n, natureDe) : { erreur: 'ce bloc a changé de place' }; }} />}
      {largeur && <Propriete label="Largeur" type="choix" valeur={largeur} options={(['toute', 'moitie', 'tiers', ...(largeur === 'quart' ? ['quart'] : [])] as Largeur[]).map((l) => ({ valeur: l, libelle: NOMS_DES_LARGEURS[l] }))} aide="Toute la largeur sur un téléphone."
        op={(l) => (x) => { const r = surLargeur(x ?? f, c.pointeur, type, l); suivi = r.choisir; return r; }} apres={() => { if (suivi !== undefined) choisir(f, suivi); }} />}
      {['table', 'list'].includes(type) && c.colonnes && <Colonnes f={f} c={c} />}
      {c.liste && <Vues f={f} c={c} />}
      {(f.rolesModule ?? []).length > 0 && nature !== 'etape' && <Propriete label="Visible pour" type="etiquettes" valeur={liste(p.roles)} vide="Tous ceux qui ouvrent l'écran" ajouter="Réserver à un rôle…" options={f.rolesModule.map((r: any) => ({ valeur: r.nom, libelle: r.label }))} op={op((valeur) => ({ geste: 'roles', valeur }))} />}
      {p.transition && p.when === undefined
        ? <Ligne label="Affiché"><p>À qui peut agir, dans l'état voulu : c'est un bouton du cycle de vie.</p></Ligne>
        : <><Propriete label="Affiché" type="choix" vide="Toujours" valeur={p.when ?? null} options={avecActuel(optionsAffichage(f), p.when, typeof p.when === 'string' ? `Règle : ${p.when}` : 'Condition écrite par l\'assistant')} op={op((valeur) => ({ geste: 'when', valeur }))} />
          <LienCondition module={f.module!} fonctionnalite={f.fonctionnalite} usage="condition" entite={f.entiteLocale} element={element} actuelle={p.when} si={`Montrer ${sujet} si`} oui="Ce bloc est montré" sujet={`la condition de ${sujet}`} suite={(r, x) => surComposant(x ?? f, c.pointeur, type, { geste: 'when', valeur: r.nom }) as any} /></>}
      {nature === 'autre' && !propres.length && <p className="aide">Son contenu ne se modifie pas ici : il est gardé tel quel quand ce bloc se déplace.</p>}
      {membre && objet && <p className="aide"><LienElement element={{ sorte: 'membre', module: objet.module, entite: objet.nom, nom: membre.split('.')[0]! }}>Changer ce champ dans l'objet</LienElement> · <a href={adresseDe({ sorte: 'droits', module: objet.module } as any)!}>Qui voit ce champ</a></p>}
      {!fermee && <div className="gestes">
        {deplacerDUnCran(tous, c.pointeur, 'monter') && <Bouton petit icone="haut" isDisabled={occupe} onPress={() => void envoyer(c, { geste: 'monter' })}>Monter</Bouton>}
        {deplacerDUnCran(tous, c.pointeur, 'descendre') && <Bouton petit icone="bas" isDisabled={occupe} onPress={() => void envoyer(c, { geste: 'descendre' })}>Descendre</Bouton>}
        {peutSeCopier(f, c, natureDe) && <Bouton petit icone="copier" isDisabled={occupe} onPress={() => void copier()}>Dupliquer</Bouton>}
        <Bouton petit variante="danger" icone="corbeille" onPress={retirer}>Retirer…</Bouton>
      </div>}
    </section>
  );
}
