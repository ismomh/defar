// Formats à la française : 1 250 000 FCFA, 31/01/2027, « 12 décembre à 10 h 05 ».
const espace = '\u202F';
export const montant = (n: number) => (n === null || n === undefined ? '' : new Intl.NumberFormat('fr-FR').format(n).replace(/[\u00A0\u202F]/g, espace) + '\u00A0FCFA');
export const nombre = (n: number) => new Intl.NumberFormat('fr-FR').format(n).replace(/[\u00A0\u202F]/g, espace);
export const date = (d: Date) => (d ? d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
export const dateLongue = (d: Date) => {
  const j = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const an = d.getFullYear() !== 2026 ? ' ' + d.getFullYear() : '';
  return `${j}${an} à ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
};
export const taille = (ko: number) => (ko >= 1000 ? (ko / 1000).toFixed(1).replace('.', ',') + ' Mo' : ko + ' Ko');
export const initiales = (nom: string) => nom.split(' ').map((m) => m[0]).slice(0, 2).join('').toUpperCase();
export const pluriel = (n: number, [un, plusieurs]: [string, string]) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;
// Couleur d'avatar déterministe et sobre (teinte tirée du nom, saturation basse).
export const teinte = (nom: string) => { let h = 0; for (const c of nom) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
