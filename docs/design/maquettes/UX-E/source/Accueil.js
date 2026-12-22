class Component extends DCLogic {
  constructor(props) { super(props); this.state = { q: '', filtre: 'tous', l: 0, compte: false, theme: null }; this.refRacine = (n) => { this.racine = n; }; }
  componentDidMount() { mesurer(this); }
  componentWillUnmount() { if (this.ro) this.ro.disconnect(); }
  donnees(moi, jeu, m) {
    const de = (p) => (p === moi ? 'par vous' : 'par ' + NOMS[p]);
    const l = ['nouveau', 'conges', 'formulaires', 'salles'].filter((id) => (id !== 'nouveau' || m.nouveau) && droitDe(m, id, moi)).map((id) => {
      const b = m.brouillons[id], v = derniere(m, id), qui = mainDe(m, id), err = enErreur(m, id), ech = enEchec(m, id), dem = m.demandes[id];
      return { id, nom: nomDe(m, id), droit: droitDe(m, id, moi), aBrouillon: !!b, brouillon: !b ? 'Aucun' : b.repris ? 'Repris du ' + b.repris : v ? etapes(b.n) : 'Premier brouillon', bClasse: b ? '' : 'det',
        bSous: !b ? '' : dem ? 'publication demandée par ' + NOMS[dem].split(' ')[0] : qui === moi ? 'vous modifiez' : qui ? NOMS[qui].split(' ')[0] + ' modifie' + (id === 'conges' ? ' depuis ' + m.depuis : '') : 'personne ne modifie',
        bCourt: b ? brouillonDe(m, id) + ', ' + de(b.par[0]) : 'Pas de brouillon', version: v ? v.date + ', ' + de(v.par) : 'Jamais publié', vClasse: v ? '' : 'det', vSous: v ? v.phrase : '', vCourte: v ? 'version du ' + v.date : 'jamais publié',
        etat: err ? '1 erreur du modèle' : ech ? '1 scénario en échec' : 'Rien', eClasse: err ? 'err' : ech ? 'chg' : 'det' };
    });
    if (jeu === 0) return [];
    if (jeu === 1) return l.slice(0, 1);
    if (jeu > 3) for (let i = l.length + 1; i <= jeu; i++) { const d = ((i * 7) % 28) + 1; l.push({ id: '', nom: 'Projet exemple ' + String(i).padStart(2, '0'), droit: ['Concepteur', 'Lecteur', 'Lecteur', 'Responsable'][i % 4], aBrouillon: i % 9 === 0, brouillon: i % 9 === 0 ? 'En cours' : 'Aucun', bClasse: i % 9 === 0 ? '' : 'det', bCourt: i % 9 === 0 ? 'Brouillon en cours' : 'Pas de brouillon', version: String(d).padStart(2, '0') + '/11/2026', vCourte: 'version du ' + String(d).padStart(2, '0') + '/11/2026', etat: i === 17 ? '1 erreur du modèle' : 'Rien', eClasse: i === 17 ? 'err' : 'det' }); }
    return l;
  }
  renderVals() {
    const p = this.props, s = this.state, moi = p.personne ?? 'awa', jeu = Number(p.jeu ?? 3), l = s.l || Number(p.largeur ?? 1440), etroit = l < 760;
    const theme = s.theme ?? p.theme ?? 'clair', norm = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const m = p.monde ?? M0;
    const tous = this.donnees(moi, jeu, m), unique = tous.length === 1, grand = tous.length > 10;
    let vus = tous.filter((x) => norm(x.nom).includes(norm(s.q.trim())));
    if (s.filtre === 'brouillon') vus = vus.filter((x) => x.aBrouillon);
    if (s.filtre === 'corriger') vus = vus.filter((x) => x.etat !== 'Rien');
    const ouvrir = (x) => () => x.id && p.onOuvrir && p.onOuvrir(x.id);
    const c = tous[0], main = c && mainDe(m, c.id), lecteur = c && c.droit === 'Lecteur', editeur = c && !lecteur && (main === moi || !main), b = c && m.brouillons[c.id], quoi = c && (b ? brouillonDe(m, c.id) : 'Version du ' + (derniere(m, c.id)?.date ?? ''));
    const n = tous.length;
    return {
      theme, hauteur: p.hauteur ?? '100vh', refRacine: this.refRacine, marge: etroit ? '24px 16px 48px' : '40px 48px 64px', cible: etroit ? '44px' : '32px', etire: etroit ? 1 : 0, largeurRecherche: etroit ? '100%' : '260px',
      vide: n === 0, pasVide: n > 0, unique, liste: n > 1,
      reprise: c && { titre: unique ? 'Votre projet' : 'Reprendre où vous en étiez', nom: c.nom, ou: moi === 'awa' && c.id === 'conges' ? 'Objets gérés › Demande de congé' : 'Vue d\'ensemble', detail: quoi + '. ' + (main === moi ? 'Vous avez la main.' : main ? NOMS[main] + ' modifie' + (c.id === 'conges' ? ' depuis ' + m.depuis : '') + ' : vous pouvez lire et essayer.' : 'Personne ne modifie.'), bouton: editeur ? 'Reprendre' : 'Ouvrir', nomBouton: (editeur ? 'Reprendre ' : 'Ouvrir ') + c.nom, ouvrir: ouvrir(c),
        faits: [{ nom: 'Mon droit', val: c.droit, sous: { Lecteur: 'lire et essayer', Concepteur: 'lire, essayer et modifier', Responsable: 'modifier, publier, gérer les membres' }[c.droit] ?? '' }, { nom: 'Brouillon', val: c.brouillon, sous: b ? (b.par[0] === moi ? 'par vous' : 'par ' + NOMS[b.par[0]]) : '' }, { nom: 'Dernière version', val: c.version, sous: c.vSous }, { nom: 'À corriger', val: c.etat, classe: c.eClasse, sous: '' }] },
      compte: vus.length === n ? n + ' projets' : vus.length + (vus.length > 1 ? ' projets' : ' projet') + ' sur ' + n,
      filtres: grand ? [['tous', 'Tous'], ['brouillon', 'Avec un brouillon'], ['corriger', 'À corriger']].map(([id, nom]) => ({ nom, on: s.filtre === id, choisir: () => this.setState({ filtre: id }) })) : null,
      recherche: s.q, chercher: (e) => this.setState({ q: e.target.value }), effacer: () => this.setState({ q: '', filtre: 'tous' }),
      rien: n > 1 && !vus.length, enTable: vus.length > 0 && !etroit, enCartes: vus.length > 0 && etroit, densite: grand ? 'serre' : '',
      projets: vus.map((x, i) => ({ ...x, bSous: grand ? '' : x.bSous, vSous: grand ? '' : x.vSous, brouillon: grand && x.brouillon === 'Aucun' ? '—' : x.brouillon, etat: grand && x.etat === 'Rien' ? '—' : x.etat, aCorriger: x.etat !== 'Rien', filet: i ? '1px solid var(--hair)' : '0', ouvrir: ouvrir(x) })),
      archives: !grand && n > 0 && !!droitDe(m, 'achats', moi), versArchive: () => p.onOuvrir && p.onOuvrir('achats'), nouveau: () => p.onNouveau && p.onNouveau(),
      ...compte(this, moi, theme),
    };
  }
}
