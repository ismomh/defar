// Ce que valent les rôles d'une personne du jeu d'essai : son rattachement, et la portée de chacun de ses rôles.
import { adresseDe } from '../../../../src/studio/adresses.js';
import { pluriel, Replie } from '../atelier/base';

const MONTREES = 6;
const LienStructure = ({ cle, libelle }: { cle: string; libelle: string }) => <a href={adresseDe({ sorte: 'structure', nom: cle })!}>{libelle}</a>;
function Portee({ r }: { r: any }) {
  if (!r.vaut) return <small> Ne vaut pas pour elle : {r.reserve}</small>;
  const s: string[] = r.ensemble?.structures ?? [];
  return (
    <small> {r.portee ? `Voit ${r.portee.charAt(0).toLowerCase()}${r.portee.slice(1)}` : 'Sans limite de structure'}
      {r.ensemble && (r.ensemble.tout ? ', soit toutes les structures' : !s.length ? ', soit aucune structure' : <>, soit {s.slice(0, MONTREES).map((c, i) => <span key={c}>{i > 0 && ', '}<LienStructure cle={c} libelle={r.ensemble.libelles?.[i] ?? c} /></span>)}{s.length > MONTREES && `, et ${pluriel(s.length - MONTREES, 'autre')}`}</>)}
    </small>
  );
}
/** Rôles et structures de la personne montrée, quand le projet a une organisation. */
export function DetailPersonne({ p, ouvert }: { p?: any; ouvert?: boolean }) {
  if (!p) return null;
  return (
    <Replie titre={p.label} niveau={4} ouvert={ouvert} resume={p.structure ? `Rattachement : ${p.structure.libelle}` : 'Sans rattachement : ses rôles réservés ne valent pas'}>
      {p.structure && <p>Rattachement : <LienStructure cle={p.structure.cle} libelle={p.structure.libelle} />{p.structure.niveauLabel && <small> {p.structure.niveauLabel}</small>}</p>}
      {(p.rolesApplicatifs ?? []).map((g: any) => <div key={g.nom ?? '-'}><p><strong>{g.nom ? g.label : 'Rôles de module'}</strong></p><ul className="lignes">{g.roles.map((r: any) => <li key={`${r.module}:${r.nom}`}><a href={adresseDe({ sorte: 'role', module: r.module, nom: r.nom })!}>{r.label}</a><Portee r={r} /></li>)}</ul></div>)}
      {!p.rolesApplicatifs?.length && <p className="aide">Aucun rôle dans le jeu d'essai.</p>}
    </Replie>
  );
}
