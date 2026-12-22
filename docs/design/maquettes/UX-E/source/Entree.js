class Component extends DCLogic {
  renderVals() {
    const p = this.props, e = {
      connexion: { titre: 'Se connecter', texte: 'Retrouvez vos projets d\'application, depuis n\'importe quel poste.', bouton: 'Continuer avec mon organisation' },
      refuse: { titre: 'Votre compte n\'est pas encore admis', texte: 'Votre organisation vous a bien reconnu, sous le nom Fatou Exemple, mais le studio ne vous est pas ouvert.', detail: 'Demandez l\'accès à l\'administrateur du studio, puis revenez ici.', bouton: 'Utiliser un autre compte' },
      expiree: { titre: 'Votre session a expiré', texte: 'Votre brouillon est gardé, avec toutes vos saisies enregistrées.', detail: 'Après la connexion, vous reviendrez à Gestion des congés › Objets gérés › Demande de congé.', bouton: 'Se reconnecter' },
    }[p.etat ?? 'connexion'];
    return { theme: p.theme ?? 'clair', hauteur: p.hauteur ?? '100vh', detail: null, ...e, entrer: () => p.onEntrer && p.onEntrer() };
  }
}
