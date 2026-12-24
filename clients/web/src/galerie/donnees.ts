// Données inventées de la galerie et de ses tests : un atelier et ses commandes, servis par une API simulée
// en mémoire qui pagine, trie et rend les erreurs demandées. Rien d'une application réelle.
import type { Enregistrement, MetaApplication } from '../api/types';
import { META } from '../tests/modele';

const ETATS = ['BROUILLON', 'SOUMISE', 'VALIDEE', 'REFUSEE', 'EN_COURS', 'CLOSE'];
const transition = (id: string, label: string, from: string[], to: string, plus = {}) => ({ id, label, from, to, ...plus });
const fiche = [
  { heading: { title: 'Commande', content: [{ field: { bind: 'statut' } }] } },
  { card: { title: 'Besoin', content: [{ field: { bind: 'objet' } }, { field: { bind: 'client' } }, { field: { bind: 'livraison' } }, { field: { bind: 'priorite' } }] } },
  { row: { align: 'end', content: [{ button: { content: 'Soumettre', transition: 'soumettre' } }, { button: { content: 'Supprimer', operation: 'delete', ghost: true } }, { button: { content: 'Enregistrer', operation: 'save', primary: true } }] } },
];
const COLONNES = ['objet', 'client', 'budget', 'livraison', 'statut'];
const ecran = (id: string, title: string, template: string, content: unknown) => ({ module: 'atelier', feature: 'atelier:commander', id, title, template, entity: 'atelier:Commande', content });
const liste = (id: string, titre: string, plus = {}) => ecran(id, titre, 'list', [
  { heading: { title: titre, content: [{ button: { content: 'Nouvelle commande', primary: true, operation: 'create', screen: 'atelier:commande-detail' } }, { button: { content: 'Exporter', operation: 'export' } }, { button: { content: 'Imprimer', operation: 'print' } }] } },
  { table: { bind: COLONNES, screen: 'atelier:commande-detail', filters: ['statut', 'client', 'budget', 'livraison', 'urgent', 'objet'], search: true, sort: ['-livraison'], paged: true, rows: 10, ...plus } },
]);

export const META_DE_GALERIE = {
  ...META,
  screens: {
    'atelier:commande-list': liste('commande-list', 'Commandes'),
    'atelier:commande-vide': liste('commande-vide', 'Sans commande', { empty: 'Aucune commande pour le moment' }),
    'atelier:commande-lente': liste('commande-lente', 'Première lecture'),
    'atelier:commande-panne': liste('commande-panne', 'Lecture en échec'),
    'atelier:commande-refus': liste('commande-refus', 'Accès refusé'),
    'atelier:commande-vues': liste('commande-vues', 'Commandes par vue', {
      open: 'split',
      views: [{ name: 'toutes', label: 'Toutes' }, { name: 'a-valider', label: 'À valider', filter: 'atelier:aValider', sort: ['livraison'] }, { name: 'closes', label: 'Closes', filter: 'atelier:closes' }],
    }),
    'atelier:commande-detail': ecran('commande-detail', 'Commande', 'form', fiche),
    'atelier:commande-validation': ecran('commande-validation', 'Commandes à valider', 'masterDetail', [
      { heading: { title: 'Commandes à valider' } },
      { columns: { cols: 2, content: [{ table: { bind: ['objet', 'statut'], selectable: true } }, { card: { title: 'Détail', content: [{ field: { bind: 'client' } }, { field: { bind: 'budget' } }] } }] } },
    ]),
  },
  enums: { ...META.enums, 'atelier:Statut': { values: [['BROUILLON', 'Brouillon'], ['SOUMISE', 'À valider'], ['VALIDEE', 'Validée'], ['REFUSEE', 'Refusée'], ['EN_COURS', 'En cours'], ['CLOSE', 'Close']].map(([code, label]) => ({ code, label })) } },
  workflows: [{
    id: 'atelier:commander.commande', label: 'Commande', entity: 'atelier:Commande', stateField: 'statut', initial: 'BROUILLON', final: ['CLOSE', 'REFUSEE'], editableStates: ['BROUILLON'],
    transitions: [
      transition('soumettre', 'Soumettre', ['BROUILLON'], 'SOUMISE'),
      transition('valider', 'Valider', ['SOUMISE'], 'VALIDEE', { approval: {}, bulk: true }),
      transition('refuser', 'Refuser', ['SOUMISE'], 'REFUSEE', { reject: true, requires: ['note'], bulk: true }),
      transition('lancer', 'Lancer', ['VALIDEE'], 'EN_COURS'),
      transition('clore', 'Clore', ['EN_COURS'], 'CLOSE'),
    ],
  }],
} as unknown as MetaApplication;

const CLIENTS = ['Teranga Conseil', 'Imprimerie du Fleuve', 'Atelier Baobab'];
const OBJETS = ['Ramettes de papier', 'Fauteuils de bureau', 'Vidéoprojecteur', 'Cartouches', 'Câbles réseau', 'Badges', 'Tableau blanc', 'Lampes'];

export const COMMANDES: Enregistrement[] = Array.from({ length: 24 }, (_, i) => {
  const statut = ETATS[i % ETATS.length]!;
  return {
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, _version: 1, _display: `${OBJETS[i % OBJETS.length]} ${i + 1}`,
    objet: `${OBJETS[i % OBJETS.length]} ${i + 1}`, client: { id: `c${i % 3}`, _display: CLIENTS[i % 3] }, budget: 120_000 * (i + 1), livraison: `2027-02-${String(28 - i).padStart(2, '0')}`, priorite: i % 2 ? 'HAUTE' : 'BASSE', statut,
    _allowed: { update: statut === 'BROUILLON', delete: statut === 'BROUILLON', transitions: statut === 'BROUILLON' ? ['soumettre'] : statut === 'SOUMISE' ? ['valider', 'refuser'] : [] },
  } as unknown as Enregistrement;
});

const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

/** API simulée. `noter` reçoit chaque appel (« GET /api/… ») et son corps, pour les tests ; ce qu'il rend tient lieu de réponse. */
export type Noter = (appel: string, corps?: unknown) => Promise<Response> | number | void;
export function fetchDeGalerie(noter: Noter = () => undefined): typeof fetch {
  return ((adresse: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(adresse), 'http://galerie');
    const methode = init?.method ?? 'GET';
    const reponse = noter(`${methode} ${decodeURIComponent(url.pathname + url.search)}`, typeof init?.body === 'string' ? JSON.parse(init.body) as unknown : undefined);
    if (reponse instanceof Promise) return reponse;
    if (methode === 'GET' && url.pathname === '/api/data/atelier/Commande/aggregate') return Promise.resolve(json({ rows: [{ count: url.searchParams.has('filter') ? 4 : 24 }], columns: [] }));
    const id = /^\/api\/data\/atelier\/Commande\/([^/]+)$/.exec(url.pathname)?.[1];
    if (methode === 'GET' && id) {
      const trouvee = COMMANDES.find((c) => c.id === id);
      return Promise.resolve(trouvee ? json(trouvee) : json({ code: 'not-found', title: 'Introuvable', detail: "Cette commande n'existe plus." }, 404));
    }
    if (methode === 'GET' && url.pathname === '/api/data/atelier/Commande') {
      const ecranLu = url.searchParams.get('screen');
      if (ecranLu === 'atelier:commande-lente') return new Promise<Response>(() => undefined);
      if (ecranLu === 'atelier:commande-panne') return Promise.resolve(json({ code: 'internal', title: 'Erreur du serveur', detail: "Le serveur n'a pas répondu comme prévu." }, 500));
      if (ecranLu === 'atelier:commande-refus') return Promise.resolve(json({ code: 'forbidden', title: 'Accès refusé', detail: 'Votre profil ne donne pas accès à ces commandes.' }, 403));
      const vide = ecranLu === 'atelier:commande-vide' || url.searchParams.get('q') === 'zzz';
      const [page, size] = [Number(url.searchParams.get('page') ?? 1), Number(url.searchParams.get('size') ?? 20)];
      const lignes = vide ? [] : COMMANDES;
      return Promise.resolve(json({ items: lignes.slice((page - 1) * size, page * size), page, size, total: lignes.length }));
    }
    if (url.pathname.endsWith('/validate')) return Promise.resolve(json({ valid: true, errors: [] }));
    return Promise.resolve(json({ items: [], page: 1, size: 20, total: 0 }));
  }) as typeof fetch;
}
