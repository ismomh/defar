import { describe, expect, it } from 'vitest';
import { groupesDe, moduleDe, type Exigence } from '../metier/besoin';
import { decouper } from '../metier/decoupe';

const textes = (t: string, connues?: string[]) => decouper(t, connues).filter((m) => !m.doute).map((m) => m.texte);

describe('découper un texte en exigences', () => {
  it('une puce, une ligne numérotée ou une phrase par exigence', () => {
    expect(textes('- un agent réserve une salle\n- le gestionnaire valide la demande ;\n2) la réservation peut être annulée.')).toEqual(['Un agent réserve une salle.', 'Le gestionnaire valide la demande.', 'La réservation peut être annulée.']);
    expect(textes('Un agent saisit une demande. Son chef la valide ; la DRH est prévenue.')).toEqual(['Un agent saisit une demande.', 'Son chef la valide.', 'La DRH est prévenue.']);
  });
  it('recolle une ligne coupée par la largeur du texte', () => {
    expect(textes('Le solde de congé annuel de l\'agent ne\npeut pas devenir négatif.\nLe chef valide.')).toEqual(['Le solde de congé annuel de l\'agent ne peut pas devenir négatif.', 'Le chef valide.']);
  });
  it('ne coupe ni une abréviation, ni un nombre, ni une adresse', () => {
    expect(textes('La demande suit l\'art. 12 du règlement. Le délai est de 2.5 jours, voir example.org pour le détail.')).toEqual(['La demande suit l\'art. 12 du règlement.', 'Le délai est de 2.5 jours, voir example.org pour le détail.']);
  });
  it('un titre range ce qui le suit et n\'est pas une exigence', () => {
    const l = decouper('# Demandes\n- Un agent demande un congé\nValidation :\n- Le chef valide la demande');
    expect(l.map((m) => [m.titre, m.texte])).toEqual([['Demandes', 'Un agent demande un congé.'], ['Validation', 'Le chef valide la demande.']]);
  });
  it('une question ou une supposition devient une hypothèse', () => {
    expect(decouper('Faut-il prévenir la DRH ?\nÀ confirmer : les stagiaires n\'ont pas de congé').map((m) => [m.sorte, m.texte])).toEqual([['hypothese', 'Faut-il prévenir la DRH ?'], ['hypothese', 'Les stagiaires n\'ont pas de congé.']]);
  });
  it('signale ce qui est déjà dit et ce qui est trop court', () => {
    expect(decouper('Le chef valide la demande.\nLE CHEF VALIDE LA DEMANDE.\n- Bonjour\n- Un agent demande un congé', ['Un agent demande un congé']).map((m) => m.doute)).toEqual([null, 'déjà dit', 'trop court pour une exigence', 'déjà dit']);
    expect(decouper(' \n\n')).toEqual([]);
  });
});

describe('lire un long besoin', () => {
  const e = (id: string, x: Partial<Exigence> = {}): Exigence => ({ id, texte: `Texte ${id}`, note: null, elements: [], scenarios: [], verdict: 'couverte', ...x });
  const el = (reference: string) => ({ reference, libelle: `Entité « ${reference} »`, element: null });
  const toutes = [e('E1', { elements: [el('achats:entities.Demande')] }), e('E2', { verdict: 'non couverte' }), e('E3', { elements: [el('stock:entities.Article'), el('achats:entities.Ligne'), el('stock:entities.Lot')], texte: 'Suivre les pièces détachées' })];
  const ids = (l: Parameters<typeof groupesDe>[1]) => groupesDe(toutes, l).map((g) => [g.module, ...g.exigences.map((x) => x.id)]);
  it('ordonne par ce qui manque, par le besoin ou par module', () => {
    expect(ids({ q: '', montre: 'toutes', ordre: 'urgence' })).toEqual([[null, 'E2', 'E1', 'E3']]);
    expect(ids({ q: '', montre: 'toutes', ordre: 'besoin' })).toEqual([[null, 'E1', 'E2', 'E3']]);
    expect(ids({ q: '', montre: 'toutes', ordre: 'module' })).toEqual([[null, 'E2'], ['achats', 'E1'], ['stock', 'E3']]);
    expect(moduleDe(toutes[2]!)).toBe('stock');
  });
  it('cherche sans accents, dans la phrase et dans ce qui la réalise', () => {
    expect(ids({ q: 'pieces', montre: 'toutes', ordre: 'besoin' })).toEqual([[null, 'E3']]);
    expect(ids({ q: 'demande', montre: 'toutes', ordre: 'besoin' })).toEqual([[null, 'E1']]);
    expect(ids({ q: '', montre: 'sans-element', ordre: 'besoin' })).toEqual([[null, 'E2']]);
  });
});
