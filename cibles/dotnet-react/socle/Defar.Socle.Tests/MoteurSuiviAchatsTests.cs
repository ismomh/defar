using Defar.Socle.Json;
using Defar.Socle.Moteur;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

public sealed class SuiviAchats : IDisposable
{
    public ApplicationDeTest App { get; } = new("suivi-achats", "defar_moteur_suivi_achats");
    public void Dispose() => App.Dispose();
}

/// <summary>
/// Moteur de données sur suivi-achats : compositions (lecture, écriture, erreurs préfixées, suppression en
/// cascade), relations plusieurs-à-plusieurs, attributs calculés (expression, règle, partie à implémenter),
/// filtres de rôle (expression à travers une relation, partie absente à l'essai), agrégats et « lisible partout ».
/// </summary>
public class MoteurSuiviAchatsTests : IClassFixture<SuiviAchats>
{
    private const string Demande = "achats:DemandeAchat";
    private const string Fournisseur = "achats:Fournisseur";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;

    public MoteurSuiviAchatsTests(SuiviAchats fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    private Session P(string nom) => app.Persona(nom);
    private string Categorie(string code) => app.Id("achats:CategorieAchat", "code", code);
    private string Unite(string code) => app.Id("achats:UniteMesure", "code", code);

    [Fact]
    public void Composition_servie_complete_et_total_calcule()
    {
        var papier = M.Lire(P("fatou"), Demande, app.Ref("papier"));
        Assert.Equal(229500m, papier["total"]);
        var lignes = papier.L("lignes").Cast<Objet>().ToList();
        Assert.Equal(2, lignes.Count);
        Assert.Equal(["id", "_display", "designation", "quantite", "unite", "prixUnitaire", "remise", "montant"], lignes[0].Keys.ToList());
        Assert.Equal("Ramette A4 80 g", lignes[0]["_display"]);
        Assert.Equal(157500m, lignes[0]["montant"]);
        Assert.Equal("Unité", lignes[0].O("unite")["_display"]);
        // Partie à implémenter d'un calcul : vide à l'essai, consignée.
        Assert.Null(papier["joursOuvresAvantBesoin"]);
        Assert.Contains(M.Ilots.NonImplementees(), p => p.Element == "achats:entities.DemandeAchat.attributes.joursOuvresAvantBesoin" && p.Called);
    }

    [Fact]
    public void Relation_plusieurs_a_plusieurs_servie_du_cote_porteur()
    {
        var f002 = M.Lire(P("ibrahima"), Fournisseur, app.Id(Fournisseur, "code", "F002"));
        Assert.Equal(["Mobilier de bureau", "Fournitures de bureau"], f002.L("categories").Cast<Objet>().Select(c => (string)c["_display"]!).ToList());
        // « some » ne se traduit pas en requête : refusé dans le filtre d'une liste, comme par la référence.
        Assert.Equal(400, Refus(() => M.Lister(P("ibrahima"), Fournisseur,
            new(Filter: """{"some":[{"var":"categories"},{"==":[{"var":"code"},"FOUR"]}]}"""))).Statut);
        // Modification de la relation : la liste reçue remplace la précédente.
        var r = M.Modifier(P("ibrahima"), Fournisseur, app.Id(Fournisseur, "code", "F002"), J($$"""{ "categories": ["{{Categorie("MOB")}}"] }"""));
        Assert.Single(r.L("categories"));
        Assert.Null(M.Defauts(P("ibrahima"), Fournisseur)["categories"]);
        var invalide = Refus(() => M.Modifier(P("ibrahima"), Fournisseur, app.Id(Fournisseur, "code", "F002"), J("""{ "categories": "MOB" }""")));
        Assert.Equal(["categories:format"], invalide.Codes());
    }

    [Fact]
    public void Creation_avec_lignes_et_erreurs_prefixees()
    {
        var refus = Refus(() => M.Creer(P("fatou"), Demande, J($$"""
            { "objet": "x", "categorie": "{{Categorie("FOUR")}}", "dateBesoin": "2027-02-01", "urgence": "XX",
              "lignes": [
                { "designation": "a", "quantite": 1.23456, "unite": "{{Unite("U")}}", "prixUnitaire": -1 },
                { "quantite": 0, "prixUnitaire": "z", "montant": 5, "id": "zz" } ] }
            """)));
        Assert.Equal(["urgence:format", ":rule", "lignes.0.quantite:format", "lignes.0.prixUnitaire:min", "lignes.1.prixUnitaire:format",
            "lignes.1.designation:required", "lignes.1.quantite:greaterThan"], refus.Codes());
        Assert.Equal("« Urgence » : « XX » n'est pas une valeur possible", refus.Erreurs[0].Message);
        Assert.Equal("« Quantité » admet au plus 3 décimale(s)", refus.Erreurs[2].Message);
        Assert.Equal("achats:plafondCategorie", refus.Erreurs[1].Rule);

        var forme = Refus(() => M.Creer(P("fatou"), Demande, J($$"""{ "objet": "x", "urgence": "XX", "lignes": [5] }""")));
        Assert.Equal(["lignes:format", "categorie:required", "urgence:format", "dateBesoin:required"], forme.Codes());
        Assert.Equal(400, Refus(() => M.Creer(P("fatou"), Demande, J("""{ "lignes": [{ "inconnu": 1 }] }"""))).Statut);
        // precision compte tous les chiffres, dont les scale décimales (relevé sur la référence).
        var precision = M.Valider(P("fatou"), Demande, J($$"""
            { "objet": "x", "categorie": "{{Categorie("FOUR")}}", "dateBesoin": "2027-02-01",
              "lignes": [{ "designation": "a", "quantite": 123456789.123, "prixUnitaire": 0 }, { "designation": "b", "quantite": 1234567890.123, "prixUnitaire": 0 }] }
            """));
        var erreur = (Objet)Assert.Single(precision.L("errors"))!;
        Assert.Equal(("lignes.1.quantite", "format", "« Quantité » admet au plus 12 chiffre(s) dont 3 décimale(s)"),
            ((string)erreur["path"]!, (string)erreur["code"]!, (string)erreur["message"]!));

        var creee = M.Creer(P("fatou"), Demande, J($$"""
            { "objet": "Stylos", "categorie": "{{Categorie("FOUR")}}", "dateBesoin": "2027-02-01",
              "lignes": [{ "designation": "Stylo bleu", "quantite": 100, "unite": "{{Unite("U")}}", "prixUnitaire": 150 }] }
            """));
        Assert.Equal(15000m, creee["total"]);
        Assert.Equal("NORMALE", creee["urgence"]);
        Assert.Equal("Fatou Ndiaye", creee.O("demandeur")["_display"]);
    }

    [Fact]
    public void Modification_des_lignes_le_tableau_remplace_les_enfants()
    {
        var id = app.Ref("papier");
        var papier = M.Lire(P("fatou"), Demande, id);
        var premiere = (Objet)papier.L("lignes")[0]!;
        var r = M.Modifier(P("fatou"), Demande, id, J($$"""
            { "lignes": [
                { "id": "{{premiere["id"]}}", "designation": "Ramette A4 90 g", "quantite": 50, "unite": "{{Unite("U")}}", "prixUnitaire": 3500, "remise": 10, "montant": 1 },
                { "designation": "Agrafes", "quantite": 2, "unite": "{{Unite("LOT")}}", "prixUnitaire": 1000 } ] }
            """));
        var lignes = r.L("lignes").Cast<Objet>().ToList();
        Assert.Equal(["Ramette A4 90 g", "Agrafes"], lignes.Select(l => (string)l["_display"]!).ToList());
        Assert.Equal(premiere["id"], lignes[0]["id"]);
        Assert.Equal(159500m, r["total"]);
        Assert.Equal(2, M.Lister(Session.Systeme, "achats:LigneDemande", new(Filter: """{"in":[{"var":"designation"},["Ramette A4 90 g","Agrafes","Ramette A3 80 g"]]}""")).Items().Count);
        var erreur = Refus(() => M.Modifier(P("fatou"), Demande, id, J("""{ "lignes": [{ "designation": "x", "quantite": -1, "prixUnitaire": 1 }] }""")));
        Assert.Equal(["lignes.0.quantite:greaterThan"], erreur.Codes());
    }

    [Fact]
    public void Suppression_en_cascade_et_enregistrement_utilise()
    {
        var avant = M.Lister(Session.Systeme, "achats:LigneDemande", new()).Items().Count;
        M.Supprimer(P("fatou"), Demande, app.Ref("papier"));
        Assert.Equal(avant - 2, M.Lister(Session.Systeme, "achats:LigneDemande", new()).Items().Count);
        var f002 = Refus(() => M.Supprimer(P("ibrahima"), Fournisseur, app.Id(Fournisseur, "code", "F002")));
        Assert.Equal((409, "in-use", "« Bureau Plus » est utilisé par des demandes d'achat"), (f002.Statut, f002.Code, f002.Detail));
        var categorie = Refus(() => M.Supprimer(P("ibrahima"), "achats:CategorieAchat", Categorie("PREST")));
        Assert.Equal("in-use", categorie.Code);
    }

    [Fact]
    public void Filtre_de_role_a_travers_une_relation_et_partie_absente()
    {
        Assert.Equal(["BL-0457"], M.Lister(P("mariama"), "achats:Reception", new()).Affichages());
        Assert.Empty(M.Lister(P("awa"), "achats:Reception", new()).Items());
        Assert.Equal(403, Refus(() => M.Lister(P("awa"), "budget:Engagement", new())).Statut);
        // Moussa : demandeur (ses demandes) et responsable (partie à implémenter absente à l'essai : rien).
        M.Ilots.OublierAppels();
        Assert.Equal(["Renouvellement de cinq ordinateurs portables", "Cartouches d'encre"], M.Lister(P("moussa"), Demande, new()).Affichages());
        Assert.Contains(M.Ilots.NonImplementees(), p => p.Element == "achats:roles.responsable.DemandeAchat" && p.Called);
        // Fatou : ses demandes, celles qu'un acheteur voit, et celle dont elle est approbatrice (référente INFO, licences).
        Assert.Equal(4, M.Lister(P("fatou"), Demande, new()).Items().Count);
    }

    [Fact]
    public void Niveaux_par_role_le_plus_haut_pour_une_liste()
    {
        // Fatou lit « evaluation » par son rôle d'acheteur : filtre et tri permis dans une liste.
        Assert.Equal(["Teranga Conseil", "Sahel Informatique", "Bureau Plus", "Papeterie du Plateau"],
            M.Lister(P("fatou"), Fournisseur, new(Sort: "-evaluation")).Affichages());
        // Awa ne la lit par aucun rôle : absente, et refusée en filtre.
        Assert.False(M.Lister(P("awa"), Fournisseur, new()).Items()[0].ContainsKey("evaluation"));
        Assert.Equal(403, Refus(() => M.Lister(P("awa"), Fournisseur, new(Sort: "evaluation"))).Statut);
    }

    [Fact]
    public void Agregat_lisible_partout()
    {
        // Pour un agrégat, chacun des rôles de Fatou sur Fournisseur doit lire « evaluation ».
        var refus = Refus(() => M.Agreger(P("fatou"), Fournisseur, new(Group: "evaluation", Measure: "count")));
        Assert.Equal((403, "agrégat sur un attribut que vous ne pouvez pas lire partout : evaluation"), (refus.Statut, refus.Detail));
        Assert.Equal(403, Refus(() => M.Agreger(P("fatou"), Fournisseur, new(Measure: "count", Filter: """{">":[{"var":"evaluation"},2]}"""))).Statut);
        var suite = Refus(() => M.Agreger(P("mariama"), Demande, new(Group: "fournisseur", Measure: "max:fournisseur.evaluation")));
        Assert.Equal((403, "agrégat sur un attribut que vous ne pouvez pas lire partout : fournisseur.evaluation"), (suite.Statut, suite.Detail));
        var parFournisseur = M.Agreger(Session.Systeme, Demande, new(Group: "fournisseur", Measure: "max:fournisseur.evaluation"));
        Assert.Equal(2m, parFournisseur["total"]);
    }

    [Fact]
    public void Agregat_par_etat_et_total_calcule()
    {
        var parEtat = M.Agreger(P("mariama"), Demande, new(Group: "statut", Measure: "count,sum:total"));
        // Réponse relevée sur la référence (npm run essayer -- examples/suivi-achats).
        var reference = Valeurs.Lire("""
            {"entity":"achats:DemandeAchat","columns":[{"key":"statut","kind":"group","path":"statut","label":"Statut","type":"enum","enum":"achats:StatutDemande"},
             {"key":"count","kind":"measure","function":"count","label":"Nombre","type":"integer"},
             {"key":"sum:total","kind":"measure","function":"sum","path":"total","label":"Total (total)","type":"amount","currency":"XOF","scale":2}],
             "rows":[{"statut":"BROUILLON","count":1,"sum:total":229500},{"statut":"SOUMISE","count":1,"sum:total":3500000},{"statut":"VISEE","count":1,"sum:total":6000000},
             {"statut":"APPROUVEE","count":1,"sum:total":2250000},{"statut":"COMMANDEE","count":1,"sum:total":340000},{"statut":"REFUSEE","count":1,"sum:total":216000}],
             "total":6,"truncated":false}
            """);
        Assert.True(Valeurs.EgalesJson(reference, parEtat), Valeurs.Ecrire(parEtat));
        var rangees = parEtat.L("rows").Cast<Objet>().ToList();
        // Ordre de déclaration de l'énumération (celui du workflow).
        var codes = app.Modele.Enums[app.Modele.Entite(Demande).Attributs.Single(a => a.Name == "statut").Enum!].Values.Select(v => v.Code).ToList();
        var rendus = rangees.Select(r => (string)r["statut"]!).ToList();
        Assert.Equal(rendus.OrderBy(codes.IndexOf).ToList(), rendus);
        Assert.Equal(6m, rangees.Sum(r => (decimal)r["count"]!));
        Assert.Equal(229500m, rangees.Single(r => (string)r["statut"]! == "BROUILLON")["sum:total"]);
        var colonnes = parEtat.L("columns").Cast<Objet>().ToList();
        Assert.Equal(("enum", "Statut"), ((string)colonnes[0]["type"]!, (string)colonnes[0]["label"]!));
        Assert.Equal(("amount", "Total (total)"), ((string)colonnes[2]["type"]!, (string)colonnes[2]["label"]!));
        // Le même agrégat, calculé en mémoire, donne le même résultat.
        M.AgregatsEnMemoire = true;
        try
        {
            Assert.True(Valeurs.EgalesJson(parEtat, M.Agreger(P("mariama"), Demande, new(Group: "statut", Measure: "count,sum:total"))));
        }
        finally
        {
            M.AgregatsEnMemoire = false;
        }
        // Moussa ne voit que ses deux demandes.
        Assert.Equal(2m, M.Agreger(P("moussa"), Demande, new(Measure: "count")).L("rows").Cast<Objet>().Single()["count"]);
    }

    [Fact]
    public void Agregat_parametres_refuses_dans_l_ordre()
    {
        var s = P("mariama");
        Assert.Equal(404, Refus(() => M.Agreger(s, "achats:Inconnue", new(Measure: "count"))).Statut);
        Assert.Equal(403, Refus(() => M.Agreger(P("awa"), "budget:Engagement", new(Measure: "x"))).Statut);
        foreach (var p in new ParametresAgregat[]
                 {
                     new(Measure: "count:objet"), new(Group: "Objet", Measure: "count"), new(Group: "a,b,c", Measure: "count"), new(Group: "statut"),
                     new(Measure: "count,count"), new(Measure: string.Join(",", Enumerable.Repeat("count", 9))), new(Measure: "count", Limit: "0"),
                     new(Measure: "count", Limit: "501"), new(Measure: "count", Limit: "abc"), new(Group: "inconnu", Measure: "count"),
                     new(Group: "lignes", Measure: "count"), new(Group: "lignes.designation", Measure: "count"), new(Measure: "sum:statut"),
                     new(Measure: "avg:objet"), new(Measure: "min:objet"), new(Group: "dateBesoin", Measure: "count", Sort: "objet"),
                     new(Group: "year:objet", Measure: "count"), new(Group: "justification", Measure: "count,countDistinct:devis"),
                     new(Measure: "count", Filter: """{"==":[{"var":"inconnu"},1]}"""), new(Measure: "count", Filter: "{x"),
                 })
        {
            var statut = 0;
            try { M.Agreger(s, Demande, p); } catch (ErreurMoteur e) { statut = e.Statut; }
            Assert.True(statut == 400, $"{p} devrait être refusé (400), rendu {statut}");
        }
        var annee = M.Agreger(s, Demande, new(Group: "statut", Measure: "count", Sort: "-count", Limit: "1"));
        Assert.Equal(true, annee["truncated"]);
    }
    [Fact]
    public void Les_conditions_d_un_enregistrement_invisible_sont_refusees_comme_une_lecture()
    {
        // Relecture de la fin de l'étape 2 : avant, awa lisait « devisManquant » (montant et devis) d'une demande
        // de Mariama qu'elle ne voit pas ; la référence répond 404.
        const string ecran = "achats:demande-detail";
        Assert.Equal(404, Refus(() => M.Lire(P("awa"), Demande, app.Ref("licences"))).Statut);
        Assert.Equal(404, Refus(() => M.Conditions(P("awa"), ecran, J($$"""{ "id": "{{app.Ref("licences")}}" }"""))).Statut);
        Assert.Equal(404, Refus(() => M.Conditions(P("awa"), ecran, J("""{ "id": "00000000-0000-0000-0000-000000000001" }"""))).Statut);
        Assert.Equal(404, Refus(() => M.Conditions(P("awa"), ecran, J("""{ "id": 12 }"""))).Statut);
        // Un enregistrement d'une autre entité n'est pas une demande.
        Assert.Equal(404, Refus(() => M.Conditions(P("ibrahima"), ecran, J($$"""{ "id": "{{app.Ref("engagement-ordinateurs")}}" }"""))).Statut);
        // Visible : évaluée sur l'enregistrement ; id nul ou absent : brouillon.
        Assert.Equal(true, M.Conditions(P("mariama"), ecran, J($$"""{ "id": "{{app.Ref("licences")}}" }""")).O("conditions")["achats:devisManquant"]);
        Assert.Equal(false, M.Conditions(P("awa"), ecran, J("""{ "id": null }""")).O("conditions")["achats:devisManquant"]);
        Assert.Equal(false, M.Conditions(P("awa"), ecran, null).O("conditions")["achats:devisManquant"]);
    }
}
