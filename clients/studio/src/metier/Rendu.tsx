// Écran rendu tel que le verra une personne (docs/refonte-studio-defar.md, section 6.1) : le HTML statique du serveur,
// dans une fenêtre isolée où aucun script ne tourne. La page écoute les clics à sa place : un onglet s'ouvre, un
// composant se choisit. Au clavier, le plan de l'écran fait la même chose.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CSS_WF_STATIQUE } from '../../../../src/studio/wf-statique-css.js';

/** La feuille du rendu nomme les jetons à sa façon : ils prennent la valeur de ceux de la page, thème compris. */
const TYPO = new Set(['heading', 'body', 'body-strong', 'caption', 'label', 'figure']);
const JETONS = [...new Set([...CSS_WF_STATIQUE.matchAll(/var\(--atelier-([a-z0-9-]+)/g)].map((m) => m[1]))];
const jetonDe = (nom: string) => (nom === 'figure-tracking' ? '--tracking-figure' : TYPO.has(nom) ? `--type-${nom}` : `--${nom}`);
const jetonsDeLaPage = () => { const s = getComputedStyle(document.documentElement); return JETONS.map((n) => `--atelier-${n}:${s.getPropertyValue(jetonDe(n))}`).join(';'); };

const CSS = `${CSS_WF_STATIQUE}
html { background: var(--atelier-bg); color: var(--atelier-ink); }
body { margin: 0; padding: var(--atelier-space-4); font: var(--atelier-body); display: flow-root; }
[data-volet][hidden] { display: none; }
[data-onglet] { cursor: pointer; }
.est-choisissable [data-noeud] { cursor: pointer; }
.est-choisissable [data-noeud]:hover:not(:has([data-noeud]:hover)) { outline: 1px dashed var(--atelier-accent); outline-offset: 2px; }
.est-noeud-choisi { outline: 2px solid var(--atelier-accent) !important; outline-offset: 2px; border-radius: var(--atelier-radius-sm); }
.est-marque { outline: 2px solid var(--atelier-changed-ink) !important; outline-offset: 3px; border-radius: var(--atelier-radius-sm); }
`;

/** Jetons suivis quand le thème change, celui du système ou celui que la personne choisit. */
export function useJetons(): string {
  const [v, setV] = useState(jetonsDeLaPage);
  useEffect(() => {
    const relire = () => setV(jetonsDeLaPage());
    const m = matchMedia('(prefers-color-scheme: dark)');
    const o = new MutationObserver(relire);
    m.addEventListener('change', relire);
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => { m.removeEventListener('change', relire); o.disconnect(); };
  }, []);
  return v;
}

export const noeudDuRendu = (d: Document, pointeur: string) => d.querySelector(`[data-noeud="${pointeur.replace(/["\\]/g, '\\$&')}"]`);
/** Volets d'une rangée d'onglets ou d'étapes : ses voisins, dans le même ordre. */
const voletsDe = (tete: Element) => [...tete.parentElement!.children].filter((x) => x.hasAttribute('data-volet'));
/** Ouvre un onglet ou une étape du rendu : son en-tête et son volet. */
export function ouvrirVolet(entete: Element) {
  const tete = entete.parentElement!;
  const rang = [...tete.querySelectorAll('[data-onglet]')].indexOf(entete);
  const volets = voletsDe(tete);
  volets.forEach((v, i) => { (v as HTMLElement).hidden = i !== rang; });
  tete.querySelectorAll('[data-onglet]').forEach((x, i) => { x.classList.toggle('est-actif', i === rang && x.classList.contains('w-onglet')); x.classList.toggle('est-courante', i === rang && !x.classList.contains('w-onglet')); });
  return volets[rang] ?? null;
}

/** Dernière hauteur de chaque écran rendu : sa place est tenue dès qu'on y revient, rien ne descend sous le pointeur. */
const HAUTEURS = new Map<string, number>();
const hauteurDe = (titre: string) => HAUTEURS.get(titre) ?? 240;
/** Place d'un rendu qui se prépare. */
export const PlaceDuRendu = ({ titre }: { titre: string }) => <div className="rendu" aria-hidden="true" style={{ height: hauteurDe(titre) }} />;

interface Props {
  html: string;
  titre: string;
  /** Composant choisi dans le plan : entouré, son onglet ouvert. */
  choisi?: string | null;
  /** Composants qu'on peut choisir d'un clic ; sans eux, le rendu se regarde seulement. */
  choisissables?: Set<string>;
  choisir?: (pointeur: string) => void;
  /** À la largeur d'un téléphone. */
  telephone?: boolean;
  /** Composants à entourer : ce qui diffère d'une personne à l'autre. */
  marques?: string[];
  /** La page suit elle-même la souris, par-dessus le rendu : il ne répond à rien. */
  passif?: boolean;
  /** Le rendu est là, ou vient de changer (contenu, taille, volet ouvert) : ses places sont à relire. */
  surRendu?: (cadre: HTMLIFrameElement) => void;
}
export function Rendu({ html, titre, choisi = null, choisissables, choisir, telephone, marques, passif, surRendu }: Props) {
  const cadre = useRef<HTMLIFrameElement>(null);
  const [hauteur, setHauteur] = useState(() => hauteurDe(titre));
  const [prete, setPrete] = useState(0);
  const jetons = useJetons();
  const actif = Boolean(choisir);
  // La fenêtre se charge une fois ; ce qui change ensuite s'y remplace sur place, sans clignoter. Aucun script n'y tourne.
  const charge = useRef(html);
  const montre = useRef(html);
  const srcDoc = useMemo(() => { charge.current = html; return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${titre.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</title><style>${CSS}</style></head><body${actif ? ' class="est-choisissable"' : ''}><div class="w-pile">${html}</div></body></html>`; }, [titre, actif]);
  // Les gestes lisent toujours la dernière version des choix, sans recharger la fenêtre.
  const gestes = useRef({ choisissables, choisir, surRendu });
  gestes.current = { choisissables, choisir, surRendu };
  const prevenir = () => { if (cadre.current) gestes.current.surRendu?.(cadre.current); };
  const chargee = () => {
    const d = cadre.current?.contentDocument;
    if (!d?.body) return;
    d.addEventListener('click', (ev) => {
      const cible = ev.target as Element;
      if (cible.closest('a, button')) ev.preventDefault();
      const entete = cible.closest('[data-onglet]');
      const volet = entete ? ouvrirVolet(entete) : null;
      const g = gestes.current;
      if (!g.choisir) return;
      for (let x: Element | null = volet ?? cible; x; x = x.parentElement) {
        const p = x.getAttribute('data-noeud');
        if (p && g.choisissables?.has(p)) { g.choisir(p); return; }
      }
    });
    montre.current = charge.current;
    setPrete((n) => n + 1);
  };
  useEffect(() => {
    const pile = cadre.current?.contentDocument?.body?.firstElementChild;
    if (!prete || !pile || montre.current === html) return;
    // L'onglet ouvert le reste : les volets sont dans le même ordre d'un rendu à l'autre.
    const ouverts = [...pile.querySelectorAll('[data-onglet]')].map((x) => x.matches('.est-actif, .est-courante'));
    pile.innerHTML = html;
    montre.current = html;
    const entetes = [...pile.querySelectorAll('[data-onglet]')];
    if (entetes.length === ouverts.length) entetes.forEach((x, i) => { if (ouverts[i]) ouvrirVolet(x); });
  }, [html, prete]);
  useEffect(() => { cadre.current?.contentDocument?.documentElement.setAttribute('style', jetons); }, [jetons, prete]);
  useEffect(() => {
    const d = cadre.current?.contentDocument;
    if (!d?.body || !prete) return undefined;
    const mesurer = () => { const h = Math.max(80, Math.ceil(d.body.getBoundingClientRect().height)); HAUTEURS.set(titre, h); setHauteur(h); prevenir(); };
    const o = new ResizeObserver(mesurer);
    o.observe(d.body);
    mesurer();
    return () => o.disconnect();
  }, [prete, titre]);
  useEffect(() => {
    const d = cadre.current?.contentDocument;
    if (!d?.body || !prete) return;
    d.querySelectorAll('.est-noeud-choisi').forEach((x) => x.classList.remove('est-noeud-choisi'));
    const n = choisi ? noeudDuRendu(d, choisi) : null;
    if (!n) { prevenir(); return; }
    for (let x: Element | null = n; x; x = x.parentElement) {
      if (!x.hasAttribute('data-volet')) continue;
      const tete = [...x.parentElement!.children].find((y) => y.querySelector(':scope > [data-onglet]'));
      const entete = tete?.querySelectorAll(':scope > [data-onglet]')[voletsDe(tete).indexOf(x)];
      if (entete) ouvrirVolet(entete);
    }
    n.classList.add('est-noeud-choisi');
    prevenir();
  }, [choisi, prete, html]);
  useEffect(() => {
    const d = cadre.current?.contentDocument;
    if (!d?.body || !prete) return;
    d.querySelectorAll('.est-marque').forEach((x) => x.classList.remove('est-marque'));
    for (const p of marques ?? []) noeudDuRendu(d, p)?.classList.add('est-marque');
  }, [marques, prete, html]);
  return <iframe ref={cadre} className={`rendu${telephone ? ' est-telephone' : ''}${passif ? ' est-passif' : ''}`} title={`Écran « ${titre} », tel qu'il sera vu`} sandbox="allow-same-origin" srcDoc={srcDoc} style={{ height: hauteur }} onLoad={chargee} />;
}
/** Composants présents dans un rendu : le plan dit ceux qu'une personne ne voit pas. */
export const noeudsDuRendu = (html: string) => new Set([...html.matchAll(/ data-noeud="([^"]*)"/g)].map((m) => m[1]));

/** Image réduite d'un écran : le même rendu, qu'on regarde seulement. */
export const Vignette = ({ html, jetons }: { html: string; jetons: string }) => <iframe title="" tabIndex={-1} sandbox="" srcDoc={`<!doctype html><html lang="fr" style="${jetons.replace(/[&"]/g, (c) => `&#${c.charCodeAt(0)};`)}"><head><meta charset="utf-8"><style>${CSS}body{overflow:hidden}</style></head><body><div class="w-pile">${html}</div></body></html>`} />;
