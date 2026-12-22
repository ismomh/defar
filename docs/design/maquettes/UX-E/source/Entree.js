class Component extends DCLogic {
  constructor(props) { super(props); this.state = this.depart(props); }
  depart(p) {
    const e = p.etat ?? 'connexion', faute = { incorrect: 'Identifiant ou mot de passe incorrect.', attente: 'Trop d\'essais. Vous pourrez réessayer à 10 h 53, dans 1 minute.', invitationFaute: 'Mot de passe refusé : 12 caractères au moins.', changerFaute: 'Le mot de passe actuel n\'est pas le bon.' }[e] ?? '';
    const base = { invitationFaute: 'invitation', changerFaute: 'changer', incorrect: 'connexion', attente: 'connexion' }[e] ?? e;
    return { etat: base, attente: e === 'attente', erreur: faute, v: { id: p.rempli || faute || e === 'expiree' ? (p.personne ?? 'awa') + '@exemple.test' : '', mdp: p.rempli && !faute ? 'une phrase fictive' : '', actuel: '', neuf: '', encore: '' } };
  }
  componentDidUpdate(avant) { if (avant.etat !== this.props.etat) this.setState(this.depart(this.props)); }
  renderVals() {
    const p = this.props, s = this.state, v = s.v, qui = p.personne ?? 'awa', id = qui + '@exemple.test';
    const entrer = () => p.onEntrer && p.onEntrer(), vers = (etat) => () => this.setState({ etat, erreur: '', attente: false, v: { ...v, mdp: '' } }), faute = (erreur) => this.setState({ erreur });
    const choix = () => (v.neuf.length < 12 ? faute('Mot de passe refusé : 12 caractères au moins.') : NOMS[qui].split(' ').concat(qui).some((m) => m.length > 3 && v.neuf.toLowerCase().includes(m.toLowerCase())) ? faute('Mot de passe refusé : il ne doit contenir ni votre nom ni votre identifiant.') : v.neuf !== v.encore ? faute('Les deux saisies sont différentes.') : true);
    const C = { id: ['Identifiant', 'text', 'username'], mdp: ['Mot de passe', 'password', 'current-password'], actuel: ['Mot de passe actuel', 'password', 'current-password'], neuf: [s.etat === 'changer' ? 'Nouveau mot de passe' : 'Mot de passe', 'password', 'new-password', '12 caractères au moins. Une phrase de quelques mots convient bien. N\'y mettez pas votre nom.'], encore: ['Le même, une deuxième fois', 'password', 'new-password'] };
    const connecter = () => (v.id.trim() && v.mdp ? entrer() : faute('Écrivez votre identifiant et votre mot de passe.'));
    const orga = p.organisation ? { nom: 'Continuer avec le compte de l\'organisation', faire: entrer } : null, oubli = 'Mot de passe oublié, ou pas encore de compte ? Demandez un lien à l\'administrateur du studio.';
    const e = {
      connexion: { titre: 'Se connecter', champs: ['id', 'mdp'], bouton: 'Se connecter', envoi: connecter, suite: orga, aide: oubli },
      expiree: { titre: 'Votre session a expiré', texte: 'Votre brouillon est gardé, avec toutes vos saisies enregistrées.', detail: 'Après la connexion, vous reviendrez à Gestion des congés › Objets gérés › Demande de congé.', champs: ['id', 'mdp'], bouton: 'Se reconnecter', envoi: connecter, suite: orga, aide: oubli },
      invitation: { titre: 'Choisissez votre mot de passe', texte: 'Bonjour ' + NOMS[qui] + '. Votre identifiant est ' + id + '.', champs: ['neuf', 'encore'], bouton: 'Enregistrer et entrer', envoi: () => choix() === true && entrer() },
      lienExpire: { titre: 'Ce lien ne sert plus', texte: 'Il a déjà servi, a été remplacé, ou date de plus de sept jours.', detail: 'Si vous avez déjà choisi votre mot de passe, connectez-vous. Sinon, demandez un nouveau lien à l\'administrateur du studio.', suite: { nom: 'Se connecter', faire: vers('connexion') } },
      changer: { titre: 'Changer mon mot de passe', texte: 'Vos sessions ouvertes ailleurs se fermeront. Celle-ci continue.', champs: ['actuel', 'neuf', 'encore'], bouton: 'Changer le mot de passe', envoi: () => (!v.actuel ? faute('Écrivez votre mot de passe actuel.') : choix() === true && vers('change')()), suite: { nom: 'Annuler', faire: () => p.onRetour && p.onRetour() }, aide: 'Mot de passe actuel oublié ? Demandez un lien à l\'administrateur du studio.' },
      change: { titre: 'Votre mot de passe est changé', texte: 'Il vaut dès la prochaine connexion. Vos autres sessions sont fermées.', suite: { nom: 'Revenir au studio', faire: () => p.onRetour && p.onRetour() } },
      refuse: { titre: 'Votre compte n\'est pas encore admis', texte: 'Votre organisation vous a bien reconnu, sous le nom Fatou Exemple, mais le studio ne vous est pas ouvert.', detail: 'Demandez l\'accès à l\'administrateur du studio, puis revenez ici.', suite: { nom: 'Revenir à la connexion', faire: vers('connexion') } },
    }[s.etat];
    const vise = (k) => !!s.erreur && !s.attente && (/actuel/.test(s.erreur) ? k === 'actuel' : /deux saisies/.test(s.erreur) ? k === 'encore' : /refusé/.test(s.erreur) ? k === 'neuf' : k !== 'encore');
    return { theme: p.theme ?? 'clair', hauteur: p.hauteur ?? '100vh', titre: e.titre, texte: e.texte ?? null, detail: e.detail ?? null, bouton: e.bouton ?? '', suite: e.suite ?? null, aide: e.aide ?? null, erreur: s.erreur, bloque: s.attente, enFormulaire: !!e.champs,
      champs: (e.champs ?? []).map((k) => ({ id: 'en-' + k, idAide: 'en-aide-' + k, nom: C[k][0], type: C[k][1], auto: C[k][2], aide: C[k][3] ?? null, val: v[k], faux: vise(k), decrit: [vise(k) || s.attente ? 'en-erreur' : '', C[k][3] ? 'en-aide-' + k : ''].filter(Boolean).join(' ') || undefined, ecrire: (x) => { const t = x.target.value; this.setState((y) => ({ v: { ...y.v, [k]: t }, erreur: y.attente ? y.erreur : '' })); } })),
      envoyer: (x) => { x.preventDefault(); if (!s.attente) e.envoi(); } };
  }
}
