// Onglet « Apparence » : logo, couleur, police et thème de l'organisation, avec ce que l'application montrera
// (maquette UX-AP). Les couleurs de l'aperçu suivent le calcul des applications (src/studio/apercu-apparence.js).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Dialog, FileTrigger, Modal, ModalOverlay } from 'react-aria-components';
import { COULEUR_PAR_DEFAUT, couleursDeLApercu, lisibleTelleQuelle } from '../../../../../src/studio/apercu-apparence.js';
import { adresseApi, demander } from '../../api/client';
import { useProjet } from '../../api/requetes';
import type { Fiche as TypeFiche } from '../../api/types';
import { saisir } from '../../api/saisies';
import { Alerte, Bouton, MenuActions, Segmente } from '../../atelier/base';
import { Icone } from '../../atelier/Icone';
import { confirmer, Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { themeApplique } from '../../metier/apparence';
import { controler } from '../../metier/Depot';
import { DessinDIcone, useIcones, type IconeDuProjet } from '../../metier/icones';
import { ImportIcone } from '../../metier/ImportIcone';
import { APPLICATION, deposerRessource, fenetre, retirerRessource, tailleLue } from './commun';

const PALETTE = [[COULEUR_PAR_DEFAUT, 'Bleu nuit, par défaut'], ['#1D4ED8', 'Bleu'], ['#0F766E', 'Bleu canard'], ['#14532D', 'Vert'], ['#7A3E12', 'Brun'], ['#9A3412', 'Terre cuite'], ['#9F1239', 'Bordeaux'], ['#6B21A8', 'Violet'], ['#374151', 'Ardoise']] as const;

/** Octets du logo ou de la police du projet ; relus quand leur empreinte change. */
function useOctets(quoi: 'logo' | 'police', empreinte: string | undefined): ArrayBuffer | null {
  const [lu, setLu] = useState<{ empreinte: string; octets: ArrayBuffer } | null>(null);
  useEffect(() => {
    if (!empreinte) return;
    let garde = true;
    demander(adresseApi(`/api/apparence/${quoi}`)).then(async (r) => { if (r.ok) { const octets = await r.arrayBuffer(); if (garde) setLu({ empreinte, octets }); } }).catch(() => {});
    return () => { garde = false; };
  }, [quoi, empreinte]);
  return lu && lu.empreinte === empreinte ? lu.octets : null;
}

function useLogo(empreinte: string | undefined): string | null {
  const octets = useOctets('logo', empreinte);
  const [adresse, setAdresse] = useState<string | null>(null);
  useEffect(() => {
    if (!octets) { setAdresse(null); return; }
    const a = URL.createObjectURL(new Blob([octets]));
    setAdresse(a);
    return () => URL.revokeObjectURL(a);
  }, [octets]);
  return adresse;
}

/** Nom de famille de la police du projet, une fois chargée dans la page ; jamais appliquée au studio lui-même. */
function usePolice(empreinte: string | undefined): string | null {
  const octets = useOctets('police', empreinte);
  const [famille, setFamille] = useState<string | null>(null);
  useEffect(() => {
    if (!octets) { setFamille(null); return; }
    let police: FontFace | null = null;
    let garde = true;
    const nom = `defar-apercu-${empreinte!.replace(/\W/g, '').slice(0, 16)}`;
    try { police = new FontFace(nom, octets); police.load().then((p) => { if (garde) { document.fonts.add(p); setFamille(nom); } }).catch(() => {}); } catch { /* police illisible par le navigateur : l'aperçu garde la standard */ }
    return () => { garde = false; if (police) document.fonts.delete(police); };
  }, [octets, empreinte]);
  return famille;
}

const Reglage = ({ titre, phrase, children }: { titre: string; phrase: string; children: ReactNode }) => (
  <section className="app-reglage" aria-label={titre}><div><h3>{titre}</h3><p>{phrase}</p></div>{children}</section>
);

function Logo({ f, adresse, couleurs }: { f: TypeFiche; adresse: string | null; couleurs: Couleurs }) {
  const { data: projet } = useProjet();
  const { occupe, saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  const [etat, setEtat] = useState<{ occupe?: boolean; refus?: string } | null>(null);
  const logo = f.apparence.logo;
  const choisir = async (fichiers: FileList | null) => {
    if (!fichiers?.[0]) return;
    setEtat({ occupe: true });
    try { const depot = await controler(fichiers[0], 'logo'); setEtat(null); await saisir((fiche) => deposerRessource('logo', fiche, depot)); } catch (e) { setEtat({ refus: (e as Error).message }); }
  };
  return (
    <Reglage titre="Logo" phrase="En haut du menu de l'application. PNG ou JPEG, 512 Ko au plus.">
      <div className="app-logo">
        <div className={`app-logo-boite${logo ? '' : ' est-vide'}`}>{adresse ? <img src={adresse} alt={`Logo : ${logo?.nom}`} /> : <Lettre nom={projet?.app?.label} couleurs={couleurs} grande />}</div>
        <div>
          {!logo ? <p className="app-sous">Sans logo, l'application montre sa première lettre.</p>
            : logo.absent ? <p>{logo.nom} <small>Ce fichier manque dans le projet.</small></p>
              : <p>{logo.nom} <small>{logo.largeur ? `${logo.largeur} × ${logo.hauteur}, ` : ''}{tailleLue(logo.taille)}</small></p>}
          {!fermee && <div className="gestes">
            <FileTrigger acceptedFileTypes={['image/png', 'image/jpeg']} onSelect={(l) => void choisir(l)}><Bouton petit icone={logo ? undefined : 'image'} isPending={etat?.occupe || occupe}>{logo ? 'Remplacer le logo…' : 'Choisir un logo…'}</Bouton></FileTrigger>
            {logo && <Bouton petit variante="nu" onPress={() => void saisir((fiche) => retirerRessource('logo', fiche))}>Retirer le logo</Bouton>}
          </div>}
          {etat?.refus && <p className="champ-erreur" role="alert">{etat.refus}</p>}
        </div>
      </div>
    </Reglage>
  );
}

function Couleur({ f, essayer }: { f: TypeFiche; essayer: (couleur: string | null) => void }) {
  const { saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  const { couleur } = f.apparence;
  const theme = themeApplique(f);
  const marque = Boolean(theme?.light?.accent);
  const montree = (couleur ?? COULEUR_PAR_DEFAUT).toUpperCase();
  // Le bleu par défaut ne s'écrit pas : l'application le prend d'elle-même.
  const poser = (v: string) => { const vers = v === COULEUR_PAR_DEFAUT ? null : v; return vers === couleur ? undefined : saisir({ op: 'modifierSystemeDeDesign', changements: { primaryColor: vers } }); };
  // Le sélecteur du navigateur montre la couleur pendant qu'on la cherche ; elle s'écrit à sa fermeture.
  const libre = useRef<HTMLInputElement>(null);
  const geste = useRef(poser);
  geste.current = poser;
  useEffect(() => {
    const champ = libre.current;
    if (!champ) return;
    const ecrire = () => void Promise.resolve(geste.current(champ.value.toUpperCase())).finally(() => essayer(null));
    const montrer = () => essayer(champ.value.toUpperCase());
    champ.addEventListener('change', ecrire);
    champ.addEventListener('input', montrer);
    return () => { champ.removeEventListener('change', ecrire); champ.removeEventListener('input', montrer); };
  }, [essayer, montree]);
  const ferme = marque || Boolean(fermee);
  return (
    <Reglage titre="Couleur principale" phrase="Boutons, liens et entrée choisie du menu.">
      {marque && <Alerte titre={`Le thème « ${theme!.label} » fixe déjà la couleur`}><p>{couleur ? 'La vôtre est gardée, et servira si vous changez de thème.' : 'Changez de thème pour en choisir une.'}</p></Alerte>}
      <fieldset className="app-couleurs" disabled={ferme}><legend className="sr">Couleur principale</legend>
        {PALETTE.map(([v, nom]) => <button key={v} type="button" className="app-teinte" style={{ background: v }} aria-label={nom} title={nom} aria-pressed={montree === v} onClick={() => void poser(v)}>{montree === v && <Icone nom="coche" taille={16} />}</button>)}
        <span className="app-teinte est-autre" title="Autre couleur"><input ref={libre} type="color" aria-label="Autre couleur" key={montree} defaultValue={montree.toLowerCase()} /></span>
        <Propriete seul label="Code de la couleur" valeur={couleur} invite={COULEUR_PAR_DEFAUT} motif="^#[0-9A-Fa-f]{6}$" messageMotif="Une couleur s'écrit #RRGGBB (ex. #0B3D6E)." op={ferme ? undefined : (v) => ({ op: 'modifierSystemeDeDesign', changements: { primaryColor: v } })} />
      </fieldset>
      {!marque && <p className="aide">{lisibleTelleQuelle(montree) ? 'Lisible telle quelle en clair. En sombre, l\'application l\'éclaircit d\'elle-même.' : 'Trop claire pour se lire sur fond blanc : l\'application la fonce d\'elle-même. L\'aperçu montre le résultat.'}</p>}
    </Reglage>
  );
}

function Police({ f }: { f: TypeFiche }) {
  const { saisir } = useSaisie(APPLICATION);
  const fermee = useLecture();
  const { police } = f.apparence;
  return (
    <Reglage titre="Police" phrase="À l'écran et dans les documents PDF. Fichier TTF ou OTF, 2 Mo au plus.">
      {!police ? <p className="app-sous">Police standard : Inter à l'écran, DejaVu Sans dans les documents.</p>
        : <p>{police.famille ?? police.nom} <small>{police.absent ? 'Ce fichier manque dans le projet.' : `${police.nom}, ${tailleLue(police.taille)}`}</small></p>}
      {!fermee && <div className="gestes">
        <Bouton petit onPress={() => fenetre.poser({ sorte: 'police' })}>{police ? 'Remplacer la police…' : 'Choisir une police…'}</Bouton>
        {police && <Bouton petit variante="nu" onPress={() => void saisir((fiche) => retirerRessource('police', fiche))}>Revenir à la police standard</Bouton>}
      </div>}
    </Reglage>
  );
}


function Theme({ f }: { f: TypeFiche }) {
  const { theme, themes } = f.apparence;
  if (!themes.liste.length && !theme) return null;
  const defaut = themes.liste.find((t: any) => t.nom === themes.defaut)?.label;
  const options = themes.liste.map((t: any) => ({ valeur: t.nom, libelle: t.label }));
  if (theme && !options.some((o: any) => o.valeur === theme)) options.unshift({ valeur: theme, libelle: `${theme} (absent de cette installation)` });
  return (
    <Reglage titre="Thème de l'organisation" phrase="Des couleurs communes à toutes les applications d'une organisation. Sa couleur l'emporte sur la couleur principale.">
      <div className="app-theme"><Propriete seul label="Thème de l'organisation" type="choix" valeur={theme ?? null} vide={defaut ? `Celui par défaut : ${defaut}` : 'Aucun'} options={options} op={(v) => ({ op: 'modifierSystemeDeDesign', changements: { theme: v } })} /></div>
      <p className="aide">La liste vient de cette installation du studio. Le serveur de l'application doit porter le même thème.</p>
    </Reglage>
  );
}

const USAGES: Record<string, string> = { groupe: 'groupe du menu', entree: 'menu', ecran: 'écran' };
/** Dessins importés dans le projet : où ils servent, les remplacer, les retirer quand plus rien ne les emploie. */
function IconesDuProjet() {
  const icones = useIcones();
  const fermee = useLecture();
  const [importe, setImporte] = useState<{ remplace?: IconeDuProjet } | null>(null);
  const fermer = () => setImporte(null);
  return (
    <section className="app-reglage" aria-label="Icônes du projet">
      <div className="partie-tete"><div><h3>Icônes du projet</h3><p>Vos dessins SVG. Ils se choisissent partout où l'on choisit une icône.</p></div>{!fermee && <div className="gestes"><Bouton petit icone="image" onPress={() => setImporte({})}>Importer un SVG…</Bouton></div>}</div>
      {icones.projet.length > 0 && <ul className="icones-projet">{icones.projet.map((i) => (
        <li key={i.nom}>
          <span className="icones-projet-cadre"><DessinDIcone icones={icones} nom={i.nom} taille={26} /></span>
          <div><Propriete seul type="titre" label="Nom de l'icône" valeur={i.label} requis op={(label) => ({ op: 'modifierIcone', icone: i.nom, changements: { label } })} />
            <p className="aide">{i.usages.length ? `Utilisée par ${i.usages.map((u) => `${USAGES[u.sorte]} « ${u.label} »`).join(', ')}` : 'Pas encore utilisée'}. {i.ownColors ? 'Garde ses couleurs.' : 'Prend la couleur de l\'application.'}</p></div>
          {!fermee && <MenuActions compact sujet={i.label} actions={[
            { libelle: 'Remplacer le dessin…', icone: 'image', faire: () => setImporte({ remplace: i }) },
            { libelle: i.ownColors ? 'Prendre la couleur de l\'application' : 'Garder ses couleurs', faire: () => void saisir(APPLICATION, { op: 'modifierIcone', icone: i.nom, changements: { couleursPropres: !i.ownColors } }).catch(() => {}) },
            { libelle: 'Supprimer…', icone: 'corbeille', danger: true, empeche: i.usages.length ? 'Encore utilisée : changez d\'abord ces icônes' : null, faire: () => void confirmer({ titre: `Supprimer l'icône « ${i.label} » ?`, element: APPLICATION, sansUtilise: true, op: { op: 'supprimerIcone', icone: i.nom } }) },
          ]} />}
        </li>
      ))}</ul>}
      {importe && <ModalOverlay isOpen onOpenChange={(v) => { if (!v) fermer(); }} className="voile est-icone"><Modal className="fenetre fenetre-icone"><Dialog className="fenetre-icone-contenu"><ImportIcone remplace={importe.remplace} fermer={fermer} fini={fermer} /></Dialog></Modal></ModalOverlay>}
    </section>
  );
}

type Couleurs = ReturnType<typeof couleursDeLApercu>;
const Lettre = ({ nom, couleurs, grande }: { nom?: string; couleurs: Couleurs; grande?: boolean }) => <span className={`app-lettre${grande ? ' est-grande' : ''}`} style={{ background: couleurs.accent, color: couleurs.sur }} aria-hidden="true">{(nom ?? 'A').charAt(0).toUpperCase()}</span>;

function Apercu({ f, logo, police, couleur }: { f: TypeFiche; logo: string | null; police: string | null; couleur: string | null }) {
  const { data: projet } = useProjet();
  const [mode, setMode] = useState<'clair' | 'sombre'>('clair');
  const c = couleursDeLApercu(mode, couleur, themeApplique(f));
  const nom = projet?.app?.label ?? '';
  const entrees: string[] = f.entrees.slice(0, 3).map((e: any) => e.label);
  const menu = entrees.length ? entrees : ['Mes demandes', 'À approuver'];
  const style = { '--f': c.fond, '--p': c.panneau, '--t': c.texte, '--d': c.texteDiscret, '--b': c.bordure, '--a': c.accent, '--ad': c.doux, '--s': c.sur, '--fl': c.filet ?? 'transparent', ...(police ? { fontFamily: `'${police}', var(--font-sans)` } : {}) } as CSSProperties;
  return (
    <section className="app-apercu" aria-label="Aperçu">
      <header><h3>Aperçu</h3><Segmente label="Aperçu en clair ou en sombre" valeur={mode} changer={setMode} options={[{ valeur: 'clair', libelle: 'Clair' }, { valeur: 'sombre', libelle: 'Sombre' }]} /></header>
      {/* Un dessin : ce qu'il montre est dit par les réglages. */}
      <div className="app-dessin" style={style} aria-hidden="true">
        <div className="app-dessin-menu"><div className="app-dessin-marque">{logo ? <img src={logo} alt="" /> : <Lettre nom={nom} couleurs={c} />}<span>{nom}</span></div>{menu.map((m, i) => <p key={`${i}${m}`} className={i ? undefined : 'est-choisie'}>{m}</p>)}</div>
        <div><div className="app-dessin-entete" /><div className="app-dessin-corps">
          <div className="app-dessin-tete"><b>{menu[0]}</b><span className="app-dessin-bouton">Créer</span></div>
          <div className="app-dessin-table">{[['Premier exemple', 'En cours'], ['Deuxième exemple', 'Terminé'], ['Troisième exemple', 'En cours']].map(([a, e]) => <div key={a}><u>{a}</u><span>{e}</span></div>)}</div>
        </div></div>
      </div>
      <p className="aide">Chacun choisit clair ou sombre dans l'application.</p>
    </section>
  );
}

export function Apparence({ f }: { f: TypeFiche }) {
  const [essai, setEssai] = useState<string | null>(null);
  const logo = useLogo(f.apparence.logo?.empreinte);
  const police = usePolice(f.apparence.police?.empreinte);
  const couleur = essai ?? f.apparence.couleur;
  return (
    <div className="app-apparence">
      <div><Logo f={f} adresse={logo} couleurs={couleursDeLApercu('clair', couleur, themeApplique(f))} /><Couleur f={f} essayer={setEssai} /><Police f={f} /><Theme f={f} /><IconesDuProjet /></div>
      <Apercu f={f} logo={logo} police={police} couleur={couleur} />
    </div>
  );
}
