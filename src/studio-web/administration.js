// Administration du Studio Web (docs/studio-web.md, « Administration ») : la page /administration/<onglet> et ses
// gestes, réservés à un administrateur. Il règle les accès et les limites ; il ne lit pas un projet dont il n'est pas
// membre : la page n'en montre que le nom, les responsables, la taille, l'état et la dépense.
import { ONGLETS, pageAdministration } from './pages-administration.js';
import { BORNES, Refus } from './registre.js';

const majuscule = (t) => `${t[0].toUpperCase()}${t.slice(1)}.`;

/** Messages d'un geste fait, redits après le renvoi : l'adresse porte le geste, jamais un texte. */
const FAITS = {
  retire: (nom) => `${nom} n'a plus accès au studio.`,
  archive: (nom) => `${nom} est archivé.`,
  rouvert: (nom) => `${nom} est rouvert.`,
  limites: () => 'Limites enregistrées. Elles valent dès maintenant.',
  autorise: () => 'L\'assistant est autorisé.',
  coupe: () => 'L\'assistant a disparu de tous les projets.',
  plafond: () => 'Plafond enregistré. Il vaut dès maintenant.',
  'agents-admis': () => 'Les agents extérieurs sont admis.',
  'agents-coupes': () => 'Les agents extérieurs sont coupés. Leurs connexions sont gardées, mais ne donnent plus accès à rien.',
  'agent-retire': () => 'L\'agent est retiré.',
};

export function creerAdministration({ registre, comptes, relais, ia, agents, html, renvoyer, lireFormulaire, aUnMotDePasse, inviter, admettre, retirerAcces, archiver, taille, prevenirTous }) {
  /** Ce que lit un onglet, et rien de plus. */
  function lire(onglet, { avant } = {}) {
    if (onglet === 'personnes') return { personnes: registre.personnes().map((p) => ({ ...p, lien: comptes?.lienValable(p.id) ?? null })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), motsDePasse: Boolean(comptes) };
    if (onglet === 'limites') return { limites: registre.limites(), bornes: BORNES };
    const projets = registre.projets();
    if (onglet === 'projets') return { projets: projets.map((p) => ({ ...p, taille: taille(p.id) })) };
    if (onglet === 'journal') return { projets, noms: registre.noms(), journal: registre.lireJournal({ avant }) };
    const depenses = relais?.parProjet() ?? {};
    return { projets: projets.map((p) => ({ ...p, depense: depenses[p.id] ?? 0 })), assistant: relais ? { coupe: registre.assistant().coupe, plafond: relais.plafond(), maximum: ia.plafondMois, depense: relais.depense() } : null, agents: { admis: agents.admis(), liste: agents.lister() } };
  }

  /** Confirmation du retrait d'un accès ; les remplaçants possibles excluent la personne et l'administrateur qui agit. */
  function retrait(id, moi, reste = {}) {
    const personne = registre.personne(id);
    if (!personne || id === moi.id) return null;
    return { personne, projets: registre.seuleResponsable(id), possibles: registre.personnes().filter((p) => p.id !== id && p.id !== moi.id).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), ...reste };
  }

  const GESTES = {
    personnes: {
      admettre(f, moi) {
        const saisie = { nom: (f.get('nom') ?? '').trim(), identifiant: (f.get('identifiant') ?? '').trim() };
        if (!saisie.nom || !saisie.identifiant) return { status: 400, vue: { saisie, faute: 'Écrivez le nom et l\'identifiant de la personne.' } };
        try {
          const p = admettre(saisie, moi);
          return p.invitation ? { vue: { lien: { ...p.invitation, nom: p.nom, nouveau: false } } } : { vue: {}, message: `${p.nom} est admis dans le studio.` };
        } catch (e) {
          if (!(e instanceof Refus)) throw e;
          return { status: e.status, vue: { saisie, faute: e.code === 'deja-admise' ? 'Cet identifiant est déjà admis. Pour un mot de passe oublié, utilisez « Nouveau lien ».' : majuscule(e.message) } };
        }
      },
      lien(f, moi) {
        const p = registre.personne(f.get('personne'));
        if (!p || !comptes) throw new Refus(404, 'personne introuvable');
        return { vue: { lien: { ...inviter(p, moi), nom: p.nom, nouveau: aUnMotDePasse(p) } } };
      },
      retirer(f, moi) {
        const id = f.get('personne');
        // Se retirer soi-même laisserait la page sans personne pour la lire : un autre administrateur le fait.
        const r = retrait(id, moi);
        if (!r) throw new Refus(404, 'personne introuvable');
        const choisis = Object.fromEntries(r.projets.map((p) => [p.id, f.get(`remplacant-${p.id}`) ?? '']));
        try { retirerAcces(id, moi, choisis); } catch (e) {
          if (!(e instanceof Refus)) throw e;
          return { status: e.status, vue: { retrait: retrait(id, moi, { choisis, erreur: e.code === 'dernier-responsable' ? 'Choisissez un responsable pour chaque projet.' : majuscule(e.message) }) } };
        }
        return { fait: 'retire', sur: id };
      },
    },
    projets: {
      async archiver(f, moi) { await archiver(f.get('projet'), true, moi); return { fait: 'archive', sur: f.get('projet') }; },
      async rouvrir(f, moi) { await archiver(f.get('projet'), false, moi); return { fait: 'rouvert', sur: f.get('projet') }; },
    },
    limites: {
      enregistrer(f, moi) {
        const saisie = Object.fromEntries(Object.keys(BORNES).map((k) => [k, f.get(k) ?? '']));
        try { registre.definirLimites(saisie, moi); } catch (e) {
          if (!(e instanceof Refus)) throw e;
          return { status: 400, vue: { saisie, faute: { champ: e.code, texte: majuscule(e.message) } } };
        }
        return { fait: 'limites' };
      },
    },
    assistant: {
      autoriser(f, moi) {
        const coupe = f.get('autorise') !== '1';
        if (coupe !== registre.assistant().coupe) { registre.definirAssistant({ coupe }, moi); prevenirTous(); }
        return { fait: coupe ? 'coupe' : 'autorise' };
      },
      plafond(f, moi) {
        const saisie = (f.get('plafond') ?? '').trim();
        const n = Number(saisie.replace(',', '.'));
        if (!saisie || !Number.isFinite(n) || n < 0 || n > ia.plafondMois) return { status: 400, vue: { saisie, faute: `Un montant de 0 à ${ia.plafondMois} USD est attendu : le maximum est fixé sur le serveur.` } };
        registre.definirAssistant({ plafondMois: n }, moi);
        return { fait: 'plafond' };
      },
      agents(f, moi) {
        const coupe = f.get('autorise') !== '1';
        if (coupe === agents.admis()) registre.definirAgents({ coupe }, moi);
        return { fait: coupe ? 'agents-coupes' : 'agents-admis' };
      },
      'retirer-agent'(f, moi) { agents.retirer(f.get('agent'), moi); return { fait: 'agent-retire' }; },
    },
  };

  /** Nom de ce dont parle un message : une personne, même écartée, ou un projet. */
  const nomDe = (onglet, sur) => (onglet === 'personnes' ? registre.noms()[sur] : registre.projets().find((p) => p.id === sur)?.libelle);

  return {
    async servir(req, res, url, moi) {
      if (!moi.administrateur) throw new Refus(404, 'introuvable');
      const onglet = url.pathname.split('/')[2] ?? '';
      if (!onglet) return renvoyer(res, '/administration/personnes');
      if (!Object.hasOwn(ONGLETS, onglet) || url.pathname.split('/').length > 3) throw new Refus(404, 'introuvable');
      const montrer = ({ status = 200, vue = {}, message = null, avant }) => html(res, status, pageAdministration({ onglet, personne: moi, motDePasse: aUnMotDePasse(moi), message, vue, ...lire(onglet, { avant }) }));
      if (req.method === 'POST') {
        const f = await lireFormulaire(req);
        const geste = f.get('geste') ?? 'enregistrer';
        if (!GESTES[onglet] || !Object.hasOwn(GESTES[onglet], geste) || (['autoriser', 'plafond'].includes(geste) && !relais)) throw new Refus(404, 'introuvable');
        const r = await GESTES[onglet][geste](f, moi);
        // Fait : un renvoi, pour qu'un rechargement ne refasse pas le geste. Un lien, lui, n'est montré que dans cette réponse.
        if (r.fait) return renvoyer(res, `/administration/${onglet}?fait=${r.fait}${r.sur ? `&sur=${encodeURIComponent(r.sur)}` : ''}`, {}, 303);
        return montrer(r);
      }
      const q = url.searchParams;
      const fait = Object.hasOwn(FAITS, q.get('fait') ?? '') ? q.get('fait') : null;
      const nom = q.get('sur') ? nomDe(onglet, q.get('sur')) : '';
      const avant = /^\d{1,12}$/.test(q.get('avant') ?? '') ? Number(q.get('avant')) : undefined;
      return montrer({ message: fait && nom !== undefined ? FAITS[fait](nom) : null, avant, vue: { retrait: q.get('retirer') ? retrait(q.get('retirer'), moi) : null, archiver: q.get('archiver'), avant } });
    },
  };
}
