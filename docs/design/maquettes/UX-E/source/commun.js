const stopper = (e) => { e.preventDefault(); e.stopPropagation(); e.nativeEvent?.stopImmediatePropagation?.(); };
const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', fatou: 'Fatou Exemple', oumar: 'Oumar Exemple' };
const DESC = 'Absence demandée par un agent pour une période.';
const SUITE = ' Un justificatif est demandé au-delà de trois jours.';
const CH = {
  justif: ['Ajout de l\'attribut « Justificatif » à « Demande de congé » : fichier.', 'Suppression de l\'attribut « Justificatif » de « Demande de congé ».'],
  ecran: ['Écran « Demande de congé » : ajout du champ « Justificatif ».', 'Écran « Demande de congé » : retrait du champ « Justificatif ».'],
  seuil: ['Paramètre « Jours ouvrés au-delà desquels la DRH valide » : valeur par défaut, 10 → 8.', 'Paramètre « Jours ouvrés au-delà desquels la DRH valide » : valeur par défaut, 8 → 10.'],
  desc: ['Description de « Demande de congé » modifiée.', 'Description de « Demande de congé » remise à son ancien texte.'],
  exc: ['Ajout de la valeur « Congé exceptionnel » à la liste « Type de congé ».', 'Retrait de la valeur « Congé exceptionnel » de la liste « Type de congé ».'],
  motif: ['Le motif devient obligatoire pour un congé exceptionnel.', 'Le motif n\'est plus obligatoire pour un congé exceptionnel.'],
  demandeur: ['Ajout du rôle « Demandeur ».', 'Suppression du rôle « Demandeur ».'],
  formulaire: ['Ajout de l\'écran « Demande », lié à un objet qui n\'existe pas encore.', 'Suppression de l\'écran « Demande ».'],
  registre: ['Contenu copié du modèle de départ « Registre à tenir » : un objet géré, deux écrans, un rôle.', 'Retrait du contenu copié du modèle de départ.'],
  modele: ['Contenu copié du modèle de départ « Demande à valider » : un objet géré, un cycle de vie, deux écrans, deux rôles.', 'Retrait du contenu copié du modèle de départ.'],
  importe: ['Contenu importé : 2 objets gérés, un cycle de vie, 4 écrans, 2 rôles.', 'Retrait du contenu importé.'],
  site: ['Ajout de l\'objet géré « Site ».', 'Suppression de l\'objet géré « Site ».'],
  etage: ['Ajout de l\'attribut « Étage » à « Salle » : texte.', 'Suppression de l\'attribut « Étage » de « Salle ».'],
  ecranSalle: ['Écran « Salle » : ajout du champ « Étage ».', 'Écran « Salle » : retrait du champ « Étage ».'],
};
const M0 = {
  main: 'awa', depuis: '10 h 12', evt: null, attente: null, desc: DESC, mains: {}, assistant: true, nouveau: null, annonce: null, demandes: {}, autrePersonne: {},
  brouillons: { conges: { n: 4, par: ['awa'], ch: ['justif', 'ecran', 'seuil', 'desc'] }, formulaires: { n: 2, par: ['awa'], ch: ['demandeur', 'formulaire'] } },
  versions: {
    conges: [{ id: 'c1', date: '03/12/2026', heure: '16 h 20', par: 'moussa', phrase: 'Première version', ch: [] }, { id: 'c2', date: '18/12/2026', heure: '11 h 05', par: 'moussa', phrase: 'Ajoute le congé exceptionnel', ch: ['exc', 'motif'] }],
    formulaires: [], salles: [{ id: 's1', date: '02/12/2026', heure: '09 h 40', par: 'moussa', phrase: 'Première version', ch: [] }],
    achats: [{ id: 'a1', date: '27/11/2026', heure: '15 h 10', par: 'moussa', phrase: 'Première version', ch: [] }],
  },
  membres: { conges: { moussa: 'Responsable', awa: 'Concepteur', fatou: 'Lecteur' }, formulaires: { moussa: 'Responsable', awa: 'Concepteur' }, salles: { moussa: 'Responsable', awa: 'Lecteur' }, achats: { moussa: 'Responsable', awa: 'Lecteur' } },
  aide: { conges: ['awa'], formulaires: ['awa'] },
};
const TITRES = { conges: 'Gestion des congés', formulaires: 'Formulaires internes', salles: 'Réservation de salles', achats: 'Suivi des achats' };
const nomDe = (m, id) => (id === 'nouveau' && m.nouveau ? m.nouveau.nom : TITRES[id]);
const droitDe = (m, id, qui) => (m.membres[id] ?? {})[qui] ?? null;
const mainDe = (m, id) => (id === 'conges' ? m.main : m.mains[id] ?? null);
const poserMain = (m, id, qui, h) => (id === 'conges' ? { main: qui, depuis: h ?? m.depuis, evt: null } : { mains: { ...m.mains, [id]: qui }, heures: { ...m.heures, [id]: h } });
const inverse = (c) => (c[0] === '-' ? c.slice(1) : '-' + c);
const phraseDe = (c) => (c[0] === '-' ? CH[c.slice(1)][1] : CH[c][0]);
const net = (l) => { const s = []; for (const c of l) { const i = s.lastIndexOf(inverse(c)); if (i >= 0) s.splice(i, 1); else if (!s.includes(c)) s.push(c); } return s; };
const contenu = (m, id) => net([...m.versions[id].flatMap((v) => v.ch), ...(m.brouillons[id]?.ch ?? [])]);
const enEchec = (m, id) => contenu(m, id).includes('seuil');
const enErreur = (m, id) => contenu(m, id).includes('formulaire');
const derniere = (m, id) => m.versions[id][m.versions[id].length - 1] ?? null;
const etapes = (n) => n + (n > 1 ? ' étapes' : ' étape');
const brouillonDe = (m, id) => { const b = m.brouillons[id]; return !b ? null : b.repris ? 'Brouillon repris du ' + b.repris : !m.versions[id].length ? 'Premier brouillon' : 'Brouillon, ' + etapes(b.n); };
const sans = (o, k) => { const n = { ...o }; delete n[k]; return n; };
const SCENARIO = 'Au-delà de 10 jours ouvrés, la DRH valide après le chef de service';
function compte(c, moi, theme) {
  const f = () => c.setState((s) => ({ compte: !s.compte }));
  return { initiales: moi[0].toUpperCase() + 'E', personneNom: NOMS[moi], compteNom: 'Compte de ' + NOMS[moi], compteOuvert: !!c.state.compte, basculerCompte: f, echapCompte: (e) => { if (e.key === 'Escape' && c.state.compte) { stopper(e); f(); } },
    estAdmin: moi === 'oumar', versAdmin: () => { c.setState({ compte: false }); if (c.props.onAdmin) c.props.onAdmin(); }, versMotDePasse: () => { c.setState({ compte: false }); if (c.props.onMotDePasse) c.props.onMotDePasse(); }, sortir: () => { c.setState({ compte: false }); if (c.props.onSortir) c.props.onSortir(); },
    autreTheme: theme === 'sombre' ? 'Passer au thème clair' : 'Passer au thème sombre', changerTheme: () => { const t = theme === 'sombre' ? 'clair' : 'sombre'; if (c.props.onTheme) c.props.onTheme(t); c.setState({ theme: t, compte: false }); } };
}
function mesurer(c) { const m = () => { const l = c.racine ? c.racine.offsetWidth : 0; if (l && l !== c.state.l) c.setState({ l }); }; m(); if (window.ResizeObserver && c.racine) { c.ro = new ResizeObserver(m); c.ro.observe(c.racine); } }
const deQui = (q) => (/^[AEIOUYH]/i.test(NOMS[q]) ? 'd\'' : 'de ') + NOMS[q];
