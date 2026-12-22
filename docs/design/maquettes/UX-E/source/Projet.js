const NEUF = { ...M0, mains: { nouveau: 'awa' }, heures: { nouveau: '10 h 50' }, versions: { ...M0.versions, nouveau: [] }, membres: { ...M0.membres, nouveau: { awa: 'Responsable' } } };
const APRES = { ...M0, main: null, desc: DESC, brouillons: { formulaires: M0.brouillons.formulaires }, versions: { ...M0.versions, conges: [...M0.versions.conges, { id: 'c3', date: '22/12/2026', heure: '10 h 52', par: 'moussa', phrase: 'Demande un justificatif', ch: M0.brouillons.conges.ch, echec: true }] } };
const SITUATIONS = {
  calme: { ...M0, main: null }, demandee: { ...M0, main: null, demandes: { conges: { par: 'awa', phrase: 'Demande un justificatif' } } }, tiers: { ...M0, main: null, autrePersonne: { conges: true }, brouillons: { ...M0.brouillons, conges: { ...M0.brouillons.conges, par: ['awa', 'moussa'] } } },
  sansAssistant: { ...M0, assistant: false }, apres: APRES, publiee: { ...APRES, annonce: { titre: 'Version publiée', texte: '« Demande un justificatif » est la version de référence du projet. Rien n\'a été mis en service.' } },
  repartie: { ...APRES, main: 'moussa', depuis: '10 h 55', brouillons: { ...APRES.brouillons, conges: { n: 1, repris: '18/12/2026', par: ['moussa'], ch: ['-desc', '-seuil', '-ecran', '-justif'] } }, annonce: { titre: 'Brouillon ouvert', texte: 'Il reprend la version du 18/12/2026, « Ajoute le congé exceptionnel ». Vous avez la main ; les 3 versions publiées sont toujours là.' } },
  neufVide: { ...NEUF, nouveau: { nom: 'Demandes de matériel', depart: 'vide' }, brouillons: { ...M0.brouillons, nouveau: { n: 1, par: ['awa'], ch: [] } } },
  neufModele: { ...NEUF, nouveau: { nom: 'Demandes de matériel', depart: 'modele' }, brouillons: { ...M0.brouillons, nouveau: { n: 1, par: ['awa'], ch: ['modele'] } } },
  neufSansAssistant: { ...NEUF, assistant: false, nouveau: { nom: 'Demandes de matériel', depart: 'vide' }, brouillons: { ...M0.brouillons, nouveau: { n: 1, par: ['awa'], ch: [] } } },

  mienne: M0, autre: M0, confirmation: M0,
  libre: { ...M0, main: null, evt: 'rendue' },
  reprise: { ...M0, main: 'moussa', depuis: '10 h 46', evt: 'reprise', attente: DESC + SUITE },
  repriseEnregistree: { ...M0, main: 'moussa', depuis: '10 h 46', evt: 'reprise' },
  seance: M0, panne: { ...M0 },
  remettre: { ...M0, main: null, evt: 'libreApres', attente: DESC + SUITE },
};
const ICONES = { accueil: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', besoin: 'M10 6h10M10 12h10M10 18h10M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17', anomalies: 'M12 4l9 16H3zM12 10v4M12 17h.01', objets: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', cycles: 'M4 5h6v5H4zM14 14h6v5h-6zM7 10v3a3 3 0 0 0 3 3h4', ecrans: 'M3 5h18v12H3zM8 21h8M12 17v4', droits: 'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z', assistant: 'M4 5h16v11H9l-5 4z', propositions: 'M4 13l2.5-8h11l2.5 8v6H4zM4 13h5l1 2h4l1-2h5', versions: 'M12 4a8 8 0 1 1-7.4 5M4.500 4.500V9H9M12 8v4.500l3 2', membres: 'M9 11a3.500 3.500 0 1 0 0-7a3.500 3.500 0 0 0 0 7M3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M16 4.500a3.500 3.500 0 0 1 0 6.500M17.500 14.500c2.200.8 3.500 2.800 3.500 5.500', brouillon: 'M6 4v16M18 8v3a4 4 0 0 1-4 4H6M18 4v.01' };
const PROJETS = {
  conges: { nom: 'Gestion des congés', sous: 'Module Congés', n: { besoin: '22 à confirmer', anomalies: '0', objets: '3', cycles: '1', ecrans: '11', droits: '3'}, aTraiter: [{ nom: '22 hypothèses à confirmer', classe: 'fort', texte: 'À confirmer ou à rejeter.' }], synthese: [['3', 'Objets gérés', 'Jour férié, Solde de congé annuel, Demande de congé'], ['4', 'Fonctionnalités', 'Gérer les soldes, Saisir ses demandes, Tableau de bord des absences, Valider les demandes'], ['1', 'Cycle de vie', 'Cycle de vie d\'une demande de congé (5 états)'], ['3', 'Rôles applicatifs', 'Agent, Chef de service, DRH']] },
  formulaires: { nom: 'Formulaires internes', sous: 'Module Formulaires internes', n: { anomalies: '1', objets: '0', cycles: '0', ecrans: '0', droits: '1' }, aTraiter: [], synthese: [['0', 'Objet géré', '—'], ['0', 'Fonctionnalité', '—'], ['0', 'Cycle de vie', '—'], ['1', 'Rôle', 'Demandeur']] },
  achats: { nom: 'Suivi des achats', sous: 'Projet archivé', n: { anomalies: '0' }, aTraiter: [], synthese: [] },
  nouveau: { sous: '', n: {}, aTraiter: [], synthese: [] },
  salles: { nom: 'Réservation de salles', sous: 'Module Réservations', n: { anomalies: '0', objets: '3', cycles: '1', ecrans: '7', droits: '3' }, aTraiter: [], synthese: [['3', 'Objets gérés', 'Type de salle, Salle, Réservation'], ['3', 'Fonctionnalités', 'Gérer les salles, Réserver une salle, Valider une réservation'], ['1', 'Cycle de vie', 'Cycle de vie d\'une réservation'], ['3', 'Rôles applicatifs', 'Agent, Gestionnaire des salles, Directeur']] },
};
class Component extends DCLogic {
  constructor(props) {
    super(props); const sit = props.situation ?? 'mienne';
    this.state = { monde: SITUATIONS[sit] ?? M0, page: props.page ?? 'objets', ouvert: sit === 'confirmation' ? 'confirmation' : props.ouvert ?? '', l: 0, compte: false, theme: null, seance: !!props.seance, mdp: '', mdpFaute: props.seance === 2 ? 'Mot de passe incorrect.' : '', replie: null, brut: props.seance || props.panne === 'service' ? DESC + SUITE : null, enregistre: '', copie: false };
    this.refRacine = (n) => { this.racine = n; }; this.refBtnProjets = (n) => { this.bp = n; }; this.refBtnContexte = (n) => { this.bc = n; }; this.refListe = (n) => { this.li = n; }; this.refConfirmer = (n) => { this.cf = n; };
  }
  componentDidMount() { mesurer(this); }
  componentWillUnmount() { if (this.ro) this.ro.disconnect(); }
  componentDidUpdate(avant) {
    if (avant.projet !== this.props.projet || avant.personne !== this.props.personne) this.setState({ ouvert: '', compte: false, brut: null, enregistre: '', ...(avant.projet !== this.props.projet ? { page: this.props.page ?? 'accueil' } : {}) });
    if (this.viser) { const v = this.viser; this.viser = null; if (v === 'liste' && this.li) this.li.querySelector('button').focus(); if (v === 'confirmer' && this.cf) this.cf.focus(); if (v === 'contexte' && this.bc) this.bc.focus(); if (v === 'projets' && this.bp) this.bp.focus(); }
  }
  monde() { return this.props.monde ?? this.state.monde; }
  changer(m, suite) { const n = { ...this.monde(), ...m }; if (this.props.onMonde) this.props.onMonde(n); this.setState({ monde: n, enregistre: '', ...suite }); }
  etapes(m, id, b, v) {
    const h = ['09 h 50', '09 h 58', '10 h 21', '10 h 44', '10 h 47', '10 h 49'];
    const l = b.ch.map((c, i) => ({ n: b.repris ? 1 : i + 1, texte: phraseDe(c), qui: NOMS[b.par[Math.min(i, b.par.length - 1)]] + ', ' + (id === 'nouveau' || b.repris ? 'aujourd\'hui' : 'aujourd\'hui à ' + h[Math.min(i, 5)]) }));
    return b.repris ? [{ n: 1, titre: 'Étape 1 · contenu de la version du ' + b.repris, qui: NOMS[b.par[0]] + ', aujourd\'hui', lignes: l.length ? l.map((x) => x.texte) : ['Même contenu que la version de référence, pour l\'instant.'] }] : l.map((x) => ({ titre: 'Étape ' + x.n, qui: x.qui, lignes: [x.texte] })).reverse();
  }
  premiers(m, vers, lecteur) {
    const d = m.nouveau.depart, t = { vide: 'Le projet est vide. Voici dans quel ordre commencer ; rien n\'est obligatoire.', modele: 'Le contenu du modèle de départ est copié dans votre brouillon. Il est à vous : adaptez-le librement.', importe: 'Le contenu importé est dans votre brouillon. Relisez-le avant de publier une première version.' }[d];
    const l = d === 'vide' ? [['Écrire le besoin', 'Ce que l\'application doit permettre, en quelques phrases.', 'besoin'], ['Créer un premier objet géré', 'Ce que l\'on suit : une demande, un matériel, un dossier.', 'objets'], ['Créer un écran', 'Une liste ou une fiche, à partir de l\'objet.', 'ecrans']] : [['Relire les objets gérés', 'Renommez-les et ajustez leurs attributs.', 'objets'], ['Relire le cycle de vie', 'Les états, et qui valide.', 'cycles'], ['Relire les droits', 'Qui voit et fait quoi dans l\'application.', 'droits']];
    return { texte: t, liste: l.map(([nom, texte, page], i) => ({ nom, texte, filet: i ? '1px solid var(--hair)' : '0', aller: () => vers(page) })) };
  }
  renderVals() {
    const p = this.props, s = this.state, moi = p.personne ?? 'awa', id = p.projet ?? 'conges', P0 = PROJETS[id] ?? PROJETS.conges, m = this.monde(), archive = id === 'achats';
    const theme = s.theme ?? p.theme ?? 'clair', l = s.l || Number(p.largeur ?? 1440), large = l >= 1240, tel = l < 700, moyen = !large && !tel;
    const droit = droitDe(m, id, moi) ?? 'Lecteur', lecteur = droit === 'Lecteur' || archive;
    const b = m.brouillons[id], v = derniere(m, id), nE = b ? etapes(b.n) : '', erreur = enErreur(m, id), echec = enEchec(m, id), depuis = id === 'conges' ? m.depuis : m.heures?.[id] ?? '10 h 41';
    const P = { ...P0, nom: nomDe(m, id), quoi: b ? brouillonDe(m, id) : 'Version du ' + v?.date, court: b ? 'Brouillon' : 'Version du ' + v?.date, origine: b ? (b.repris ? 'Il reprend le contenu de la version du ' + b.repris + '.' : v ? 'Il part de la version du ' + v.date + ', « ' + v.phrase + ' », par ' + NOMS[v.par] + '.' : 'Ce projet n\'a encore jamais été publié.') : '« ' + v?.phrase + ' ». Aucun brouillon en cours.', etat: erreur ? '1 erreur' : echec ? '1 scénario en échec' : 'Modèle valide', etatClasse: erreur ? 'err' : echec ? 'chg' : '', point: erreur ? 'var(--removed)' : echec ? 'var(--changed)' : 'var(--ok)', etatDetail: erreur ? '1 erreur du modèle' : echec ? 'Modèle sans erreur, 1 scénario en échec' : 'Modèle valide', n: { ...P0.n, brouillon: b && !b.repris && v ? nE : '' } };
    const main = archive ? null : mainDe(m, id), autre = main && main !== moi, prenoms = { awa: 'Awa', moussa: 'Moussa', fatou: 'Fatou', oumar: 'Oumar' }, jeModifie = main === moi;
    const page = s.page, deplie = s.replie === null ? l >= 1100 : !s.replie;
    const vers = (x, garder) => { this.setState({ page: x, ouvert: '' }); if (p.onPage) p.onPage(x); if (m.annonce && !garder) this.changer({ annonce: null }); }, aller = (x) => () => vers(x);
    const fermer = (v) => { this.viser = v; this.setState({ ouvert: '' }); };
    const prendre = () => { const avec = m.attente && moi === 'awa'; this.viser = 'contexte'; this.changer({ ...poserMain(m, id, moi, '10 h 47'), attente: null, desc: avec ? m.attente : m.desc }, { ouvert: '', brut: null, enregistre: avec ? 'Enregistré dans le brouillon : votre saisie gardée est remise dans « Description ».' : '' }); };
    const conges = id === 'conges', vide = id === 'nouveau' && m.nouveau?.depart === 'vide', libre = conges && !main && !lecteur;
    const avisLibre = libre && ((m.evt === 'rendue' && moi !== 'awa') || (m.evt === 'libreApres' && moi === 'awa') || (m.attente && moi === 'awa'));
    const avisReprise = conges && m.evt === 'reprise' && moi === 'awa' && autre, garde = moi === 'awa' ? m.attente : null;
    const pages = { accueil: '', besoin: 'Besoin', anomalies: 'Anomalies', objets: 'Objets gérés', cycles: 'Cycles de vie', ecrans: 'Écrans', droits: 'Droits', assistant: 'Assistant', propositions: 'Propositions', brouillon: 'Brouillon', versions: 'Versions', membres: 'Membres', publier: 'Publier' };
    const entree = (x) => { const nom = x === 'accueil' ? 'Vue d\'ensemble' : pages[x], n = P.n[x] ?? ''; return { nom, n, icone: ICONES[x], courant: page === x || (page === 'publier' && x === 'brouillon') ? 'page' : undefined, nomComplet: n ? nom + ', ' + n : nom, bulle: deplie ? undefined : nom, aller: aller(x) }; };
    const lien = archive ? 'Ce projet est archivé.' : lecteur ? 'Votre droit sur ce projet est Lecteur : vous lisez et vous essayez.' : '';
    const visibles = ['nouveau', 'conges', 'formulaires', 'salles'].filter((x) => (x !== 'nouveau' || m.nouveau) && droitDe(m, x, moi));
    return {
      theme, hauteur: p.hauteur ?? '100vh', refRacine: this.refRacine, refBtnProjets: this.refBtnProjets, refBtnContexte: this.refBtnContexte, refListe: this.refListe, refConfirmer: this.refConfirmer,
      large, pasTel: !tel, ecart: large ? '10px' : '6px', bord: tel ? '8px' : '16px', retrait: tel ? 1 : 0, rechercheLarge: large, rechercheIcone: moyen,
      nomProjet: P.nom, nomSelecteur: P.nom + ', changer de projet', filPage: large || page === 'autre' ? pages[page] : (['accueil', 'objets'].includes(page) ? '' : pages[page]),
      projetsOuverts: s.ouvert === 'projets', contexteOuvert: ['contexte', 'confirmation'].includes(s.ouvert), enPanneau: s.ouvert === 'contexte', enConfirmation: s.ouvert === 'confirmation', popEtroit: tel ? 'position: fixed; top: 58px; left: 8px; right: 8px; width: auto' : '',
      basculerProjets: () => { if (s.ouvert === 'projets') fermer('projets'); else { this.viser = 'liste'; this.setState({ ouvert: 'projets' }); } },
      basculerContexte: () => { if (s.ouvert) fermer('contexte'); else this.setState({ ouvert: 'contexte' }); },
      clavierProjets: (e) => { if (s.ouvert !== 'projets') return; if (e.key === 'Escape') { stopper(e); fermer('projets'); } if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && this.li) { e.preventDefault(); const b = [...this.li.querySelectorAll('button')], i = b.indexOf(document.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } },
      clavierContexte: (e) => { if (e.key === 'Escape' && s.ouvert) { stopper(e); fermer('contexte'); } },
      autresProjets: visibles.map((x) => ({ nom: nomDe(m, x), courant: x === id ? 'true' : undefined, sous: m.brouillons[x] ? 'Brouillon, ' + (mainDe(m, x) === moi ? 'vous modifiez' : mainDe(m, x) ? prenoms[mainDe(m, x)] + ' modifie' : 'personne ne modifie') : 'Version du ' + derniere(m, x)?.date, aller: () => { if (x === id || !p.onProjet) fermer('projets'); else p.onProjet(x); } })),
      versAccueil: () => { if (p.onAccueil) p.onAccueil(); else fermer('projets'); },
      quoi: P.quoi, quoiBarre: large ? P.quoi : P.court, origine: P.origine, aBrouillon: !!b, enModification: !archive, versBrouillon: aller('brouillon'),
      qui: jeModifie ? 'Vous modifiez' : autre ? prenoms[main] + ' modifie' + (large && l >= 1240 ? ' depuis ' + depuis : '') : archive ? 'Archivé' : lecteur && !b ? 'Lecture' : 'Personne ne modifie',
      nomContexte: P.quoi + '. ' + (jeModifie ? 'Vous modifiez' : autre ? prenoms[main] + ' Exemple modifie depuis ' + depuis : 'Personne ne modifie') + '. Voir le détail',
      jeModifie, initialesMain: autre ? prenoms[main][0] + 'E' : null,
      mainTitre: jeModifie ? 'Vous, depuis ' + depuis : autre ? prenoms[main] + ' Exemple, depuis ' + depuis : 'Personne pour l\'instant',
      mainTexte: jeModifie ? 'Les autres membres lisent et essaient pendant ce temps. La main se rend d\'elle-même après 30 minutes sans saisie.' : lecteur ? lien : autre ? (droit === 'Responsable' ? 'Dernière saisie à 10 h 44. En tant que responsable, vous pouvez reprendre la main.' : 'Vous lisez et vous essayez. Un avis vous le dira dès que la main se libérera.') : (b ? 'Votre première saisie prend la main.' : 'Votre première saisie ouvre un brouillon et prend la main.') + (b ? ' Vous pouvez aussi la prendre maintenant.' : ''),
      peutPrendre: !main && !lecteur && !!b, peutReprendre: !!autre && droit === 'Responsable',
      rendre: () => { this.viser = 'contexte'; this.changer({ ...poserMain(m, id, null), evt: 'rendue' }, { ouvert: '' }); }, prendre,
      demanderReprise: () => { this.viser = 'confirmer'; this.setState({ ouvert: 'confirmation' }); }, annulerReprise: () => fermer('contexte'),
      reprendre: () => { this.viser = 'contexte'; this.changer({ ...poserMain(m, id, moi, '10 h 46'), evt: 'reprise', demandes: sans(m.demandes, id) }, { ouvert: '' }); },
      etat: P.etat, etatClasse: P.etatClasse, etatPoint: P.point, etatDetail: P.etatDetail, versEtat: aller('accueil'),
      deplie, largeurMenu: deplie ? '216px' : '60px', nomRepli: deplie ? 'Replier le panneau' : 'Déplier le panneau', replier: () => this.setState({ replie: deplie }),
      menu: [{ nom: 'Projet', entrees: ['accueil', 'besoin', 'anomalies', 'membres'].map(entree) }, { nom: 'Modèle', entrees: ['objets', 'cycles', 'ecrans', 'droits'].map(entree) }, { nom: 'Travail', entrees: [...(m.assistant && (m.aide[id] ?? []).includes(moi) && !archive ? ['assistant'] : []), 'propositions', 'brouillon', 'versions'].map(entree) }],
      avisReprise, attente: garde, sansAttente: !garde, avisLibre, margeAvis: large ? '24px 40px' : '16px 24px',
      libreTitre: garde ? 'La main est libre' : 'Awa Exemple a rendu la main', libreTexte: garde ? 'Votre saisie gardée peut rejoindre le brouillon. Ce champ n\'a pas changé entre-temps.' : 'Le brouillon garde ses ' + nE + '. Vous pouvez continuer à partir de là.', libreBouton: garde ? 'Prendre la main et remettre ma saisie' : 'Prendre la main',
      copieNom: s.copie ? 'Texte copié' : 'Copier le texte', copier: () => { try { navigator.clipboard.writeText(garde).catch(() => {}); } catch (e) { /* presse-papiers refusé */ } this.setState({ copie: true }); },
      fondPage: page === 'objets' && conges ? 'var(--detail)' : 'var(--bg)', margePage: large ? '40px 48px 64px' : '28px 24px 48px', margeFiche: large ? '40px' : '24px', colonne: l >= 1240,
      pageEnsemble: page === 'accueil', pageObjets: page === 'objets' && conges, pageAutre: !['accueil', 'brouillon', 'publier', 'versions', 'membres'].includes(page) && !(page === 'objets' && conges), pageBrouillon: page === 'brouillon', pagePublier: page === 'publier', pageVersions: page === 'versions', pageMembres: page === 'membres', monde: m, projetId: id, personne: moi, largeurPage: l - (tel ? 0 : deplie ? 216 : 60), changerMonde: (x) => this.changer(x), allerPage: vers, importer: () => p.onImporter && p.onImporter(id), essayer: () => p.onEssayer && p.onEssayer(),
      pubConfirme: !!p.confirme, pubPhrase: p.phrase ?? '', pubManque: !!p.manque, verChoix: p.choix ?? null, memRetrait: p.retrait ?? null, nE,
      archive, panne: p.panne === 'service', saturation: p.panne === 'taille', seance: s.seance, identifiant: (p.personne ?? 'awa') + '@exemple.test', mdp: s.mdp ?? '', ecrireMdp: (e) => this.setState({ mdp: e.target.value, mdpFaute: '' }), mdpFaux: !!s.mdpFaute, mdpClasse: s.mdpFaute ? 'faute' : 'det', mdpAide: s.mdpFaute || 'Oublié ? Copiez votre saisie, puis demandez un lien à l\'administrateur du studio.',
      reconnecter: (e) => { e.preventDefault(); if (!s.mdp) return this.setState({ mdpFaute: 'Écrivez votre mot de passe.' }); this.setState({ seance: false, mdp: '', enregistre: 'Vous êtes reconnecté. Votre saisie est là où vous l\'aviez laissée.' }); },
      sansBrouillon: !b, avecBrouillon: !!b, etapesB: b ? this.etapes(m, id, b, v) : [], publierB: b && !lecteur ? (droit === 'Responsable' ? (m.demandes[id] ? 'Relire et publier' : 'Publier…') : m.demandes[id] ? 'Voir la demande' : 'Demander la publication…') : null, versPublier: aller('publier'), sousBrouillon: b ? P.quoi + ' · ' + (v ? 'part de la version du ' + (b.repris ?? v.date) : 'jamais publié') : 'Une copie de travail du projet, pour essayer des changements avant de les publier', demandeB: b && m.demandes[id] ? NOMS[m.demandes[id].par] + ' demande la publication : « ' + m.demandes[id].phrase + ' ».' : null, annonceB: m.annonce,
      demarrage: id === 'nouveau' && !v ? this.premiers(m, vers, lecteur) : null, montreSynthese: P.synthese.length > 0,
      sousTitre: id === 'nouveau' ? (v ? 'Version du ' + v.date : 'Nouveau projet, jamais publié') : id === 'formulaires' ? P.sous + (v ? '' : ' · jamais publié') : P.sous, rienATraiter: !(P.aTraiter.length || erreur || echec || (m.demandes[id] && droit === 'Responsable')), aTraiter: [...(m.demandes[id] && droit === 'Responsable' ? [{ nom: NOMS[m.demandes[id].par] + ' demande la publication', classe: 'fort', texte: '« ' + m.demandes[id].phrase + ' »', aller: aller('publier') }] : []), ...(erreur ? [{ nom: '1 erreur du modèle', classe: 'err', texte: 'À corriger avant de publier.', aller: aller('anomalies') }] : []), ...(echec ? [{ nom: '1 scénario en échec', classe: 'chg', texte: '« ' + SCENARIO + ' »', aller: aller('besoin') }] : []), ...P.aTraiter.map((x) => ({ ...x, aller: aller('besoin') }))], synthese: P.synthese.map(([n, nom, texte]) => ({ n, nom, texte })),
      boutonsSaisie: !lecteur, inactif: lecteur || !!autre,
      raison: lecteur ? { titre: b ? 'Vous lisez le brouillon.' : 'Vous lisez la version de référence.', texte: lien } : autre && !avisReprise ? { titre: prenoms[main] + ' Exemple modifie ce projet depuis ' + depuis + '.', texte: 'Les champs se rouvriront dès que la main sera libre.', geste: droit === 'Responsable' } : autre ? { titre: 'Lecture.', texte: 'Moussa Exemple modifie ce projet depuis ' + depuis + '.' } : null,
      enregistre: s.enregistre, texte: s.brut ?? m.desc,
      saisir: (e) => { const t = e.target.value; if (!main && !lecteur) this.changer({ ...poserMain(m, id, moi, '10 h 47') }, { brut: t }); else this.setState({ brut: t }); },
      enregistrer: () => { if (s.brut !== null && s.brut !== m.desc && jeModifie) this.changer({ desc: s.brut, demandes: sans(m.demandes, id), brouillons: { ...m.brouillons, [id]: b ? { ...b, n: b.ch.includes('desc') ? b.n : b.n + 1, par: b.par.includes(moi) ? b.par : [...b.par, moi], ch: net([...b.ch, 'desc']) } : { n: 1, par: [moi], ch: ['desc'] } } }, { brut: null, enregistre: 'Enregistré dans le brouillon : description de « Demande de congé » modifiée.' }); },
      ...compte(this, moi, theme),
    };
  }
}
