class Component extends DCLogic {
  constructor(props) { super(props); this.state = { choix: props.choix ?? null, avec: null, confirme: !!props.confirme, exporte: '' }; this.refConfirmer = (n) => { this.co = n; }; this.refRepartir = (n) => { this.re = n; }; }
  componentDidUpdate() { const v = this.viser; this.viser = null; const n = { confirmer: this.co, repartir: this.re }[v]; if (n) n.focus(); }
  renderVals() {
    const p = this.props, s = this.state, m = p.monde ?? M0, id = p.projet ?? 'conges', moi = p.personne ?? 'moussa', droit = droitDe(m, id, moi), b = m.brouillons[id], l = m.versions[id], archive = id === 'achats';
    const iv = Math.max(0, s.choix ? l.findIndex((x) => x.id === s.choix) : l.length - 1), v = l[iv], main = mainDe(m, id), occupe = main && main !== moi, poser = (x) => p.onMonde && p.onMonde({ ...m, ...x });
    const jusqua = (i) => net(l.slice(0, i + 1).flatMap((x) => x.ch)), diff = (de, vers) => net([...[...de].reverse().map(inverse), ...vers]);
    const options = v ? [...l.map((x, i) => ({ id: x.id, i, nom: 'la version du ' + x.date + (l.filter((y) => y.date === x.date).length > 1 ? ' à ' + x.heure : '') })).filter((x) => x.i !== iv), ...(b ? [{ id: 'brouillon', nom: 'le brouillon en cours' }] : [])] : [];
    const avec = options.find((o) => o.id === s.avec) ?? options.find((o) => o.i === iv - 1) ?? options[0], d = !v || !avec ? [] : diff(avec.id === 'brouillon' ? contenu(m, id) : jusqua(avec.i), jusqua(iv));
    const responsable = droit === 'Responsable';
    return {
      theme: p.theme ?? 'clair', seul: p.monde ? '' : 'padding: 32px; background: var(--bg); min-height: 100vh',
      annonce: m.annonce, enCours: b ? brouillonDe(m, id) : null, versBrouillon: () => p.onAller && p.onAller('brouillon'), aucune: !l.length, colonnes: Number(p.largeur ?? 1200) < 1000 ? '1fr' : '320px minmax(0, 1fr)',
      versions: l.map((x, i) => ({ ...x, par: NOMS[x.par], reference: i === l.length - 1, courante: i === iv ? 'true' : undefined, choisir: () => this.setState({ choix: x.id, avec: null, confirme: false, exporte: '' }) })).reverse(),
      choisie: v && { ...v, par: NOMS[v.par] }, peutImporter: responsable && !archive, importer: () => p.onImporter && p.onImporter(),
      peutRepartir: responsable && !archive, repartirInactif: !!b, raison: archive ? null : !responsable ? 'Repartir d\'une version ouvre un brouillon à partir d\'elle : c\'est réservé aux responsables du projet.' : b ? 'Un brouillon est en cours : publiez-le ou abandonnez-le avant de repartir d\'une version.' : null,
      demanderRepartir: () => { this.viser = 'confirmer'; this.setState({ confirme: true }); }, confirme: s.confirme && !b, annuler: () => { this.viser = 'repartir'; this.setState({ confirme: false }); }, refConfirmer: this.refConfirmer, refRepartir: this.refRepartir,
      repartir: () => { if (occupe) return; poser({ ...poserMain(m, id, moi, '10 h 55'), brouillons: { ...m.brouillons, [id]: { n: 1, repris: v.date, par: [moi], ch: diff(jusqua(l.length - 1), jusqua(iv)) } }, annonce: { titre: 'Brouillon ouvert', texte: 'Il reprend la version du ' + v.date + ', « ' + v.phrase + ' ». Vous avez la main ; les ' + l.length + ' versions publiées sont toujours là.'.replace('les 1 versions publiées sont', 'la version publiée est') } }); if (p.onAller) p.onAller('brouillon', true); },
      exporter: () => this.setState({ exporte: 'Fichier « ' + nomDe(m, id).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + v.date.split('/').reverse().join('-') + '.zip » préparé.' }), exporte: s.exporte,
      comparables: options.length ? options : null, avec: avec?.id ?? '', comparer: (e) => this.setState({ avec: e.target.value }), differences: d.map(phraseDe), sansDifference: !avec ? 'C\'est la seule version : rien à comparer pour l\'instant.' : !d.length ? 'Aucune différence.' : null,
      clavier: (e) => { if (e.key === 'Escape' && s.confirme) { stopper(e); this.viser = 'repartir'; this.setState({ confirme: false }); } },
    };
  }
}
