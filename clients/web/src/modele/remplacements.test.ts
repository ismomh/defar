import { describe, expect, it } from 'vitest';
import type { Approbation, EtapeDApprobation } from '../api/types';
import { bilanDe, decisionsSansBouton, dejaDecideePour, detailDEtape, remplacantsDEtape, titreDe } from '../ecrans/Approbation';
import { erreursDeSaisie, erreursDuServeur, modulesVises, periode, type SaisieDeRemplacement } from './remplacements';

const MOI = { login: 'A005', label: 'Zoé Exemple' };
const ABSENT = { login: 'A004', label: 'Yao Absent' };
const TIERS = { login: 'A003', label: 'Tiers Fictif' };
const circuit = (steps: Partial<EtapeDApprobation>[], canDecide = true) => ({ canDecide, steps }) as unknown as Approbation;

describe('saisie d\'un remplacement', () => {
  const complete: SaisieDeRemplacement = { absente: null, remplacant: ABSENT, du: '2027-01-11', au: '2027-01-15', modules: null };
  const juger = (suite: Partial<SaisieDeRemplacement>, pourAutrui = false) => erreursDeSaisie({ ...complete, ...suite }, { aujourdhui: '2027-01-11', moi: MOI.login, pourAutrui });

  it('juge chaque champ avant l\'envoi, comme le serveur', () => {
    expect(juger({})).toEqual({});
    expect(juger({ remplacant: null, au: null })).toEqual({ replacement: 'Choisissez un remplaçant.', to: 'Indiquez la date de fin.' });
    expect(juger({ remplacant: MOI })).toEqual({ replacement: 'Une personne ne peut pas se remplacer elle-même.' });
    expect(juger({ du: '2027-01-10' })).toEqual({ from: "Le début est aujourd'hui ou plus tard." });
    expect(juger({ au: '2027-01-10' })).toEqual({ to: 'La fin ne peut pas précéder le début.' });
    expect(juger({ au: '2028-01-12' })).toEqual({});
    expect(juger({ au: '2028-01-13' })).toEqual({ to: 'Un remplacement dure un an au plus.' });
    expect(juger({ modules: [] })).toEqual({ modules: 'Choisissez au moins un module.' });
  });

  it('pour autrui : exige la personne absente, et refuse de se nommer à sa place', () => {
    expect(juger({}, true)).toEqual({ absent: 'Choisissez la personne absente.' });
    expect(juger({ absente: TIERS, remplacant: MOI }, true).replacement).toMatch(/vous nommer à la place/);
    expect(juger({ absente: TIERS }, true)).toEqual({});
  });

  it('dit les refus du serveur, un par champ', () => {
    expect(erreursDuServeur([{ path: 'replacement', code: 'unique', message: 'brut' }, { path: 'absent', code: 'reference', message: 'inconnue' }]))
      .toEqual({ replacement: 'Cette personne est déjà nommée sur cette période.', absent: 'inconnue' });
    expect(erreursDuServeur([{ path: 'replacement', code: 'self', message: 'pas vous' }], true)).toEqual({ replacement: 'pas vous' });
  });

  it('nomme la période et les modules', () => {
    expect(periode({ from: '2027-01-04', to: '2027-01-15' })).toBe('du 04/01/2027 au 15/01/2027');
    const meta = { replacements: { modules: [{ name: 'materiel', label: 'Matériel' }], managed: [] } };
    expect(modulesVises(meta, { modules: null })).toBe('Tous les modules');
    expect(modulesVises(meta, { modules: ['materiel', 'retire'] })).toBe('Matériel, retire');
  });
});

describe('circuit et remplacement', () => {
  const attendue: Partial<EtapeDApprobation> = { label: 'Direction', status: 'pending', approvers: [{ ...ABSENT, replacedBy: [MOI] }] };

  it('dit à la place de qui la personne décide ; son nom propre l\'emporte', () => {
    expect(titreDe(circuit([attendue]), MOI.login)?.pour?.label).toBe('Yao Absent');
    expect(titreDe(circuit([attendue, { label: 'Stock', status: 'pending', approvers: [MOI] }]), MOI.login)).toMatchObject({ etape: { label: 'Stock' }, pour: null });
    expect(titreDe(circuit([attendue], false), MOI.login)).toBeNull();
  });

  it('dit qu\'une autre personne doit décider après une décision en remplacement', () => {
    const faite: Partial<EtapeDApprobation> = { status: 'approved', by: MOI, onBehalfOf: ABSENT };
    const mienne: Partial<EtapeDApprobation> = { status: 'pending', approvers: [MOI] };
    expect(dejaDecideePour(circuit([faite, mienne], false), MOI.login)?.label).toBe('Yao Absent');
    // Une décision en son nom, ou une étape qui attend quelqu'un d'autre : rien à dire.
    expect(dejaDecideePour(circuit([{ ...faite, onBehalfOf: undefined }, mienne], false), MOI.login)).toBeNull();
    expect(dejaDecideePour(circuit([faite, { status: 'pending', approvers: [TIERS] }], false), MOI.login)).toBeNull();
  });

  it('écrit les deux noms, et à qui s\'adresser en cas d\'absence', () => {
    const etape = (e: Partial<EtapeDApprobation>) => e as EtapeDApprobation;
    expect(detailDEtape(etape({ status: 'approved', by: MOI, onBehalfOf: ABSENT, at: '2027-01-04T08:00:00Z' }), 'Africa/Dakar')).toBe('Approuvée par Zoé Exemple, en remplacement de Yao Absent, le 04/01/2027 08:00');
    expect(remplacantsDEtape(etape(attendue))).toEqual(['Remplaçant : Zoé Exemple']);
    expect(remplacantsDEtape(etape({ status: 'pending', approvers: [{ ...ABSENT, replacedBy: [MOI, TIERS] }, TIERS] }))).toEqual(['Remplaçants de Yao Absent : Zoé Exemple, Tiers Fictif']);
  });
});

describe('décisions offertes au remplaçant', () => {
  const TRANSITIONS = [
    { id: 'valider', label: 'Valider', from: ['SOUMISE'], to: 'VALIDEE', approval: 'visas' },
    { id: 'refuser', label: 'Refuser', from: ['SOUMISE'], to: 'REFUSEE', reject: true },
    { id: 'annuler', label: 'Annuler', from: ['SOUMISE'], to: 'ANNULEE' },
  ];
  const a = (approvers: EtapeDApprobation['approvers']) => ({ transition: 'valider', canDecide: true, steps: [{ status: 'pending', approvers }] }) as unknown as Approbation;
  const ids = (x: Approbation, permises: string[], placees: string[] = []) => decisionsSansBouton(x, MOI.login, TRANSITIONS, permises, new Set(placees)).map((t) => t.id);

  it('ajoute l\'accord et le refus que son écran n\'a pas, rien d\'autre', () => {
    const remplace = a([{ ...ABSENT, replacedBy: [MOI] }]);
    expect(ids(remplace, ['valider', 'refuser', 'annuler'])).toEqual(['valider', 'refuser']);
    expect(ids(remplace, ['valider'])).toEqual(['valider']);
    expect(ids(remplace, ['valider', 'refuser'], ['valider', 'refuser'])).toEqual([]);
    expect(ids(a([MOI]), ['valider', 'refuser'])).toEqual([]);
  });
});

describe('ce qu\'une action vient de faire', () => {
  const circuit = (transition: string, steps: unknown[]) => ({ transition, steps }) as unknown as Approbation;
  const attendue = circuit('viser', [{ label: 'Chef de service', status: 'pending', approvers: [{ login: 'a', label: 'Moussa Fall' }] }, { label: 'Direction', status: 'waiting', expected: false }]);
  it('déposer ouvre le circuit : on dit qui doit décider, pas qu\'un accord est donné', () => {
    expect(bilanDe('soumettre', null, attendue)).toBe('c\'est fait. Décision attendue de Moussa Fall');
  });
  it('décider une étape enregistre un accord', () => {
    expect(bilanDe('viser', attendue, attendue)).toBe('votre accord est enregistré');
    expect(bilanDe('viser', attendue, null)).toBe('action enregistrée');
  });
  it('une étape dont la demande n\'a pas besoin se dit', () => {
    expect(detailDEtape(attendue.steps[1]!, 'UTC')).toBe('Pas nécessaire ici');
  });
});
