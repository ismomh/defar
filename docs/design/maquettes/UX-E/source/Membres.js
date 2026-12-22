class Component extends DCLogic {
  constructor(props) { super(props); this.state = { retrait: props.retrait ?? null, neuf: '', droitNeuf: 'Lecteur', manque: false, message: '' }; this.refConfirmer = (n) => { this.co = n; }; }
  componentDidUpdate() { if (this.viser === 'origine') { this.origine?.isConnected && this.origine.focus(); } else if (this.viser && this.co) { this.origine = document.activeElement; this.co.focus(); } this.viser = null; }
  renderVals() {
    const p = this.props, s = this.state, m = p.monde ?? M0, id = p.projet ?? 'conges', moi = p.personne ?? 'moussa', M = m.membres[id], archive = id === 'achats', gere = M[moi] === 'Responsable' && !archive;
    const resp = Object.keys(M).filter((q) => M[q] === 'Responsable'), aide = m.aide[id] ?? [], poser = (x, message) => { if (p.onMonde) p.onMonde({ ...m, ...x }); this.setState({ message, retrait: null, manque: false }); };
    const r = s.retrait, admises = ['awa', 'moussa', 'fatou', 'oumar'].filter((q) => !M[q]);
    return {
      theme: p.theme ?? 'clair', seul: p.monde ? '' : 'padding: 32px; background: var(--bg); min-height: 100vh',
      gere, lit: !gere, aideVisible: m.assistant, droits: ['Lecteur', 'Concepteur', 'Responsable'], message: s.message,
      membres: Object.keys(M).map((q) => ({ nom: NOMS[q], initiales: q[0].toUpperCase() + 'E', vous: q === moi, droit: M[q], nomDroit: 'Droit ' + deQui(q), nomRetrait: 'Retirer ' + NOMS[q], dernier: M[q] === 'Responsable' && resp.length === 1, aide: aide.includes(q), aideMot: aide.includes(q) ? 'Peut l\'utiliser' : 'Non autorisé',
        changer: (e) => { const d = e.target.value; poser({ membres: { ...m.membres, [id]: { ...M, [q]: d } }, ...(d === 'Lecteur' && mainDe(m, id) === q ? poserMain(m, id, null) : {}) }, NOMS[q] + ' a maintenant le droit ' + d + '.'); },
        basculerAide: () => poser({ aide: { ...m.aide, [id]: aide.includes(q) ? aide.filter((y) => y !== q) : [...aide, q] } }, NOMS[q] + (aide.includes(q) ? ' ne peut plus utiliser' : ' peut utiliser') + ' l\'assistant dans ce projet.'),
        retirer: () => { this.viser = true; this.setState({ retrait: q, message: '' }); } })),
      dernier: gere && resp.length === 1 ? NOMS[resp[0]] + ' est seul responsable : donnez ce droit à une autre personne avant de changer le sien ou de l\'enlever du projet.' : null,
      retrait: r && M[r] ? { nom: NOMS[r], texte: 'Son accès s\'arrête tout de suite. ' + (m.brouillons[id]?.par.includes(r) ? 'Son travail reste dans le brouillon, à son nom' + (mainDe(m, id) === r ? ', et la main se libère' : '') + '.' : 'Ses actes passés restent dans l\'historique.'), confirmer: () => poser({ membres: { ...m.membres, [id]: sans(M, r) }, aide: { ...m.aide, [id]: aide.filter((y) => y !== r) }, ...(mainDe(m, id) === r ? poserMain(m, id, null) : {}) }, NOMS[r] + ' ne fait plus partie du projet.') } : null,
      annuler: () => { this.viser = 'origine'; this.setState({ retrait: null }); }, refConfirmer: this.refConfirmer, clavier: (e) => { if (e.key === 'Escape' && r) { stopper(e); this.viser = 'origine'; this.setState({ retrait: null }); } },
      ajoutables: admises.length ? admises.map((q) => ({ id: q, nom: NOMS[q] })) : null, aAjouter: s.neuf, droitNeuf: s.droitNeuf, manque: s.manque, choisirPersonne: (e) => this.setState({ neuf: e.target.value, manque: false }), choisirDroit: (e) => this.setState({ droitNeuf: e.target.value }),
      ajouter: () => { if (!s.neuf) { this.setState({ manque: true }); return; } poser({ membres: { ...m.membres, [id]: { ...M, [s.neuf]: s.droitNeuf } } }, NOMS[s.neuf] + ' fait partie du projet, avec le droit ' + s.droitNeuf + '.'); this.setState({ neuf: '', droitNeuf: 'Lecteur' }); },
      regle: !!m.autrePersonne[id], basculerRegle: () => poser({ autrePersonne: { ...m.autrePersonne, [id]: !m.autrePersonne[id] } }, m.autrePersonne[id] ? 'La règle de publication est levée.' : 'Une autre personne devra publier.'),
    };
  }
}
