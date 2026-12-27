// Une valeur d'un enregistrement ou d'une étape de scénario, saisie selon son type : texte, nombre, date, choix,
// oui ou non, un ou plusieurs enregistrements liés. Les champs sont décrits par le serveur (src/studio/fiche-application.js).
import { ChampChoix, ChampEtiquettes, ChampTexte, lireTexte, type Option, type TypeTexte } from '../atelier/champs';

export interface ChampDecrit { nom: string; type: string; label: string; valeur?: any; options?: Option[]; requis?: boolean; obligatoire?: boolean; aide?: string | null; placeholder?: string; long?: boolean; lecture?: boolean; champs?: ChampDecrit[] }

const OUI_NON: Option[] = [{ valeur: true, libelle: 'Oui' }, { valeur: false, libelle: 'Non' }];
const FORMES: Record<string, { type: TypeTexte; motif: string; message: string }> = {
  date: { type: 'date', motif: '^\\d{4}-\\d{2}-\\d{2}$', message: 'Une date s\'écrit AAAA-MM-JJ.' },
  datetime: { type: 'dateHeure', motif: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(:\\d{2})?$', message: 'Écrivez la date et l\'heure ainsi : 2027-01-11T09:00' },
  time: { type: 'heure', motif: '^\\d{2}:\\d{2}(:\\d{2})?$', message: 'Une heure s\'écrit HH:MM.' },
};
const NOMBRES = ['nombre', 'integer', 'decimal', 'amount'];
const CHOIX = ['choix', 'enum', 'relation', 'boolean'];
const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const rien = (v: unknown) => v === null || v === undefined || v === '';

/** Options d'un choix ; une valeur qui n'y est plus reste montrée, et dite introuvable. */
export function avecIntrouvable(options: Option[], valeur: any): Option[] {
  return rien(valeur) || options.some((o) => egal(o.valeur, valeur)) ? options : [{ valeur, libelle: `${typeof valeur === 'object' ? valeur.ref ?? valeur.key ?? '?' : valeur} (introuvable)` }, ...options];
}
/** Ce qui empêche d'enregistrer cette valeur, ou null. */
export function erreurDeValeur(c: ChampDecrit, v: any): string | null {
  if (rien(v)) return c.requis ? 'Ce champ est obligatoire.' : null;
  if (NOMBRES.includes(c.type)) return typeof v === 'number' ? null : 'Saisissez un nombre.';
  const f = FORMES[c.type];
  return f && !new RegExp(f.motif).test(String(v)) ? f.message : null;
}
/** Texte d'une valeur dans un tableau : le libellé d'un choix, sinon la valeur. */
export function texteDeValeur(c: ChampDecrit, v: any): string {
  if (v === undefined || v === null) return '';
  if (c.type === 'boolean') return v ? 'Oui' : 'Non';
  if (c.type === 'lignes') return `${v.length} ${v.length > 1 ? 'lignes' : 'ligne'}`;
  if (Array.isArray(v)) return v.map((x) => texteDeValeur({ ...c, type: 'relation' }, x)).join(', ');
  if (c.options) return c.options.find((o) => egal(o.valeur, v))?.libelle ?? String(v?.ref ?? v?.key ?? v);
  if (typeof v === 'object') return 'Fichier';
  const d = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(['date', 'datetime'].includes(c.type) ? String(v) : '');
  return d ? `${d[3]}/${d[2]}/${d[1]}${d[4] ? ` à ${d[4]}` : ''}` : String(v);
}

/** Champ d'une valeur ; un champ vidé vaut null, un nombre illisible reste un texte, que `erreurDeValeur` refuse. */
export function ChampValeur({ c, valeur, changer, erreur }: { c: ChampDecrit; valeur: any; changer: (v: any) => void; erreur?: string | null }) {
  const commun = { label: c.label, erreur, requis: c.requis, aide: c.aide ?? (c.obligatoire ? 'Obligatoire dans l\'application' : undefined) };
  if (c.type === 'relations') {
    const valeurs = Array.isArray(valeur) ? valeur : [];
    return c.options?.length || valeurs.length ? <ChampEtiquettes {...commun} valeurs={valeurs} options={c.options ?? []} vide="Aucun" changer={(v) => changer(v.length ? v : null)} /> : null;
  }
  if (CHOIX.includes(c.type)) {
    const options = avecIntrouvable(c.type === 'boolean' ? OUI_NON : c.options ?? [], valeur);
    if (c.type === 'relation' && !options.length) return <ChampChoix {...commun} lecture valeur={null} options={[]} vide="Aucun enregistrement à choisir" changer={changer} />;
    return <ChampChoix {...commun} valeur={valeur ?? null} options={options} vide={c.requis ? undefined : c.placeholder ?? 'Non renseigné'} changer={changer} />;
  }
  const f = FORMES[c.type];
  const type: TypeTexte = f?.type ?? (NOMBRES.includes(c.type) ? 'nombre' : c.long ? 'zone' : 'texte');
  const lire = (brut: string) => { const lu = lireTexte(brut, { type }); changer(lu.erreur ? brut : lu.valeur); };
  return <ChampTexte {...commun} type={type} valeur={rien(valeur) ? '' : String(valeur)} changer={lire} />;
}
