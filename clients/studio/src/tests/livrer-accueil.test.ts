// Accueil et livraison : ce que la page met en premier, et ce qui retient un geste.
import { describe, expect, it } from 'vitest';
import { aFaire, etapesDeDepart, recents, usagesEnMots } from '../metier/accueil';
import { empechement, numeroPropose, taille, verdict } from '../metier/livraison';

const INDEX = { rolesApplicatifs: [{ nom: 'agent' }], modules: [{ nom: 'm', label: 'Demandes', entites: [{ nom: 'Demande' }], fonctionnalites: [{ nom: 'f', cycles: [], ecrans: [{ nom: 'e' }], scenarios: [{ nom: 's' }] }], roles: [{ nom: 'r' }] }] } as any;
const projet = (plus = {}) => ({ app: { label: 'Demandes', version: '1.0.0' }, validation: { erreurs: 0 }, manques: [], brouillon: null, bon: null, besoin: null, ...plus }) as any;
const rouge = (nom: string) => ({ module: 'm', fonctionnalite: 'f', nom, label: nom, etat: 'rouge' }) as any;
const proposition = (id: string, plus = {}) => ({ id, demande: `Demande ${id}`, statut: 'en attente', date: '2026-12-27T10:00:00Z', source: 'assistant', ...plus }) as any;
const cles = (o: any) => aFaire({ projet: projet(), index: INDEX, scenarios: [], propositions: [], web: null, lecture: false, ...o }).map((e) => e.cle.split('-')[0]);

describe('prochaine étape', () => {
  it('suit l\'ordre : départ, anomalie, scénario, proposition, brouillon', () => {
    const tout = { projet: projet({ validation: { erreurs: 2 }, brouillon: { etapes: 1 } }), scenarios: [rouge('a')], propositions: [proposition('0001')] };
    expect(cles(tout).filter((c) => c !== 'depart').slice(0, 4)).toEqual(['anomalies', 'scenarios', 'propositions', 'brouillon']);
    expect(cles({ ...tout, index: { ...INDEX, modules: [] } })[0]).toBe('depart');
  });
  it('dit l\'état à un lecteur, sans l\'inviter à écrire', () => {
    for (const e of aFaire({ projet: projet({ validation: { erreurs: 1 } }), index: INDEX, scenarios: [], propositions: [], web: null, lecture: true })) if (!e.ecrit) expect(e.titre).not.toMatch(/^(Corriger|Relire et publier)/);
  });
  it('un projet neuf commence par ses objets', () => { expect(etapesDeDepart(projet({ manques: ['menu', 'connexion', 'personnes'] }), { rolesApplicatifs: [], modules: [] } as any).every((e) => !e.fait)).toBe(true); });
});

it('les changements récents nomment leur auteur, agents compris, du plus neuf au plus ancien', () => {
  const l = recents({ propositions: [proposition('0001', { date: '2026-12-26T10:00:00Z' }), proposition('0002', { source: 'agent', acteur: { nom: 'Awa Exemple', agent: 'Agent maison' } })], brouillon: { ouvert: false, etapes: [], historique: [] } as any, versions: [], bon: null, web: false });
  expect(l.map((f) => f.cle)).toEqual([...l].sort((a, b) => b.quand.localeCompare(a.quand)).map((f) => f.cle));
  expect(l[0]!.qui).toMatch(/Awa Exemple/);
});
it('un lien entre modules se dit en mots', () => { expect(usagesEnMots({ id: 'a>b', source: 'a', cible: 'b', usages: { relations: ['x', 'y'], messages: ['z'] } } as any)).toBe('2 relations, 1 message'); });

describe('livraison', () => {
  it('propose le numéro du projet s\'il avance, sinon le suivant', () => { expect(numeroPropose({ version: '0.1.0', enService: { version: '0.1.0' } })).toBe('0.2.0'); expect(numeroPropose({ version: '1.0.0', enService: { version: '0.4.0' } })).toBe('1.0.0'); expect(numeroPropose({ version: '0.1.0', enService: null })).toBe('0.1.0'); });
  it('dit ce qui retient une fabrication', () => {
    const w = { droit: 'responsable', archive: false } as any; const f = { enMarche: true, publiee: { numero: 1 } } as any;
    expect(empechement({ ...w, droit: 'lecteur' }, {} as any, f)).toMatch(/Lecteur/);
    expect(empechement(w, { enAttente: 2 } as any, f)).toMatch(/questions/);
    expect(empechement(w, {} as any, f)).toBeNull();
  });
  it('donne une taille lisible et un verdict', () => { expect(taille(120_000_000)).toMatch(/Mo/); expect(verdict({ conforme: false, signatures: [], total: 0 })[1]).toBe('retire'); });
});
