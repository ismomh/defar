using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Moteur;
using NodaTime;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

/// <summary>Application gestion-salles sur PostgreSQL : une base pour la classe, l'essai remis en place à chaque test.</summary>
public sealed class GestionSalles : IDisposable
{
    public ApplicationDeTest App { get; } = new("gestion-salles", "defar_moteur_gestion_salles");
    public void Dispose() => App.Dispose();
}

/// <summary>
/// Moteur de données sur gestion-salles (docs/execution.md) : droits cumulés et cloisonnement, lecture, listes,
/// écritures et ordre des contrôles, validation groupée, valeurs par défaut, validation à blanc.
/// </summary>
public class MoteurGestionSallesTests : IClassFixture<GestionSalles>
{
    private const string Reservation = "reservations:Reservation";
    private const string Salle = "reservations:Salle";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;

    public MoteurGestionSallesTests(GestionSalles fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    private Session Awa => app.Persona("awa");
    private Session Fatou => app.Persona("fatou");
    private Session Mariama => app.Persona("mariama");
    private Session Ibrahima => app.Persona("ibrahima");

    // ------------------------------------------------------------------ droits et cloisonnement

    [Fact]
    public void Chaque_role_ne_voit_que_ce_que_son_filtre_montre()
    {
        Assert.Equal(["Point projet SI", "Atelier budget"], M.Lister(Awa, Reservation, new()).Affichages());
        Assert.Equal(["Formation sécurité incendie"], M.Lister(Mariama, Reservation, new()).Affichages());
        Assert.Equal(4, M.Lister(Fatou, Reservation, new()).Items().Count);
        // Directeur (lecture de tout) et demandeur (ses réservations) : les droits s'additionnent.
        var ibrahima = M.Lister(Ibrahima, Reservation, new()).Items();
        Assert.Equal(4, ibrahima.Count);
        Assert.Equal([true, false, false, false], ibrahima.Select(r => r["_display"] is "Comité de direction").ToList());
    }

    [Fact]
    public void Les_droits_d_un_enregistrement_viennent_des_roles_qui_le_voient()
    {
        // Ibrahima voit « Point projet SI » par son rôle de directeur (lecture seule) ; il ne peut pas le modifier.
        var point = M.Lire(Ibrahima, Reservation, app.Ref("point-projet"));
        Assert.Equal(false, point.O("_allowed")["update"]);
        Assert.Equal(false, point.O("_allowed")["delete"]);
        var refus = Refus(() => M.Modifier(Ibrahima, Reservation, app.Ref("point-projet"), J("""{ "objet": "x" }""")));
        Assert.Equal(403, refus.Statut);
        // Awa peut modifier son brouillon, pas sa réservation soumise (état non modifiable).
        Assert.Equal(true, M.Lire(Awa, Reservation, app.Ref("atelier-budget")).O("_allowed")["update"]);
        Assert.Equal(false, M.Lire(Awa, Reservation, app.Ref("point-projet")).O("_allowed")["update"]);
    }

    [Fact]
    public void Un_enregistrement_invisible_repond_comme_absent()
    {
        var refus = Refus(() => M.Lire(Mariama, Reservation, app.Ref("point-projet")));
        Assert.Equal((404, "not-found"), (refus.Statut, refus.Code));
        Assert.Equal("L'enregistrement n'existe pas ou ne vous est pas visible", refus.Detail);
        Assert.Equal(404, Refus(() => M.Lire(Mariama, Reservation, "00000000-0000-4000-8000-000000000999")).Statut);
        Assert.Equal(404, Refus(() => M.Lire(Mariama, Reservation, "pas-un-uuid")).Statut);
        Assert.Equal(404, Refus(() => M.Modifier(Mariama, Reservation, app.Ref("point-projet"), J("{}"))).Statut);
        Assert.Equal(404, Refus(() => M.Supprimer(Mariama, Reservation, app.Ref("point-projet"))).Statut);
    }

    [Fact]
    public void Sans_droit_sur_l_entite_403_que_l_enregistrement_existe_ou_non()
    {
        var agent = app.Id("rh-socle:Agent", "matricule", "A001");
        foreach (var id in new[] { agent, "00000000-0000-4000-8000-000000000999" })
        {
            var refus = Refus(() => M.Lire(Awa, "rh-socle:Agent", id));
            Assert.Equal((403, "forbidden"), (refus.Statut, refus.Code));
            Assert.Equal("vous n'avez pas accès aux agents", refus.Detail);
        }
        Assert.Equal(403, Refus(() => M.Lister(Awa, "rh-socle:Agent", new())).Statut);
        Assert.Equal(403, Refus(() => M.Agreger(Awa, "rh-socle:Agent", new(Measure: "count"))).Statut);
        Assert.Equal(403, Refus(() => M.Creer(Awa, "rh-socle:Agent", J("{}"))).Statut);
        Assert.Equal(403, Refus(() => M.Supprimer(Awa, "rh-socle:Agent", agent)).Statut);
        var inconnue = Refus(() => M.Lister(Awa, "reservations:Inconnue", new()));
        Assert.Equal((404, "entité inconnue : reservations:Inconnue"), (inconnue.Statut, inconnue.Detail));
    }

    [Fact]
    public void Un_membre_de_niveau_none_est_absent_et_ne_se_filtre_pas()
    {
        var agent = M.Lire(Fatou, "rh-socle:Agent", app.Id("rh-socle:Agent", "matricule", "A001"));
        Assert.False(agent.ContainsKey("email"));
        Assert.Equal("A001", agent["matricule"]);
        var refus = Refus(() => M.Lister(Fatou, "rh-socle:Agent", new(Filter: """{"==":[{"var":"email"},"x"]}""")));
        Assert.Equal(403, refus.Statut);
        Assert.Equal(403, Refus(() => M.Lister(Fatou, "rh-socle:Agent", new(Sort: "email"))).Statut);
        // La recherche simple ignore un attribut illisible.
        Assert.Empty(M.Lister(Fatou, "rh-socle:Agent", new(Q: "exemple.org")).Items());
        Assert.Single(M.Lister(Fatou, "rh-socle:Agent", new(Q: "awa")).Items());
        // Le système lit tout.
        Assert.Equal("awa.diop@exemple.org", M.Lire(Session.Systeme, "rh-socle:Agent", app.Id("rh-socle:Agent", "matricule", "A001"))["email"]);
    }

    [Fact]
    public void Un_chemin_a_travers_une_relation_est_controle_sur_l_entite_traversee()
    {
        // Awa n'a aucun rôle sur Agent : à travers « demandeur », seul l'attribut d'affichage passe.
        Assert.Equal(2, M.Lister(Awa, Reservation, new(Filter: """{"==":[{"var":"demandeur.nomComplet"},"Awa Diop"]}""")).Items().Count);
        Assert.Equal(403, Refus(() => M.Lister(Awa, Reservation, new(Filter: """{"==":[{"var":"demandeur.matricule"},"A001"]}"""))).Statut);
        // Fatou lit Agent, mais pas son courriel.
        Assert.Single(M.Lister(Fatou, Reservation, new(Filter: """{"==":[{"var":"demandeur.matricule"},"A004"]}""")).Items());
        Assert.Equal(403, Refus(() => M.Lister(Fatou, Reservation, new(Sort: "demandeur.email"))).Statut);
        Assert.Equal(400, Refus(() => M.Lister(Fatou, Reservation, new(Filter: """{"==":[{"var":"demandeur.inconnu"},"x"]}"""))).Statut);
        // Un chemin dans fields : la suite illisible est omise, la suite lisible est ajoutée au lien.
        var r = M.Lister(Fatou, Reservation, new(Fields: "objet,salle.capacite,demandeur.email")).Items()[0];
        Assert.Equal(["id", "_display", "_version", "_audit", "_allowed", "_approval", "objet", "salle", "demandeur"], r.Keys.ToList());
        Assert.Equal(120m, r.O("salle")["capacite"]);
        Assert.False(r.O("demandeur").ContainsKey("email"));
    }

    // ------------------------------------------------------------------ lecture

    [Fact]
    public void Un_enregistrement_a_la_forme_du_contrat()
    {
        var r = M.Lire(Fatou, Reservation, app.Ref("comite-direction"));
        Assert.Equal(["id", "_display", "_version", "_audit", "_allowed", "_approval", "objet", "debut", "fin", "participants", "statut", "commentaire",
            "duree", "salle", "demandeur"], r.Keys.ToList());
        Assert.Equal("Comité de direction", r["_display"]);
        Assert.Equal("2027-01-06T09:00:00Z", r["debut"]);
        Assert.Equal(3m, r["duree"]);
        Assert.Null(r["commentaire"]);
        Assert.Equal("Teranga", r.O("salle")["_display"]);
        Assert.Equal(["id", "_display"], r.O("salle").Keys.ToList());
        Assert.Equal(new Objet { ["login"] = null, ["label"] = "Système" }, r.O("_audit")["createdBy"], new ComparateurJson());
        Assert.Equal("2027-01-04T08:00:00Z", r.O("_audit")["createdAt"]);
        // Fatou, gestionnaire, peut annuler la réservation validée ; aucun circuit n'est ouvert.
        Assert.Equal(new List<object?> { "annuler" }, r.O("_allowed")["transitions"]);
        Assert.Null(r["_approval"]);
        // oneToMany sans composition : absent de l'enregistrement, lu par la liste liée.
        var salle = M.Lire(Fatou, Salle, app.Id(Salle, "nom", "Baobab"));
        Assert.False(salle.ContainsKey("reservations"));
        Assert.Equal(["Point projet SI"], M.ListerRelation(Fatou, Salle, (string)salle["id"]!, "reservations", new()).Affichages());
        Assert.Empty(M.ListerRelation(Mariama, Salle, (string)salle["id"]!, "reservations", new()).Items());
    }

    // ------------------------------------------------------------------ listes

    [Theory]
    [InlineData(null, 20)]
    [InlineData("abc", 20)]
    [InlineData("0", 20)]
    [InlineData("0.5", 20)]
    [InlineData("-0.5", 20)]
    [InlineData("-3", 1)]
    [InlineData("2.9", 2)]
    [InlineData("200", 200)]
    [InlineData("500", 200)]
    public void Taille_de_page(string? taille, int attendue) => Assert.Equal(attendue, ParametresListe.LireTaille(taille));

    [Theory]
    [InlineData(null, 1)]
    [InlineData("0", 1)]
    [InlineData("-2", 1)]
    [InlineData("2.7", 2)]
    [InlineData("x", 1)]
    public void Numero_de_page(string? page, long attendue) => Assert.Equal(attendue, ParametresListe.LirePage(page));

    [Fact]
    public void Pagination_total_et_page_au_dela()
    {
        var page = M.Lister(Fatou, Reservation, new(Size: "3", Page: "2", Sort: "objet"));
        Assert.Equal(["Point projet SI"], page.Affichages());
        Assert.Equal((2m, 3m, 4m), ((decimal)page["page"]!, (decimal)page["size"]!, (decimal)page["total"]!));
        var vide = M.Lister(Fatou, Reservation, new(Size: "3", Page: "9"));
        Assert.Empty(vide.Items());
        Assert.Equal(4m, vide["total"]);
    }

    [Fact]
    public void Tri_filtre_et_recherche()
    {
        Assert.Equal(["Point projet SI", "Comité de direction", "Atelier budget", "Formation sécurité incendie"],
            M.Lister(Fatou, Reservation, new(Sort: "debut")).Affichages());
        Assert.Equal(["Formation sécurité incendie", "Atelier budget", "Comité de direction", "Point projet SI"],
            M.Lister(Fatou, Reservation, new(Sort: "-debut")).Affichages());
        // Tri par une relation : l'affichage de la cible ; tri à la française sans accents ni casse.
        Assert.Equal(["Point projet SI", "Formation sécurité incendie", "Atelier budget", "Comité de direction"],
            M.Lister(Fatou, Reservation, new(Sort: "salle")).Affichages());
        // Tri par un attribut calculé (en mémoire), puis par l'ordre de création.
        Assert.Equal(["Point projet SI", "Atelier budget", "Comité de direction", "Formation sécurité incendie"],
            M.Lister(Fatou, Reservation, new(Sort: "duree")).Affichages());
        Assert.Equal(["Formation sécurité incendie", "Comité de direction"],
            M.Lister(Fatou, Reservation, new(Filter: """{">=":[{"var":"duree"},3]}""", Sort: "-duree")).Affichages());
        Assert.Equal(["Comité de direction"], M.Lister(Fatou, Reservation, new(Filter: """{"rule":"reservations:validees"}""")).Affichages());
        Assert.Equal(["Formation sécurité incendie"], M.Lister(Fatou, Reservation, new(Q: "SÉCURITÉ")).Affichages());
        Assert.Equal(2, M.Lister(Fatou, Reservation, new(Filter: """{"==":[{"var":"salle.type.code"},"REUNION"]}""")).Items().Count);
    }

    [Fact]
    public void Parametres_de_liste_refuses()
    {
        var illisible = Refus(() => M.Lister(Fatou, Reservation, new(Filter: "{pas du json")));
        Assert.Equal((400, "filter : expression JSON illisible"), (illisible.Statut, illisible.Detail));
        Assert.Equal(400, Refus(() => M.Lister(Fatou, Reservation, new(Filter: """{"==":[{"var":"inconnu"},1]}"""))).Statut);
        Assert.Equal(400, Refus(() => M.Lister(Fatou, Reservation, new(Sort: "inconnu"))).Statut);
        Assert.Equal(400, Refus(() => M.Lister(Fatou, Reservation, new(Filter: """{"operateurInconnu":[1]}"""))).Statut);
    }

    [Fact]
    public void Ecran_de_liste_filtre_et_droit_de_fonctionnalite()
    {
        var ecran = app.Modele.Ecrans.Values.First(e => e.Feature == "reservations:valider-reservation" && e.Entity == Reservation);
        Assert.Equal(403, Refus(() => M.Lister(Awa, Reservation, new(Screen: ecran.Reference))).Statut);
        Assert.Equal(404, Refus(() => M.Lister(Fatou, Reservation, new(Screen: "reservations:inconnu"))).Statut);
        M.Lister(Fatou, Reservation, new(Screen: ecran.Reference));
    }

    // ------------------------------------------------------------------ valeurs par défaut

    [Fact]
    public void Valeurs_par_defaut_pour_l_utilisateur()
    {
        var defauts = M.Defauts(Awa, Reservation);
        Assert.Equal(["objet", "debut", "fin", "participants", "statut", "commentaire", "salle", "demandeur", "_allowed"], defauts.Keys.ToList());
        // Permissions d'un enregistrement neuf, à l'état initial (contrat d'API, « Valeurs par défaut »).
        Assert.Equal(true, defauts.O("_allowed")["create"]);
        Assert.Equal(["soumettre"], defauts.O("_allowed").L("transitions").Cast<string>());
        Assert.Equal("BROUILLON", defauts["statut"]);
        Assert.Equal("Awa Diop", defauts.O("demandeur")["_display"]);
        Assert.Null(defauts["salle"]);
        Assert.Equal(true, M.Defauts(Fatou, Salle)["active"]);
        Assert.Equal(403, Refus(() => M.Defauts(Ibrahima, Salle)).Statut);
    }

    // ------------------------------------------------------------------ création

    private string IdSalle(string nom) => app.Id(Salle, "nom", nom);

    [Fact]
    public void Creation_par_un_demandeur()
    {
        var r = M.Creer(Awa, Reservation, J($$"""
            { "objet": "Revue de code", "debut": "2027-01-11T09:00", "fin": "2027-01-11T10:30", "participants": 4,
              "salle": { "id": "{{IdSalle("Baobab")}}" }, "_display": "ignoré", "id": "ignoré" }
            """));
        Assert.Equal("Revue de code", r["_display"]);
        Assert.Equal("2027-01-11T09:00:00Z", r["debut"]);
        Assert.Equal(1.5m, r["duree"]);
        Assert.Equal("BROUILLON", r["statut"]);
        Assert.Equal("Awa Diop", r.O("demandeur")["_display"]);
        Assert.Equal(1m, r["_version"]);
        Assert.Equal("A001", r.O("_audit").O("createdBy")["login"]);
        Assert.Equal("Awa Diop", r.O("_audit").O("createdBy")["label"]);
        Assert.Equal(3, M.Lister(Awa, Reservation, new()).Items().Count);
    }

    [Fact]
    public void Fraction_de_seconde_servie_en_millisecondes_tronquees()
    {
        // Relevé sur la référence : « 10:00:00.5Z » est servi « 10:00:00.500Z », « 11:00:00.123456Z » « 11:00:00.123Z ».
        var r = M.Creer(Awa, Reservation, J($$"""
            { "objet": "Fractions", "debut": "2027-03-06T10:00:00.5Z", "fin": "2027-03-06T11:00:00.123456Z", "participants": 2,
              "salle": { "id": "{{IdSalle("Baobab")}}" } }
            """));
        Assert.Equal("2027-03-06T10:00:00.500Z", r["debut"]);
        Assert.Equal("2027-03-06T11:00:00.123Z", r["fin"]);
        Assert.Equal("2027-03-06T11:00:00.123Z", M.Lire(Awa, Reservation, (string)r["id"]!)["fin"]);
        // La durée est calculée sur les valeurs rangées (millisecondes) : 3 599,623 s.
        Assert.Equal(0.99989527778m, Math.Round((decimal)r["duree"]!, 11));
    }

    [Fact]
    public void Creation_refusee_dans_l_ordre_400_403_422()
    {
        // 403 : pas de droit de création.
        var interdit = Refus(() => M.Creer(Ibrahima, Salle, J("{}")));
        Assert.Equal((403, "vous ne pouvez pas créer de salle"), (interdit.Statut, interdit.Detail));
        // 400 : membre inconnu, avant tout.
        var inconnu = Refus(() => M.Creer(Awa, Reservation, J("""{ "statut": "XX", "inconnu": 1 }""")));
        Assert.Equal((400, "« inconnu » n'est ni un attribut ni une relation de « Reservation »"), (inconnu.Statut, inconnu.Detail));
        // 403 : attribut en lecture seule qui diffère de son défaut ; calculé reçu.
        var statut = Refus(() => M.Creer(Awa, Reservation, J("""{ "statut": "VALIDEE" }""")));
        Assert.Equal((403, "attribute-not-writable"), (statut.Statut, statut.Code));
        Assert.Equal(403, Refus(() => M.Creer(Awa, Reservation, J("""{ "duree": 3 }"""))).Statut);
        Assert.Equal(403, Refus(() => M.Creer(Awa, Reservation, J("""{ "statut": 12 }"""))).Statut);
        // Égal au défaut : admis (puis 422 sur les autres membres).
        var invalide = Refus(() => M.Creer(Awa, Reservation, J("""{ "statut": "BROUILLON" }""")));
        Assert.Equal(422, invalide.Statut);
    }

    [Fact]
    public void Validation_groupee_dans_l_ordre_garanti()
    {
        var refus = Refus(() => M.Creer(Fatou, Reservation, J($$"""
            { "objet": "", "debut": "2027-02-30T10:00", "fin": "2027-01-06T10", "participants": 0, "salle": { "x": 1 } }
            """)));
        Assert.Equal((422, "validation"), (refus.Statut, refus.Code));
        Assert.Equal(["debut:format", "fin:format", "salle:format", "objet:required", "participants:min"], refus.Codes());
        Assert.Equal("5 erreurs", refus.Detail);
        Assert.Equal("« Début » : une date et une heure sont attendues (ex. 2027-01-11T09:00)", refus.Erreurs[0].Message);

        var contraintes = Refus(() => M.Creer(Fatou, Reservation, J($$"""
            { "objet": "x", "debut": "2027-01-06T10:00", "fin": "2027-01-06T09:00", "salle": "{{IdSalle("Baobab")}}" }
            """)));
        Assert.Equal(["fin:after"], contraintes.Codes());
        Assert.Equal("La fin doit être après le début", contraintes.Detail);

        var reference = Refus(() => M.Creer(Fatou, Reservation, J("""
            { "objet": "x", "debut": "2027-01-06T10:00", "fin": "2027-01-06T11:00", "salle": "REUNION" }
            """)));
        Assert.Equal(["salle:reference"], reference.Codes());
        Assert.Equal("« Salle » : l'enregistrement désigné n'existe pas", reference.Detail);

        var salle = Refus(() => M.Creer(Fatou, Salle, J("""{ "nom": "Baobab", "type": null, "capacite": 5.5, "localisation": 12, "active": "oui" }""")));
        Assert.Equal(["capacite:format", "localisation:format", "active:format", "nom:unique", "type:required"], salle.Codes());
        var longue = Refus(() => M.Creer(Fatou, Salle, J($$"""{ "nom": "{{new string('n', 101)}}", "type": "{{app.Id("reservations:TypeSalle", "code", "REUNION")}}", "capacite": 0 }""")));
        Assert.Equal(["nom:maxLength", "capacite:min"], longue.Codes());
        // Rien n'a été écrit.
        Assert.Equal(4, M.Lister(Fatou, Salle, new()).Items().Count);
    }

    [Fact]
    public void Perimetre_un_demandeur_ne_cree_pas_pour_un_autre()
    {
        var refus = Refus(() => M.Creer(Awa, Reservation, J($$"""
            { "objet": "x", "debut": "2027-01-11T09:00", "fin": "2027-01-11T10:00", "salle": "{{IdSalle("Baobab")}}",
              "demandeur": "{{app.Id("rh-socle:Agent", "matricule", "A002")}}" }
            """)));
        // demandeur est en lecture seule : différent de son défaut, il est refusé avant le périmètre.
        Assert.Equal((403, "attribute-not-writable"), (refus.Statut, refus.Code));
    }

    // ------------------------------------------------------------------ modification

    [Fact]
    public void Modification_version_audit_et_controles()
    {
        var id = app.Ref("atelier-budget");
        M.Horloge.Avancer(Duration.FromHours(1));
        var r = M.Modifier(Awa, Reservation, id, J("""{ "objet": "Atelier budget 2027", "_version": 1, "duree": 2, "statut": "BROUILLON" }"""));
        Assert.Equal("Atelier budget 2027", r["objet"]);
        Assert.Equal(2m, r["_version"]);
        Assert.Equal("A001", r.O("_audit").O("updatedBy")["login"]);
        Assert.Equal("2027-01-04T09:00:00Z", r.O("_audit")["updatedAt"]);

        var conflit = Refus(() => M.Modifier(Awa, Reservation, id, J("""{ "objet": "y", "_version": 1 }""")));
        Assert.Equal((409, "conflict", "cet enregistrement a été modifié entre-temps : rechargez-le"), (conflit.Statut, conflit.Code, conflit.Detail));
        var statut = Refus(() => M.Modifier(Awa, Reservation, id, J("""{ "statut": "VALIDEE" }""")));
        Assert.Equal((403, "attribute-not-writable", "« Statut » ne se modifie pas"), (statut.Statut, statut.Code, statut.Detail));
        var calcule = Refus(() => M.Modifier(Awa, Reservation, id, J("""{ "duree": 9 }""")));
        Assert.Equal(403, calcule.Statut);
        var etat = Refus(() => M.Modifier(Awa, Reservation, app.Ref("point-projet"), J("""{ "objet": "y" }""")));
        Assert.Equal((409, "not-editable", "« Point projet SI » ne se modifie plus dans son état actuel"), (etat.Statut, etat.Code, etat.Detail));
        // La validation ne porte que sur ce qui change : un objet trop long est refusé, la fin seule aussi.
        var invalide = Refus(() => M.Modifier(Awa, Reservation, id, J("""{ "fin": "2027-01-07T13:00" }""")));
        Assert.Equal(["fin:after"], invalide.Codes());
    }

    [Fact]
    public void Le_conflit_passe_avant_le_corps_et_l_etat_avant_le_conflit()
    {
        var id = app.Ref("point-projet");
        var refus = Refus(() => M.Modifier(Fatou, Reservation, id, J("""{ "inconnu": 1, "_version": 99 }""")));
        Assert.Equal(409, refus.Statut);
        Assert.Equal("not-editable", refus.Code);
        var conflit = Refus(() => M.Modifier(Fatou, Reservation, app.Ref("atelier-budget"), J("""{ "inconnu": 1, "_version": 99 }""")));
        Assert.Equal("conflict", conflit.Code);
    }

    [Fact]
    public void Perimetre_on_ne_sort_pas_de_son_propre_perimetre()
    {
        // Le gestionnaire voit tout : il peut confier une réservation à un autre demandeur (demandeur est en lecture seule : refus).
        var refus = Refus(() => M.Modifier(Fatou, Reservation, app.Ref("atelier-budget"),
            J($$"""{ "demandeur": "{{app.Id("rh-socle:Agent", "matricule", "A002")}}" }""")));
        Assert.Equal(403, refus.Statut);
    }

    // ------------------------------------------------------------------ suppression

    [Fact]
    public void Suppression_et_enregistrement_utilise()
    {
        var utilise = Refus(() => M.Supprimer(Fatou, Salle, IdSalle("Baobab")));
        Assert.Equal((409, "in-use", "« Baobab » est utilisé par des réservations"), (utilise.Statut, utilise.Code, utilise.Detail));
        var etat = Refus(() => M.Supprimer(Awa, Reservation, app.Ref("point-projet")));
        Assert.Equal((409, "not-editable"), (etat.Statut, etat.Code));
        Assert.Equal(403, Refus(() => M.Supprimer(Ibrahima, Reservation, app.Ref("atelier-budget"))).Statut);
        M.Supprimer(Awa, Reservation, app.Ref("atelier-budget"));
        Assert.Equal(["Point projet SI"], M.Lister(Awa, Reservation, new()).Affichages());
        Assert.Equal(404, Refus(() => M.Lire(Awa, Reservation, app.Ref("atelier-budget"))).Statut);
        // Fromager n'est plus utilisé (réservation supprimée) : il se supprime.
        M.Supprimer(Fatou, Salle, IdSalle("Fromager"));
    }

    // ------------------------------------------------------------------ validation à blanc

    [Fact]
    public void Validation_a_blanc_rien_n_est_enregistre()
    {
        var erreurs = M.Valider(Fatou, Reservation, J("""{ "objet": "x" }"""));
        Assert.Equal(["debut", "fin", "salle"], erreurs.L("errors").Cast<Objet>().Select(x => (string)x["path"]!).ToList());
        var ok = M.Valider(Awa, Reservation, J($$"""
            { "objet": "x", "debut": "2027-01-11T09:00", "fin": "2027-01-11T10:00", "salle": "{{IdSalle("Baobab")}}" }
            """));
        Assert.Empty(ok.L("errors"));
        Assert.Equal(2, M.Lister(Awa, Reservation, new()).Items().Count);
        // Avec un id existant : la modification est jouée.
        var modif = M.Valider(Awa, Reservation, J($$"""{ "id": "{{app.Ref("atelier-budget")}}", "fin": "2027-01-07T13:00" }"""));
        Assert.Equal("after", ((Objet)modif.L("errors")[0]!)["code"]);
        Assert.Equal("Atelier budget", M.Lire(Awa, Reservation, app.Ref("atelier-budget"))["objet"]);
        // Les autres refus restent des refus.
        Assert.Equal(403, Refus(() => M.Valider(Ibrahima, Salle, J("{}"))).Statut);
    }

    // ------------------------------------------------------------------ parties à implémenter

    [Fact]
    public void A_l_essai_une_partie_absente_prend_sa_valeur_par_defaut_et_est_consignee()
    {
        M.Ilots.OublierAppels();
        M.Creer(Awa, Reservation, J($$"""
            { "objet": "Doublon", "debut": "2027-01-05T10:00", "fin": "2027-01-05T11:00", "salle": "{{IdSalle("Baobab")}}" }
            """));
        var partie = Assert.Single(M.Ilots.NonImplementees(), p => p.Element == "reservations:rules.pasDeChevauchement");
        Assert.True(partie.Called);
    }

    [Fact]
    public void Une_partie_implementee_est_appelee()
    {
        using var avecIlot = new ApplicationDeTest("gestion-salles", "defar_moteur_gestion_salles_ilot",
            new Dictionary<string, object> { ["reservations:rules.pasDeChevauchement"] = new PasDeChevauchement() });
        var m = avecIlot.Moteur;
        var baobab = avecIlot.Id(Salle, "nom", "Baobab");
        var refus = Refus(() => m.Creer(avecIlot.Persona("awa"), Reservation, J($$"""
            { "objet": "Doublon", "debut": "2027-01-05T10:30", "fin": "2027-01-05T11:30", "salle": "{{baobab}}" }
            """)));
        Assert.Equal([":rule"], refus.Codes());
        Assert.Equal("reservations:pasDeChevauchement", refus.Erreurs[0].Rule);
        Assert.Equal("La salle est déjà réservée sur ce créneau", refus.Detail);
        // Deux créneaux qui se suivent ne se chevauchent pas.
        m.Creer(avecIlot.Persona("awa"), Reservation, J($$"""
            { "objet": "À la suite", "debut": "2027-01-05T11:00", "fin": "2027-01-05T12:00", "salle": "{{baobab}}" }
            """));
        Assert.DoesNotContain(m.Ilots.NonImplementees(), p => p.Element == "reservations:rules.pasDeChevauchement");
    }

    /// <summary>Îlot d'essai : une salle ne se réserve pas deux fois sur des créneaux qui se chevauchent.</summary>
    [Ilot("reservations:rules.pasDeChevauchement")]
    private sealed class PasDeChevauchement : IIlotValidation
    {
        public bool Valider(ContexteIlot contexte)
        {
            var r = contexte.Enregistrement!;
            var salle = ((IReadOnlyDictionary<string, object?>)r["salle"]!)["id"];
            var filtre = J($$"""
                { "and": [
                  { "==": [{ "var": "salle" }, "{{salle}}"] },
                  { "!=": [{ "var": "id" }, "{{r["id"]}}"] },
                  { "in": [{ "var": "statut" }, ["BROUILLON", "SOUMISE", "VALIDEE"]] },
                  { "<": [{ "var": "debut" }, "{{r["fin"]}}"] },
                  { ">": [{ "var": "fin" }, "{{r["debut"]}}"] } ] }
                """);
            return contexte.Donnees.Compter("Reservation", filtre) == 0;
        }
    }
}

/// <summary>Égalité JSON des valeurs du socle, pour <c>Assert.Equal</c>.</summary>
public sealed class ComparateurJson : IEqualityComparer<object?>
{
    public new bool Equals(object? x, object? y) => Valeurs.EgalesJson(x, y);
    public int GetHashCode(object? obj) => 0;
}
