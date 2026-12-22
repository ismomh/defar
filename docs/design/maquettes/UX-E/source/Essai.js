class Component extends DCLogic {
  constructor(props) { super(props); this.state = { qui: 'awa', message: '', l: 0 }; this.refRacine = (n) => { this.racine = n; }; }
  componentDidMount() { mesurer(this); }
  componentWillUnmount() { if (this.ro) this.ro.disconnect(); }
  renderVals() {
    const p = this.props, s = this.state, m = p.monde ?? M0, id = p.projet ?? 'conges', tel = (s.l || Number(p.largeur ?? 1440)) < 700, v = derniere(m, id), ecran = id === 'conges';
    const D = { awa: ['Mes demandes de congé', [['Congé annuel', '08/02/2027 au 12/02/2027', 'Validée'], ['Congé annuel', '01/03/2027 au 05/03/2027', 'Refusée'], ['Congé exceptionnel', '25/01/2027 au 26/01/2027', 'Validée']]], moussa: ['Mes demandes de congé', [['Congé annuel', '18/01/2027 au 05/02/2027', 'Soumise']]] }[s.qui];
    return { theme: p.theme ?? 'clair', hauteur: p.hauteur ?? '100vh', refRacine: this.refRacine, bord: tel ? '16px' : '24px', cible: tel ? '44px' : '32px', ordre: tel ? 0 : 3, flexVoir: tel ? '1 0 100%' : '0 1 auto', nom: nomDe(m, id), quoi: m.brouillons[id] ? brouillonDe(m, id) : 'Version du ' + v?.date,
      qui: s.qui, personas: ecran ? [{ id: 'awa', nom: 'Awa Diop, agent' }, { id: 'moussa', nom: 'Moussa Fall, chef de service' }] : [{ id: 'awa', nom: 'Personne d\'essai' }], changer: (e) => this.setState({ qui: e.target.value, message: '' }), avecEcran: ecran, sansEcran: !ecran, titre: D[0], demandes: D[1].map(([nom, dates, etat]) => ({ nom, dates, etat })), message: s.message, remettre: () => this.setState({ message: 'Les données d\'essai sont revenues au départ.' }), quitter: () => p.onQuitter && p.onQuitter() };
  }
}
