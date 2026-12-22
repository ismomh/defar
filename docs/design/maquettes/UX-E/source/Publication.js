class Component extends DCLogic {
  constructor(props) { super(props); this.state = { phrase: props.phrase ?? '', manque: !!props.manque, confirme: !!props.confirme }; this.refPhrase = (n) => { this.ph = n; }; this.refConfirmer = (n) => { this.co = n; }; this.refPublier = (n) => { this.pu = n; }; }
  componentDidUpdate() { const v = this.viser; this.viser = null; const n = { phrase: this.ph, confirmer: this.co, publier: this.pu }[v]; if (n) n.focus(); }
  renderVals() {
    const p = this.props, s = this.state, m = p.monde ?? M0, id = p.projet ?? 'conges', moi = p.personne ?? 'moussa', b = m.brouillons[id], v = derniere(m, id), droit = droitDe(m, id, moi), main = mainDe(m, id);
    const erreur = enErreur(m, id), echec = enEchec(m, id), responsable = droit === 'Responsable', demande = m.demandes[id];
    const tiers = responsable && m.autrePersonne[id] && b && b.par.includes(moi), demandeur = droit === 'Concepteur' || tiers, occupe = main && main !== moi;
    const ch = net(b?.ch ?? []).map(phraseDe), poser = (x) => p.onMonde && p.onMonde({ ...m, ...x }), aller = (x) => () => p.onAller && p.onAller(x);
    const demandeIci = demande && demandeur, phrase = s.phrase.trim();
    const blocage = !b ? null : demandeIci ? null : erreur ? { titre: 'La publication attend la correction de l\'erreur.', texte: 'Le brouillon est gardé tel quel ; rien ne presse.' } : droit === 'Lecteur' ? { titre: 'Votre droit sur ce projet est Lecteur.', texte: 'Un concepteur peut demander la publication, un responsable peut publier.' } : occupe ? { titre: NOMS[main] + ' modifie ce brouillon' + (id === 'conges' ? ' depuis ' + m.depuis : '') + '.', texte: responsable ? 'Attendez que la main soit rendue, ou reprenez-la depuis la barre du haut.' : 'Vous pourrez demander la publication quand la main sera libre.' } : null;
    return {
      theme: p.theme ?? 'clair', seul: p.monde ? '' : 'padding: 32px; background: var(--bg); min-height: 100vh',
      titre: demandeur ? 'Demander la publication' : 'Publier une version', sousTitre: nomDe(m, id) + (b ? ' · ' + brouillonDe(m, id) : ''), rien: !b, corps: !!b,
      titreChangements: v ? 'Ce qui change depuis la version du ' + v.date : 'Ce que contient cette première version', changements: ch, identique: !ch.length, identiqueTexte: v ? 'Aucune différence avec cette version.' : 'Le projet est encore vide. Vous pouvez publier, ou attendre d\'avoir décrit un premier objet.',
      controles: [
        erreur ? { nom: '1 erreur du modèle', classe: 'err', couleur: 'var(--removed)', icone: 'M12 4l9 16H3zM12 10v4M12 17h.01', texte: 'L\'écran « Demande » est lié à un objet qui n\'existe pas encore. Une erreur empêche de publier.', lien: 'Voir l\'erreur', aller: aller('anomalies') } : { nom: 'Modèle sans erreur', classe: 'fort', couleur: 'var(--added)', icone: 'M5 12.500l4.500 4.500L19 7.500', texte: 'Tout ce que décrit le modèle se tient.' },
        erreur ? { nom: 'Scénarios non joués', classe: 'fort', couleur: 'var(--ink2)', icone: 'M6 12h12', texte: 'Ils se jouent une fois le modèle sans erreur.' } : echec ? { nom: '1 scénario en échec', classe: 'chg', couleur: 'var(--changed)', icone: 'M12 4l9 16H3zM12 10v4M12 17h.01', texte: '« ' + SCENARIO + ' ». Il n\'empêche pas de publier, mais la version le portera.', lien: 'Voir le scénario', aller: aller('besoin') } : { nom: id === 'nouveau' || id === 'formulaires' ? 'Aucun scénario à jouer' : 'Tous les scénarios réussis', classe: 'fort', couleur: id === 'nouveau' || id === 'formulaires' ? 'var(--ink2)' : 'var(--added)', icone: id === 'nouveau' || id === 'formulaires' ? 'M6 12h12' : 'M5 12.500l4.500 4.500L19 7.500', texte: id === 'nouveau' || id === 'formulaires' ? 'Le projet n\'en a pas encore.' : 'L\'application fait ce que les scénarios attendent.' },
      ].map((x, i) => ({ ...x, filet: i ? '1px solid var(--hair)' : '0' })),
      blocage, demandee: demandeIci, phraseDemandee: demande?.phrase, retirerDemande: () => poser({ demandes: sans(m.demandes, id) }),
      formulaire: !blocage && !demandeIci, phrase: s.phrase || (this.touche ? '' : responsable && demande ? demande.phrase : ''), ecrire: (e) => { this.touche = true; this.setState({ phrase: e.target.value, manque: false, confirme: false }); },
      manque: s.manque, aideClasse: s.manque ? 'faute' : 'cap', aide: s.manque ? 'Écrivez une phrase : elle sert à retrouver la version plus tard.' : tiers ? 'Ce projet demande qu\'une personne qui n\'a pas modifié le brouillon le publie. Vous l\'avez modifié : un autre responsable publiera.' : demandeur ? 'Elle sera proposée au responsable, qui pourra la changer.' : demande ? 'Proposée par ' + NOMS[demande.par] + ', vous pouvez la changer.' : 'Exemple : « Ajoute le congé exceptionnel ».',
      bouton: demandeur ? 'Demander la publication' : 'Publier…', pasConfirme: !s.confirme, confirme: s.confirme && !demandeur, refPhrase: this.refPhrase, refConfirmer: this.refConfirmer, refPublier: this.refPublier,
      confTexte: 'Cette version devient la référence du projet' + (v ? ' ; celle du ' + v.date + ' reste dans la liste' : '') + '.' + (echec ? ' Elle portera la mention « 1 scénario en échec ».' : ''),
      demander: () => {
        const t = phrase || (!this.touche && responsable && demande ? demande.phrase : '');
        if (!t) { this.viser = 'phrase'; this.setState({ manque: true }); return; }
        if (demandeur) poser({ demandes: { ...m.demandes, [id]: { par: moi, phrase: t } }, ...(main === moi ? poserMain(m, id, null) : {}) });
        else { this.viser = 'confirmer'; this.setState({ confirme: true, phrase: t }); }
      },
      publier: () => { const t = phrase; poser({ ...poserMain(m, id, null), brouillons: sans(m.brouillons, id), demandes: sans(m.demandes, id), attente: null, versions: { ...m.versions, [id]: [...m.versions[id], { id: id[0] + (m.versions[id].length + 1), date: '22/12/2026', heure: '10 h ' + (52 + 3 * m.versions[id].filter((x) => x.date === '22/12/2026').length), par: moi, phrase: t, ch: b.ch, echec }] }, annonce: { titre: 'Version publiée', texte: '« ' + t + ' » est la version de référence du projet. Rien n\'a été mis en service.' } }); if (p.onAller) p.onAller('versions', true); },
      annuler: () => { this.viser = 'publier'; this.setState({ confirme: false }); }, revenir: aller('brouillon'),
      clavier: (e) => { if (e.key === 'Escape' && s.confirme) { stopper(e); this.viser = 'publier'; this.setState({ confirme: false }); } },
    };
  }
}
