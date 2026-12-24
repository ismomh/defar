import { describe, expect, it, vi } from 'vitest';
import { ErreurApi } from '../api/client';
import type { Enregistrement, MetaApplication } from '../api/types';
import { apresRelecture, compter, parPaquets, repartir, traiter, type Dossier, type Traitement } from './actionsGroupees';

const dossiers = (n: number): Dossier[] => Array.from({ length: n }, (_, i) => ({ id: `d${i + 1}`, nom: `Dossier ${i + 1}`, version: 1 }));
const ids = (l: Dossier[]) => l.map((d) => d.id);
function banc(reponse: (d: Dossier) => unknown, plus: Partial<Traitement> = {}) {
  const envoyes: string[] = [];
  const t: Traitement = {
    envoyer: (d) => { envoyes.push(d.id); const r = reponse(d); return r instanceof Error ? Promise.reject(r) : Promise.resolve(r); },
    verifier: () => Promise.resolve('inconnu'), continuer: () => true, avancer: vi.fn(), ...plus,
  };
  return { t, envoyes };
}

describe('traiter', () => {
  it('traite chaque dossier une fois, dans l\'ordre, même coché deux fois', async () => {
    const { t, envoyes } = banc(() => null);
    const bilan = await traiter([...dossiers(3), dossiers(1)[0]!], t);
    expect(envoyes).toEqual(['d1', 'd2', 'd3']);
    expect(bilan).toMatchObject({ refuses: [], aVerifier: [], restants: [], arret: null });
    expect(t.avancer).toHaveBeenCalledTimes(3);
  });

  it('n\'envoie un dossier qu\'une fois le précédent fini', async () => {
    let enCours = 0; let ensemble = 0;
    const { t } = banc(() => null, { envoyer: async () => { enCours += 1; ensemble = Math.max(ensemble, enCours); await new Promise((ok) => { setTimeout(ok, 1); }); enCours -= 1; } });
    await traiter(dossiers(4), t);
    expect(ensemble).toBe(1);
  });

  it('un refus ne touche que son dossier et garde le motif du serveur', async () => {
    const { t } = banc((d) => (d.id === 'd2' ? new ErreurApi(409, { code: 'conflict', detail: 'Modifié entre-temps.' }) : null));
    const bilan = await traiter(dossiers(3), t);
    expect(ids(bilan.faits)).toEqual(['d1', 'd3']);
    expect(bilan.refuses).toEqual([{ id: 'd2', nom: 'Dossier 2', version: 1, motif: 'Modifié entre-temps.' }]);
    expect(bilan.arret).toBeNull();
  });

  it('s\'arrête à la demande : le dossier en cours se termine, les suivants ne partent pas', async () => {
    let stop = false;
    const { t, envoyes } = banc((d) => { if (d.id === 'd2') stop = true; return null; }, { continuer: () => !stop });
    const bilan = await traiter(dossiers(4), t);
    expect(envoyes).toEqual(['d1', 'd2']);
    expect(ids(bilan.faits)).toEqual(['d1', 'd2']);
    expect(ids(bilan.restants)).toEqual(['d3', 'd4']);
    expect(bilan.arret).toBe('personne');
  });

  it.each([
    ['fait', ['d1', 'd2'], [], ['d3']],
    ['intact', ['d1'], [], ['d2', 'd3']],
    ['inconnu', ['d1'], ['d2'], ['d3']],
  ] as const)('réponse perdue, dossier relu « %s » : arrêt, et rien n\'est renvoyé', async (etat, faits, aVerifier, restants) => {
    const { t, envoyes } = banc((d) => (d.id === 'd2' ? new ErreurApi(0) : null), { verifier: () => Promise.resolve(etat) });
    const bilan = await traiter(dossiers(3), t);
    expect(envoyes).toEqual(['d1', 'd2']);
    expect([ids(bilan.faits), ids(bilan.aVerifier), ids(bilan.restants), bilan.arret]).toEqual([faits, aVerifier, restants, 'reseau']);
  });

  it('session expirée : le dossier refusé n\'est pas traité ; panne du serveur : arrêt après elle', async () => {
    const session = await traiter(dossiers(3), banc((d) => (d.id === 'd2' ? new ErreurApi(401) : null)).t);
    expect([ids(session.restants), session.arret]).toEqual([['d2', 'd3'], 'session']);
    const panne = await traiter(dossiers(3), banc((d) => (d.id === 'd2' ? new ErreurApi(500, { detail: 'Panne' }) : null)).t);
    expect([ids(panne.refuses), ids(panne.restants), panne.arret]).toEqual([['d2'], ['d3'], 'panne']);
  });
});

describe('ce que fera l\'action', () => {
  const ligne = (id: string, transitions: string[], motif?: string): Enregistrement => ({ id, _display: id, _version: 2, _allowed: { update: false, delete: false, transitions, unavailable: motif ? { approuver: { code: 'state', message: motif } } : undefined } });

  it('sépare les dossiers possibles des autres, avec leur motif', () => {
    const r = repartir([ligne('a', ['approuver']), ligne('b', [], 'Impossible dans l\'état « Brouillon »'), { id: 'c' }], 'approuver');
    expect(r.possibles).toEqual([{ id: 'a', nom: 'a', version: 2 }]);
    expect(r.laisses.map((d) => [d.nom, d.motif])).toEqual([['b', 'Impossible dans l\'état « Brouillon »'], ['Élément sans nom', "Cette action n'est pas possible sur cet élément"]]);
  });

  it('relit un dossier : intact à la même version, fait dans l\'état d\'arrivée, inconnu sinon', () => {
    const action = { transition: { id: 'approuver', label: 'Approuver', from: ['A'], to: 'B' } };
    const relu = (_version: number, statut: string): Enregistrement => ({ id: 'a', _version, statut });
    expect(apresRelecture(relu(1, 'A'), dossiers(1)[0]!, action, 'statut')).toBe('intact');
    expect(apresRelecture(relu(2, 'B'), dossiers(1)[0]!, action, 'statut')).toBe('fait');
    expect(apresRelecture(relu(2, 'A'), dossiers(1)[0]!, action, 'statut')).toBe('inconnu');
  });

  it('accorde le nom de l\'objet et coupe les longues listes', () => {
    const meta = { entities: { 'm:D': { label: { singular: 'Demande d\'achat', plural: 'Demandes d\'achat' } }, 'm:V': { label: { singular: 'VPN', plural: 'VPN' } } } } as unknown as MetaApplication;
    expect([compter(meta, 'm:D', 1), compter(meta, 'm:D', 3), compter(meta, 'm:V', 2)]).toEqual(['1 demande d\'achat', '3 demandes d\'achat', '2 VPN']);
    expect(parPaquets(dossiers(90)).map((p) => p.length)).toEqual([40, 40, 10]);
  });
});
