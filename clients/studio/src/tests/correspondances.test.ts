import { describe, expect, it } from 'vitest';
import { champsSimples, changerSource, oublis, optionsDeListe, optionsDeSource, rangeesRemplies, sourceDe, texteValeur, VIDE } from '../metier/documents';
import { bilan, changerFormat, changerValeur, compter, filtrer, lectureDe, lignesDeColonnes, ongletDepart, textesATraduire } from '../metier/reprises';

const d: any = {
  sorte: 'document', module: 'm', nom: 'bon',
  inventaire: [{ nom: 'a', etat: 'lie' }, { nom: 'b', etat: 'libre' }, { nom: 'c', etat: 'vide' }, { nom: 'l.1.x', etat: 'libre', rangees: 'l' }],
  correspondance: [{ champ: 'a', source: { value: 'priorite', options: { H: 'Haute' } }, phrase: 'valeur « Priorité », mise en forme par sa table de valeurs' }],
  rangees: [{ prefixe: 'l', nombre: 3, etat: 'libre', colonnes: [{ nom: 'x' }], correspondance: [], chemins: [] }],
  choixSources: { chemins: [{ chemin: 'priorite', label: 'Priorité' }], etapes: [{ ref: 'v.chef', label: 'Visa du chef' }], transitions: [], listes: [{ relation: 'court', label: 'Courte', nombre: 3 }, { relation: 'longue', label: 'Longue', nombre: 9 }] },
};

describe('document : ce que montre chaque champ', () => {
  it('ce qui manque est en tête', () => {
    expect(champsSimples(d).map((c) => c.nom)).toEqual(['b', 'a', 'c']);
    expect(oublis(d)).toEqual(['b', 'lignes « l »']);
  });
  it('une source écrite à la main reste choisie, et dite en clair', () => {
    const o = optionsDeSource(d, d.inventaire[0]);
    expect(o.find((x) => x.valeur === d.correspondance[0].source)?.libelle).toBe('Priorité, mise en forme par sa table de valeurs');
    expect(sourceDe(d, d.inventaire[2])).toEqual(VIDE);
    expect(optionsDeSource(d, d.inventaire[2]).map((x) => x.libelle)).not.toContain('À lier');
  });
  it('un choix donne son opération', () => {
    expect(changerSource(d, 'b', VIDE)).toMatchObject({ op: 'laisserChampVide', champ: 'b' });
    expect(changerSource(d, 'b', { mode: 'libre' })).toMatchObject({ op: 'delierChampDeDocument' });
    expect(changerSource(d, 'b', { step: 'v.chef', show: 'by' })).toMatchObject({ op: 'lierChampDeDocument', source: { step: 'v.chef', show: 'by' } });
  });
  it('une liste plus longue que les rangées n\'est pas proposée', () => { expect(optionsDeListe(d, d.rangees[0]).map((o) => o.valeur)).toEqual(['court']); });
  it('les rangées vides de la fin ne se montrent pas, un trou se voit', () => {
    expect(rangeesRemplies(d.rangees[0], { 'l.1.x': 'A', 'l.2.x': null, 'l.3.x': null })).toEqual([['A']]);
    expect(rangeesRemplies(d.rangees[0], { 'l.1.x': null, 'l.2.x': false, 'l.3.x': null })).toEqual([['vide'], ['non coché']]);
    expect(texteValeur({ image: null })).toBe('pas de spécimen de signature');
  });
});

const r: any = {
  sorte: 'reprise', module: 'm', nom: 'r', formatsDeDate: [{ code: 'DD/MM/YYYY', label: 'jour/mois/année' }],
  colonnes: [{ entete: 'Statut', membre: 'statut', type: 'enum', formats: {}, valeurs: [{ texte: 'OK', code: 'V', label: 'Validée' }] }, { entete: 'Prix', membre: 'prix', type: 'amount', formats: { decimal: ',', thousands: ' ' } }],
  membres: [{ nom: 'statut', valeurs: [{ code: 'V', label: 'Validée' }, { code: 'R', label: 'Refusée' }] }],
  definition: { columns: { Statut: { member: 'statut', values: { OK: 'V' } }, Prix: { member: 'prix', decimal: ',', thousands: ' ' } } },
};
const cr = { counts: { created: 1, updated: 0, unchanged: 0, rejected: 1, warnings: 1 }, lignes: [{ line: 2, outcome: 'created', warnings: [{ column: 'Prix' }] }, { line: 3, outcome: 'rejected', errors: [{ column: 'Statut' }] }] };

describe('reprise : ce que remplit chaque colonne', () => {
  it('une colonne du fichier qui ne remplit rien passe en tête', () => {
    const l = lignesDeColonnes(r, { colonnes: [{ entete: 'Statut', exemples: [{ valeur: 'OK' }, { valeur: 'KO' }, { valeur: 'R' }] }, { entete: 'Note', exemples: [] }] });
    expect(l.map((x) => [x.entete, Boolean(x.liee), Boolean(x.lue)])).toEqual([['Note', false, true], ['Statut', true, true], ['Prix', true, false]]);
    expect(textesATraduire(l[1]!, r.membres[0])).toEqual([{ texte: 'KO', code: null }, { texte: 'OK', code: 'V' }]);
  });
  it('changer un format garde les autres ; la table des valeurs se vide proprement', () => {
    expect(changerFormat(r, 'Prix', 'thousands', '')).toMatchObject({ op: 'lierColonne', membre: 'prix', formats: { decimal: ',' } });
    expect(changerValeur(r, 'Statut', 'KO', 'R')).toMatchObject({ valeurs: { OK: 'V', KO: 'R' } });
    expect(changerValeur(r, 'Statut', 'OK', null)).toMatchObject({ valeurs: null });
    expect(changerFormat(r, 'Partie', 'decimal', '.')).toHaveProperty('erreur');
  });
  it('la lecture d\'une colonne se dit en quelques mots', () => {
    expect(lectureDe(r, r.colonnes[0])).toBe('OK → Validée');
    expect(lectureDe(r, r.colonnes[1])).toBe('Décimales après une virgule, milliers séparés par une espace');
  });
  it('le compte rendu s\'ouvre sur ce qui est refusé', () => {
    expect(ongletDepart(cr)).toBe('rejected');
    expect(compter(cr, 'warnings')).toBe(1);
    expect(filtrer(cr, 'all', 'Prix').map((l) => l.line)).toEqual([2]);
    expect(bilan(cr)).toBe('2 lignes : 1 à créer, 1 refusée, 1 avertissement');
  });
});
