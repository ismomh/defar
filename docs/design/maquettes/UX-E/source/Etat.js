class Component extends DCLogic {
  constructor(props) { super(props); this.state = { compte: false, theme: null }; }
  renderVals() {
    const p = this.props, theme = this.state.theme ?? p.theme ?? 'clair', e = p.etat ?? 'introuvable', nom = p.nom ?? 'Gestion des congés';
    return { theme, hauteur: p.hauteur ?? '100vh', squelette: e === 'chargement', lignes: ['0', '1px solid var(--hair)', '1px solid var(--hair)'], occupe: e === 'ouverture', versAccueil: () => p.onAccueil && p.onAccueil(),
      message: { ouverture: { titre: nom, texte: 'Le projet s\'ouvre.' },
        introuvable: { titre: 'Projet introuvable', texte: 'Ce projet n\'existe pas, ou vous n\'en êtes pas membre.', detail: 'Si on vous a envoyé ce lien, demandez à la personne de vous ajouter au projet.', bouton: 'Aller à mes projets' },
        indisponible: { titre: 'Le studio est indisponible', texte: 'Vos saisies enregistrées sont gardées. Vous les retrouverez au retour du service.', detail: 'Cette page réessaie toutes les 10 secondes.', bouton: 'Réessayer maintenant' },
        limite: { titre: 'Trop de projets sont ouverts en ce moment', texte: 'Le studio garde 20 projets ouverts à la fois, et cette limite est atteinte. ' + nom + ' et son brouillon sont intacts.', detail: 'Une place se libère dès qu\'un projet reste 30 minutes sans activité. Réessayez dans quelques minutes.', bouton: 'Retourner à mes projets' } }[e] ?? null,
      ...compte(this, p.personne ?? 'awa', theme) };
  }
}
