class Component extends DCLogic {
  constructor(props) { super(props); this.state = { vue: 'entree', etatEntree: 'connexion', projet: null, page: 'accueil', cible: null, personne: 'awa', monde: M0, theme: props.theme ?? 'clair', organisation: false, avant: null }; }
  componentWillUnmount() { clearTimeout(this.t); }
  renderVals() {
    const s = this.state, m = s.monde, ev = [], id = s.projet, membre = id && droitDe(m, id, s.personne), b = m.brouillons[id];
    const jouer = (nom, x) => ev.push({ nom, jouer: () => this.setState({ monde: { ...m, ...x } }) });
    if (s.vue === 'projet' && membre) {
      if (id === 'conges' && b && !b.repris) {
        if (m.main === 'awa') { jouer('Moussa reprend la main pendant une saisie', { main: 'moussa', depuis: '10 h 46', evt: 'reprise', attente: m.desc.endsWith(SUITE) ? m.desc + ' Il est joint à la demande.' : m.desc + SUITE }); jouer('Awa rend la main', { main: null, evt: 'rendue' }); }
        if (m.main === 'moussa') jouer('Moussa rend la main', { main: null, evt: 'libreApres' });
      }
      if (id === 'nouveau' && !contenu(m, id).includes('site')) jouer('Ajouter un objet au brouillon', { annonce: null, mains: { ...m.mains, nouveau: s.personne }, heures: { ...m.heures, nouveau: '10 h 53' }, demandes: sans(m.demandes, id), brouillons: { ...m.brouillons, nouveau: b ? { ...b, n: b.n + 1, ch: net([...b.ch, 'site']) } : { n: 1, par: [s.personne], ch: ['site'] } } });
    }
    if (s.vue === 'entree' && s.etatEntree !== 'changer') {
      const etat = (nom, x) => { if (s.etatEntree !== x) ev.push({ nom, jouer: () => this.setState({ etatEntree: x }) }); };
      etat('Connexion', 'connexion'); etat('Mauvais mot de passe', 'incorrect'); etat('Trop d\'essais', 'attente'); etat('Ouvrir un lien', 'invitation'); etat('Lien expiré', 'lienExpire');
      ev.push({ nom: s.organisation ? 'Sans le compte de l\'organisation' : 'Avec le compte de l\'organisation', jouer: () => this.setState({ organisation: !s.organisation }) });
    }
    if (s.vue !== 'entree') ev.push({ nom: 'Recommencer', jouer: () => { clearTimeout(this.t); this.setState({ vue: 'entree', etatEntree: 'connexion', projet: null, page: 'accueil', personne: 'awa', monde: M0 }); } });
    const aller = (x) => () => this.setState({ vue: x });
    const ouvrir = (x, page) => { clearTimeout(this.t); this.setState({ vue: 'ouverture', projet: x, page: page ?? (x === 'conges' && s.personne === 'awa' && s.vue === 'accueil' ? 'objets' : 'accueil') }); this.t = setTimeout(() => this.setState((y) => (y.vue === 'ouverture' ? { vue: 'projet' } : {})), 900); };
    return {
      theme: s.theme, haut: 'calc(100vh - 53px)', personne: s.personne, projet: id, page: s.page, monde: m, cible: s.cible, nomProjet: id ? nomDe(m, id) : '', etatEntree: s.etatEntree,
      surEntree: s.vue === 'entree', surAccueil: s.vue === 'accueil', surCreation: s.vue === 'creation', surEssai: s.vue === 'essai', surAdmin: s.vue === 'admin', surProjet: s.vue === 'projet' && !!membre, surEtat: s.vue === 'ouverture' || (s.vue === 'projet' && !membre), etat: s.vue === 'ouverture' ? 'ouverture' : 'introuvable',
      personnes: [['awa', 'Awa'], ['moussa', 'Moussa'], ['fatou', 'Fatou'], ['oumar', 'Oumar']].map(([q, nom]) => ({ nom, on: s.personne === q, choisir: () => this.setState({ personne: q, ...(['admin', 'creation', 'essai'].includes(s.vue) ? { vue: 'accueil' } : {}) }) })),
      evenements: ev, entrer: aller('accueil'), organisation: s.organisation, rempli: true, motDePasse: () => this.setState({ vue: 'entree', etatEntree: 'changer', avant: s.vue }), retour: () => this.setState({ vue: s.avant ?? 'accueil', etatEntree: 'connexion' }), sortir: () => this.setState({ vue: 'entree', etatEntree: 'connexion', projet: null }), admin: aller('admin'), essayer: aller('essai'), finEssai: aller('projet'),
      ouvrir: (x) => ouvrir(x), accueil: () => this.setState({ vue: 'accueil', projet: null }), nouveau: () => this.setState({ vue: 'creation', cible: null }), importer: (x) => this.setState({ vue: 'creation', cible: x }), quitterCreation: () => (s.cible ? this.setState({ vue: 'projet', page: 'versions' }) : this.setState({ vue: 'accueil' })),
      creer: ({ nom, depart, contenu: ch }) => { this.setState({ monde: { ...m, annonce: null, nouveau: { nom, depart }, mains: { ...m.mains, nouveau: s.personne }, heures: { ...m.heures, nouveau: '10 h 50' }, versions: { ...m.versions, nouveau: [] }, membres: { ...m.membres, nouveau: { [s.personne]: 'Responsable' } }, brouillons: { ...m.brouillons, nouveau: { n: 1, par: [s.personne], ch } } } }); ouvrir('nouveau', 'accueil'); },
      importe: (x, ch) => this.setState({ vue: 'projet', projet: x, page: 'brouillon', monde: { ...m, ...poserMain(m, x, s.personne, '10 h 50'), brouillons: { ...m.brouillons, [x]: { n: ch.length, par: [s.personne], ch } }, annonce: { titre: 'Contenu importé dans un brouillon', texte: 'Le projet n\'a pas changé. Relisez, essayez, puis publiez.' } } }),
      retenirPage: (x) => this.setState({ page: x }), changerMonde: (x) => this.setState({ monde: x }), changerTheme: (t) => this.setState({ theme: t }),
    };
  }
}
