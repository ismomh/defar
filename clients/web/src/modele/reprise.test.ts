import { describe, expect, it } from 'vitest';
import type { ColonneDeReprise, MetaApplication, Reprise } from '../api/types';
import { espaces, META } from '../tests/modele';
import {
  contenuAttendu, empreinte, lignesDuLot, ordreConseille, pasUnCsv, phraseDesComptes, phraseDExemption, phraseDuFormat, statutDuLot, taille, titreDuRefus,
} from './reprise';

const meta = META as MetaApplication;
const colonne = (c: Partial<ColonneDeReprise>): ColonneDeReprise => ({ header: 'X', member: 'objet', label: 'Objet', type: 'text', required: true, ...c });
const comptes = { created: 0, updated: 0, unchanged: 0, rejected: 0, warnings: 0 };
const reprise = (id: string, after: string[] = [], applique = false): Reprise => ({
  id, label: id, entity: 'atelier:Commande', source: { format: 'csv', encoding: 'windows-1252', separator: ';' }, columns: [], exemptions: [], after,
  lastApplied: applique ? { at: '2026-12-15T17:02:00Z', run: 'l1', counts: { ...comptes, created: 18 } } : null,
});

describe('reprise de données : phrases de la page', () => {
  it('format du fichier attendu, d\'après la source déclarée', () => {
    expect(phraseDuFormat(reprise('atelier:a'))).toBe('Fichier CSV séparé par des points-virgules, encodé en Windows-1252');
    expect(phraseDuFormat({ source: { format: 'csv', encoding: 'utf-8', separator: ',' } })).toBe('Fichier CSV séparé par des virgules, encodé en UTF-8');
  });

  it('ce que chaque colonne doit contenir, d\'après le type et la conversion', () => {
    expect(contenuAttendu(meta, 'atelier:Commande', colonne({ type: 'date', member: 'livraison', dateFormat: 'DD/MM/YYYY' }))).toBe('Date au format jour/mois/année.');
    expect(contenuAttendu(meta, 'atelier:Commande', colonne({ type: 'decimal', member: 'taux', decimal: ',', thousands: ' ', required: false }))).toBe('Nombre, virgule décimale, espace pour les milliers. Peut rester vide.');
    expect(contenuAttendu(meta, 'atelier:Commande', colonne({ type: 'boolean', member: 'urgent', true: ['Oui'], false: ['Non'] }))).toBe('Oui ou Non.');
    expect(contenuAttendu(meta, 'atelier:Commande', colonne({ type: 'enum', member: 'priorite', values: { Basse: 'BASSE', Haute: 'HAUTE', Urgente: 'HAUTE' } }))).toBe('Basse, Haute ou Urgente.');
    expect(contenuAttendu(meta, 'atelier:Commande', colonne({ type: 'relation', member: 'client' }))).toMatch(/^Clé d'un enregistrement existant : .+\.$/);
  });

  it('exemptions, comptes, statut et lignes d\'un lot', () => {
    expect(phraseDExemption({ kind: 'notInPast', member: 'livraison', label: '« Livraison » peut être dans le passé' })).toBe('« Livraison » peut être dans le passé');
    expect(phraseDExemption({ kind: 'rule', rule: 'atelier:budget', label: 'Budget plafonné' })).toBe("la règle « Budget plafonné » n'est pas appliquée");
    expect(espaces(phraseDesComptes(meta, 'atelier:Commande', { ...comptes, created: 1200, updated: 3 }))).toBe('Commandes : 1 200 créations, 3 modifications');
    expect(statutDuLot({ status: 'checked', counts: { ...comptes, rejected: 4 } }).texte).toBe('Contrôlé, lignes refusées');
    expect(statutDuLot({ status: 'rejected', counts: comptes }).texte).toBe("Refusé à l'application");
    expect(lignesDuLot({ status: 'rejected', counts: comptes })).toBe('Données changées depuis le contrôle');
    expect(lignesDuLot({ status: 'checked', counts: comptes })).toBe('Jamais appliqué');
    expect(lignesDuLot({ status: 'applied', counts: { ...comptes, created: 112, unchanged: 6 } })).toBe('112 créées, 6 inchangées');
    expect(titreDuRefus('import-busy')).toBe('Un autre fichier est en cours pour cette reprise');
  });

  it('tailles, classeurs refusés avant l\'envoi, ordre conseillé', () => {
    expect(taille(48 * 1024)).toBe('48 Ko');
    expect(taille(2.1 * 1024 * 1024)).toBe('2,1 Mo');
    expect(pasUnCsv('demandes.xlsx', new Uint8Array([0x50, 0x4b, 3, 4]))).toMatch(/classeur Excel/);
    expect(pasUnCsv('demandes.csv', new TextEncoder().encode('N° registre;'))).toBeNull();
    const ordre = ordreConseille([reprise('atelier:demandes', ['atelier:categories']), reprise('atelier:categories', [], true)]);
    expect(ordre.map((r) => r.id)).toEqual(['atelier:categories', 'atelier:demandes']);
  });

  it('empreinte SHA-256 du fichier, calculée dans le navigateur', async () => {
    expect(await empreinte(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
