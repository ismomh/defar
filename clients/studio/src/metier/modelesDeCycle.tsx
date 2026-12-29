// Modèles de cycle de vie (docs/conception-generer-depuis-un-objet.md) : ceux du projet, puis ceux de l'organisation, et
// leur dessin. Un modèle est copié quand on s'en sert : rien ne le relie ensuite au cycle créé.
import { useQuery } from '@tanstack/react-query';
import { appeler } from '../api/client';
import { ecrireEnFile } from '../api/saisies';
import { Marque } from '../atelier/base';
import type { LienSchema, NoeudSchema } from '../schema/types';
import { dessinDuCycle } from './cycles';

export interface DefinitionModele {
  label: string; description?: string;
  actors: { id: string; label: string }[];
  states: { code: string; label: string; final?: boolean; editable?: boolean }[];
  fields?: { name: string; label: string; type: string }[];
  transitions: { id: string; label: string; from: string[]; to: string; actors?: string[]; requires?: string[]; approval?: string }[];
  approvals?: { id: string; label: string; mode?: string; steps: { label: string; actor: string }[] }[];
}
export interface Modele { nom: string; niveau: 'projet' | 'organisation'; fourni?: boolean; definition: DefinitionModele }
export interface Modeles { modeles: Modele[]; /** La personne peut changer ceux de l'organisation. */ gere: boolean; /** Fournis, que l'organisation ne propose pas. */ masques: { nom: string; label: string }[] }

/** Relus à chaque ouverture : ceux de l'organisation changent aussi depuis un autre projet. */
export const useModeles = () => useQuery({ queryKey: ['modeles-de-cycle'], queryFn: () => appeler<Modeles>('GET', '/api/modeles-de-cycle'), staleTime: 0 });
/** Change un modèle de l'organisation : hors du brouillon, donc sans « Annuler ». */
export const changerLOrganisation = (geste: { action: 'garder' | 'supprimer' | 'masquer' | 'retablir'; modele?: string; definition?: DefinitionModele }) => ecrireEnFile('/api/modeles-de-cycle/organisation', geste);

export const Niveau = ({ m }: { m: Modele }) => <Marque ton={m.niveau === 'projet' ? 'accent' : 'neutre'}>{m.niveau === 'projet' ? 'Ce projet' : 'Organisation'}</Marque>;

const etapesDe = (d: DefinitionModele, circuit?: string) => d.approvals?.find((a) => a.id === circuit)?.steps ?? [];
/** Qui tient un bouton, dans l'ordre ; `nomDe` : le rôle donné à une place du modèle. */
export function quiTient(d: DefinitionModele, t: DefinitionModele['transitions'][number], nomDe: (place: string) => string): string {
  if (t.approval) return etapesDe(d, t.approval).map((e) => nomDe(e.actor)).join(', puis ');
  return t.actors?.length ? [...new Set(t.actors.map(nomDe))].join(' ou ') : 'Toute personne qui peut modifier la fiche';
}

/** Dessin d'un modèle, le même que celui d'un cycle. */
export function dessinDuModele(d: DefinitionModele): { noeuds: NoeudSchema[]; liens: LienSchema[] } {
  const nom = (place: string) => d.actors.find((a) => a.id === place)?.label ?? place;
  const { noeuds, liens } = dessinDuCycle({
    etats: d.states, rolesModule: d.actors.map((a) => ({ nom: a.id, label: a.label })),
    definition: {
      initial: d.states[0]!.code, final: d.states.filter((e) => e.final).map((e) => e.code), editableStates: d.states.filter((e) => e.editable).map((e) => e.code),
      transitions: d.transitions.map((t) => ({ ...t, roles: t.actors })), approvals: Object.fromEntries((d.approvals ?? []).map((a) => [a.id, a])),
    },
  } as any);
  return { noeuds, liens: liens.map((l) => { const t = d.transitions.find((x) => l.id.startsWith(`${x.id}|`))!; const n = etapesDe(d, t.approval).length; return n > 1 ? { ...l, libelle: `${t.label} · ${n} visas`, phrase: `${t.label} : ${quiTient(d, t, nom)}` } : l; }) };
}

const [L, H, PASX, PASY] = [104, 34, 150, 62];
/** Petit dessin d'un modèle, dans sa carte : ses états et ce qui les relie, sans les noms des boutons, que la page donne. */
export function MiniCycle({ definition: d }: { definition: DefinitionModele }) {
  // Rang d'un état : le plus long chemin depuis le départ, les retours en arrière mis à part.
  const rang = new Map<string, number>();
  const placer = (code: string, n: number, chemin: string[]) => {
    if (chemin.includes(code) || (rang.get(code) ?? -1) >= n) return;
    rang.set(code, n);
    for (const t of d.transitions) if (t.from.includes(code)) placer(t.to, n + 1, [...chemin, code]);
  };
  placer(d.states[0]!.code, 0, []);
  const colonnes = new Map<number, string[]>();
  for (const e of d.states) { const n = rang.get(e.code) ?? 0; colonnes.set(n, [...(colonnes.get(n) ?? []), e.code]); }
  const hauteur = Math.max(...[...colonnes.values()].map((c) => c.length));
  const place = (code: string) => { const n = rang.get(code) ?? 0; const c = colonnes.get(n)!; return { x: 6 + n * PASX, y: 6 + (c.indexOf(code) + (hauteur - c.length) / 2) * PASY }; };
  const liens = [...new Map(d.transitions.flatMap((t) => t.from.map((de) => [`${de}>${t.to}`, { de, vers: t.to, visas: etapesDe(d, t.approval).length }]))).values()];
  const bas = 6 + (hauteur - 1) * PASY + H;
  const retour = liens.some((l) => (rang.get(l.de) ?? 0) >= (rang.get(l.vers) ?? 0));
  return (
    <svg className="mini-cycle" viewBox={`0 0 ${12 + Math.max(...rang.values()) * PASX + L} ${bas + (retour ? 24 : 6)}`} role="img" aria-label={`${d.label} : ${d.transitions.map((t) => `${t.label}, de ${t.from.map((c) => d.states.find((e) => e.code === c)?.label).join(' ou ')} à ${d.states.find((e) => e.code === t.to)?.label}`).join(' ; ')}`}>
      {liens.map((l) => {
        const [a, b] = [place(l.de), place(l.vers)];
        const arriere = b.x <= a.x;
        const [x1, y1, x2, y2] = arriere ? [a.x + L / 2, a.y + H, b.x + L / 2, b.y + H] : [a.x + L, a.y + H / 2, b.x, b.y + H / 2];
        const m = (x1 + x2) / 2;
        return (
          <g key={`${l.de}>${l.vers}`}>
            <path d={arriere ? `M${x1} ${y1}C${x1} ${bas + 24} ${x2} ${bas + 24} ${x2} ${y2}` : `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`} />
            <path d={arriere ? `M${x2 - 4} ${y2 + 7}L${x2} ${y2}L${x2 + 4} ${y2 + 7}` : `M${x2 - 7} ${y2 - 4}L${x2} ${y2}L${x2 - 7} ${y2 + 4}`} />
            {l.visas > 1 && <text className="mini-visas" x={a.x + L} y={a.y - 6}>{l.visas} visas</text>}
          </g>
        );
      })}
      {d.states.map((e, i) => { const p = place(e.code); return (
        <g key={e.code} className={i ? undefined : 'est-depart'}>
          {e.final && <rect x={p.x - 3} y={p.y - 3} width={L + 6} height={H + 6} rx={H / 2 + 3} />}
          <rect x={p.x} y={p.y} width={L} height={H} rx={H / 2} />
          <text x={p.x + L / 2} y={p.y + H / 2 + 4}>{e.label.length > 14 ? `${e.label.slice(0, 13)}…` : e.label}</text>
        </g>
      ); })}
    </svg>
  );
}
