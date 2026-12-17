using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Essai;
using Defar.Socle.Modele;

namespace Defar.Socle.Tests;

/// <summary>Une application de référence servie par le routeur de l'API en mode essai, sur un modèle résolu éventuellement retouché.</summary>
public abstract class ApiEssai : IDisposable
{
    public ApplicationDeTest App { get; }
    public Routeur Routeur { get; }

    protected ApiEssai(string application, string schema, Action<JsonObject>? retouche = null)
    {
        var source = JsonNode.Parse(Depot.ModeleResolu(application))!.AsObject();
        retouche?.Invoke(source);
        var essai = JsonNode.Parse(Depot.EssaiResolu(application))!.AsObject();
        App = new ApplicationDeTest(ChargeurModele.Charger(source.ToJsonString()), essai, schema,
            IlotsDesExemples.Pour(ChargeurModele.Charger(source.ToJsonString())));
        var mode = new ModeEssai(App.Moteur, App.Essai);
        Routeur = ApiDefar.Routeur(new ApiDefar(App.Moteur, source, essai: true), mode, essai: true, mode.Ajouter);
    }

    public Rendu Appeler(string methode, string chemin, string? persona = null, string? corps = null, Dictionary<string, string?>? parametres = null)
    {
        var reponse = Routeur.Traiter(new Requete
        {
            Methode = methode,
            Chemin = chemin,
            Parametres = parametres ?? new Dictionary<string, string?>(),
            Corps = corps is null ? null : Encoding.UTF8.GetBytes(corps),
            TypeContenu = corps is null ? null : "application/json",
            Autorisation = persona is null ? null : "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes(persona + ":x")),
            Formulaire = new Dictionary<string, string>(),
        });
        var octets = reponse.OctetsDuCorps();
        JsonNode? json = null;
        if (reponse.TypeContenu?.Contains("json") == true && octets.Length > 0) json = JsonNode.Parse(octets);
        return new Rendu(reponse.Statut, json, reponse);
    }

    public string Id(string entite, string cle) =>
        Appeler("POST", "/api/essai/resoudre", corps: new JsonObject { ["entity"] = entite, ["key"] = cle }.ToJsonString()).Json!["id"]!.GetValue<string>();

    public void Reinitialiser() => Assert.Equal(200, Appeler("POST", "/api/essai/reinitialiser", corps: "{}").Statut);

    public void Dispose()
    {
        App.Dispose();
        GC.SuppressFinalize(this);
    }
}

public sealed class ApiSuiviAchats() : ApiEssai("suivi-achats", "defar_contrat5_suivi_achats");

/// <summary>gestion-salles où le directeur ne lit plus la fin de ses réservations (calendrier retiré).</summary>
public sealed class ApiSallesFinIllisible() : ApiEssai("gestion-salles", "defar_contrat5_salles", source =>
{
    var droits = source["moduleRoles"]!["reservations:directeur"]!["entities"]!["reservations:Reservation"]!.AsObject();
    var attributs = droits["attributes"] as JsonObject ?? new JsonObject();
    attributs["fin"] = "none";
    droits["attributes"] = attributs;
});

/// <summary>
/// Rattrapage du contrat (étape 5, partie 1) : <c>_allowed</c> des valeurs par défaut, création suivie d'une
/// transition et sa validation à blanc, validation d'une étape d'assistant, conditions avec compositions, retrait
/// du calendrier dans <c>/api/meta/app</c>, OpenAPI ; et les écarts trouvés par la comparaison différentielle
/// (recherche faite de blancs, regroupement sur un téléphone).
/// </summary>
public class ContratCalendrierAssistantTests : IClassFixture<ApiSuiviAchats>, IClassFixture<ApiSallesFinIllisible>
{
    private const string Demandes = "/api/data/achats/DemandeAchat";
    private const string Etape = "/api/screens/achats/demande-assistant/validate";
    private readonly ApiSuiviAchats a;
    private readonly ApiSallesFinIllisible s;

    public ContratCalendrierAssistantTests(ApiSuiviAchats achats, ApiSallesFinIllisible salles)
    {
        a = achats;
        s = salles;
        a.Reinitialiser();
    }

    private static Dictionary<string, string?> Q(params (string Cle, string? Valeur)[] p) => p.ToDictionary(x => x.Cle, x => x.Valeur);

    private JsonObject Demande(Action<JsonObject>? plus = null)
    {
        var d = new JsonObject
        {
            ["objet"] = "Chaises de réunion", ["categorie"] = a.Id("achats:CategorieAchat", "MOB"), ["dateBesoin"] = "2027-02-01",
            ["lignes"] = new JsonArray(new JsonObject
            {
                ["designation"] = "Chaise", ["quantite"] = 12, ["unite"] = a.Id("achats:UniteMesure", "U"), ["prixUnitaire"] = 25000,
            }),
        };
        plus?.Invoke(d);
        return d;
    }

    private int NombreDeDemandes() => a.Appeler("GET", Demandes, "awa").Json!["total"]!.GetValue<int>();

    private int Evenements() => a.Appeler("GET", "/api/essai/evenements", parametres: Q(("depuis", "0"))).Json!["total"]!.GetValue<int>();

    // ------------------------------------------------------------------ valeurs par défaut

    [Fact]
    public void Defauts_portent_les_permissions_d_un_enregistrement_neuf()
    {
        var permis = a.Appeler("GET", $"{Demandes}/defaults", "awa").Json!["_allowed"]!;
        Assert.True(permis["create"]!.GetValue<bool>());
        Assert.Equal(["soumettre"], permis["transitions"]!.AsArray().Select(t => (string)t!));
        Assert.Equal("state", (string)permis["unavailable"]!["viser"]!["code"]!);
        Assert.Contains("Brouillon", (string)permis["unavailable"]!["viser"]!["message"]!);
        // Entité sans workflow : aucune transition.
        var fournisseur = a.Appeler("GET", "/api/data/achats/Fournisseur/defaults", "ibrahima");
        Assert.Equal(200, fournisseur.Statut);
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse("""{"create":true,"transitions":[],"unavailable":{}}"""), fournisseur.Json!["_allowed"]));
    }

    // ------------------------------------------------------------------ création suivie d'une transition

    [Fact]
    public void Creation_suivie_d_une_transition_dans_une_seule_transaction()
    {
        var r = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal(201, r.Statut);
        Assert.Equal("SOUMISE", (string)r.Json!["statut"]!);
        Assert.Equal("2027-01-04", (string)r.Json["dateSoumission"]!);
        Assert.Equal(["annuler"], r.Json["_allowed"]!["transitions"]!.AsArray().Select(t => (string)t!));
        Assert.Equal("viser", (string)r.Json["_approval"]!["transition"]!);
        // Paramètre vide : création simple.
        Assert.Equal("BROUILLON", (string)a.Appeler("POST", Demandes, "awa", Demande().ToJsonString(), Q(("transition", ""))).Json!["statut"]!);
    }

    [Fact]
    public void Creation_suivie_d_une_transition_ordre_des_refus_et_rien_de_cree()
    {
        Assert.Equal(404, a.Appeler("POST", "/api/data/achats/Inconnue", "awa", "{}", Q(("transition", "soumettre"))).Statut);
        Assert.Equal(400, a.Appeler("POST", Demandes, "awa", "[]", Q(("transition", "soumettre"))).Statut);
        Assert.Equal(400, a.Appeler("POST", Demandes, "awa", Demande().ToJsonString(), Q(("transition", "decoller"))).Statut);
        // La transition inconnue passe avant le droit de créer.
        Assert.Equal(400, a.Appeler("POST", "/api/data/achats/CategorieAchat", "awa", "{}", Q(("transition", "x"))).Statut);
        Assert.Equal(403, a.Appeler("POST", "/api/data/achats/CategorieAchat", "awa", "{}").Statut);

        var avant = NombreDeDemandes();
        var invalide = a.Appeler("POST", Demandes, "awa", Demande(d => d["objet"] = null).ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal(422, invalide.Statut);
        Assert.Equal(["required"], invalide.Json!["errors"]!.AsArray().Select(e => (string)e!["code"]!));
        var etat = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString(), Q(("transition", "commander")));
        Assert.Equal((409, "transition-not-available"), (etat.Statut, etat.Code));
        var garde = a.Appeler("POST", Demandes, "awa", Demande(d => d["lignes"] = new JsonArray()).ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal(409, garde.Statut);
        Assert.Equal("achats:soumissible", (string)garde.Json!["errors"]![0]!["rule"]!);
        Assert.Equal(avant, NombreDeDemandes());
    }

    [Fact]
    public void Validation_a_blanc_avec_transition()
    {
        var avant = (NombreDeDemandes(), Evenements());
        var ok = a.Appeler("POST", $"{Demandes}/validate", "awa", Demande().ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal(200, ok.Statut);
        Assert.Empty(ok.Json!["errors"]!.AsArray());
        var requis = a.Appeler("POST", $"{Demandes}/validate", "awa", Demande(d => d["urgence"] = "URGENTE").ToJsonString(), Q(("transition", "soumettre")));
        Assert.Equal(["requiredIf"], requis.Json!["errors"]!.AsArray().Select(e => (string)e!["code"]!));
        Assert.Equal(409, a.Appeler("POST", $"{Demandes}/validate", "awa", Demande(d => d["lignes"] = new JsonArray()).ToJsonString(), Q(("transition", "soumettre"))).Statut);
        Assert.Equal(avant, (NombreDeDemandes(), Evenements()));
        // Un enregistrement existant ne se valide pas avec une transition enchaînée.
        var cree = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString()).Json!["id"]!.GetValue<string>();
        Assert.Equal(400, a.Appeler("POST", $"{Demandes}/validate", "awa", $$"""{"id":"{{cree}}","objet":"x"}""", Q(("transition", "soumettre"))).Statut);
    }

    // ------------------------------------------------------------------ validation d'une étape

    private List<(string, int?)> ParEtape(JsonObject corps, int n) =>
        a.Appeler("POST", Etape, "awa", corps.ToJsonString(), Q(("step", n.ToString()))).Json!["errors"]!.AsArray()
            .Select(e => ((string?)e!["rule"] ?? $"{e["path"]}:{e["code"]}", e["step"] is JsonValue v ? v.GetValue<int>() : (int?)null)).ToList();

    [Fact]
    public void Etape_de_chaque_erreur_exemple_du_contrat()
    {
        var serveurs = Demande(d =>
        {
            d["categorie"] = a.Id("achats:CategorieAchat", "FOUR");
            d["lignes"] = JsonNode.Parse("""[{"designation":"Serveur","quantite":4,"prixUnitaire":1000000},{"designation":"serveur","quantite":0,"prixUnitaire":1}]""");
        });
        Assert.Empty(ParEtape(serveurs, 1));
        List<(string, int?)> deux = [("achats:plafondCategorie", 2), ("lignes.1.quantite:greaterThan", 2)];
        Assert.Equal(deux, ParEtape(serveurs, 2));
        Assert.Equal(deux, ParEtape(serveurs, 3));
        // Dernière étape : tout ce que …/validate rend, dans le même ordre, dont la règle à implémenter (étape null).
        var tout = a.Appeler("POST", $"{Demandes}/validate", "awa", serveurs.ToJsonString()).Json!["errors"]!.AsArray().Count;
        var quatre = ParEtape(serveurs, 4);
        Assert.Equal([("achats:lignesSansDoublon", null), .. deux], quatre);
        Assert.Equal(tout, quatre.Count);
    }

    [Fact]
    public void Etape_controles_dans_l_ordre()
    {
        Assert.Equal(404, a.Appeler("POST", "/api/screens/achats/inconnu/validate", "awa", "{}", Q(("step", "1"))).Statut);
        Assert.Equal(400, a.Appeler("POST", "/api/screens/achats/demande-list/validate", "awa", "{}", Q(("step", "1"))).Statut);
        foreach (var step in new string?[] { null, "", " ", "0", "5", "deux", "1.5", "-1", "+1", "1 2" })
            Assert.True(a.Appeler("POST", Etape, "awa", "{}", Q(("step", step))).Statut == 400, $"step={step}");
        Assert.Equal(400, a.Appeler("POST", Etape, "awa", "[]", Q(("step", "1"))).Statut);
        // Blancs autour ignorés, comme la référence.
        Assert.Equal(200, a.Appeler("POST", Etape, "awa", "{}", Q(("step", " 1 "))).Statut);
    }

    [Fact]
    public void Etape_en_modification_garde_les_valeurs_enregistrees()
    {
        var cree = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString()).Json!["id"]!.GetValue<string>();
        var r = a.Appeler("POST", Etape, "awa", $$"""{"id":"{{cree}}","objet":""}""", Q(("step", "1")));
        Assert.Equal(200, r.Statut);
        Assert.Equal([("objet", "required", (int?)1)],
            r.Json!["errors"]!.AsArray().Select(e => ((string)e!["path"]!, (string)e["code"]!, e["step"] is JsonValue v ? v.GetValue<int>() : (int?)null)));
    }

    // ------------------------------------------------------------------ conditions avec compositions

    private bool? DevisExige(JsonObject corps) =>
        a.Appeler("POST", "/api/screens/achats/demande-assistant/conditions", "awa", corps.ToJsonString()).Json!["conditions"]!["achats:devisExige"]?.GetValue<bool>();

    [Fact]
    public void Conditions_tiennent_compte_des_lignes_en_cours_de_saisie()
    {
        var avant = NombreDeDemandes();
        Assert.False(DevisExige(Demande()));
        Assert.True(DevisExige(Demande(d => d["lignes"] = JsonNode.Parse("""[{"designation":"Serveur","quantite":1,"prixUnitaire":1000000}]"""))));
        Assert.Equal(avant, NombreDeDemandes());

        var cree = a.Appeler("POST", Demandes, "awa", Demande().ToJsonString()).Json!["id"]!.GetValue<string>();
        Assert.False(DevisExige(new JsonObject { ["id"] = cree }));
        Assert.True(DevisExige(new JsonObject { ["id"] = cree, ["lignes"] = JsonNode.Parse("""[{"designation":"Serveur","quantite":2,"prixUnitaire":600000}]""") }));
        Assert.Equal(300000m, a.Appeler("GET", $"{Demandes}/{cree}", "awa").Json!["total"]!.GetValue<decimal>());
    }

    // ------------------------------------------------------------------ calendrier dans /api/meta/app

    private static bool Contient(JsonNode? noeud, string id) => noeud switch
    {
        JsonObject o => (o["id"] is JsonValue v && v.TryGetValue<string>(out var x) && x == id) || o.Any(p => Contient(p.Value, id)),
        JsonArray l => l.Any(n => Contient(n, id)),
        _ => false,
    };

    private bool? PlanningServi(string persona)
    {
        var ecran = s.Appeler("GET", "/api/meta/app", persona).Json!["screens"]!["reservations:planning-salles"];
        return ecran is null ? null : Contient(ecran["content"], "planning");
    }

    [Fact]
    public void Calendrier_retire_a_qui_ne_lit_pas_sa_fin_partout()
    {
        Assert.True(PlanningServi("fatou"));
        Assert.Null(PlanningServi("awa"));
        Assert.False(PlanningServi("ibrahima"));
    }

    // ------------------------------------------------------------------ OpenAPI

    [Fact]
    public void OpenApi_decrit_transition_a_la_creation_defauts_et_etapes()
    {
        var doc = a.Appeler("GET", "/api/openapi.json", "awa").Json!;
        var schemas = doc["components"]!["schemas"]!.AsObject();
        Assert.True(schemas.ContainsKey("PermissionsCreation"));
        Assert.True(schemas.ContainsKey("ErreursEtape"));
        var creer = doc["paths"]![Demandes]!["post"]!;
        var transition = creer["parameters"]!.AsArray().Single(p => (string)p!["name"]! == "transition")!;
        Assert.Contains("soumettre", transition["schema"]!["enum"]!.AsArray().Select(t => (string)t!));
        Assert.NotNull(doc["paths"]![$"{Demandes}/validate"]!["post"]!["parameters"]);
        Assert.Contains("PermissionsCreation", doc["paths"]![$"{Demandes}/defaults"]!.ToJsonString());
        var etape = doc["paths"]![Etape]!["post"]!;
        Assert.Equal("validerEtape.achats.demande-assistant", (string)etape["operationId"]!);
        var step = etape["parameters"]!.AsArray().Single(p => (string)p!["name"]! == "step")!;
        Assert.Equal(4, step["schema"]!["maximum"]!.GetValue<int>());
    }

    // ------------------------------------------------------------------ écarts trouvés par la comparaison

    [Fact]
    public void Recherche_faite_de_blancs_cherchee_telle_quelle()
    {
        int Total(string? q) => a.Appeler("GET", "/api/data/achats/UniteMesure", "ibrahima", parametres: Q(("q", q))).Json!["total"]!.GetValue<int>();
        Assert.Equal(6, Total(""));
        Assert.Equal(0, Total(" "));
    }

    [Fact]
    public void Regroupement_refuse_sur_un_telephone_ou_une_adresse_web()
    {
        foreach (var membre in new[] { "telephone", "siteWeb" })
            Assert.Equal(400, a.Appeler("GET", "/api/data/achats/Fournisseur/aggregate", "ibrahima", parametres: Q(("group", membre), ("measure", "count"))).Statut);
        Assert.Equal(200, a.Appeler("GET", "/api/data/achats/Fournisseur/aggregate", "ibrahima", parametres: Q(("group", "email"), ("measure", "count"))).Statut);
    }

    [Fact]
    public void Corps_blanc_ou_illisible_refuse_avant_la_resolution()
    {
        Assert.Equal(400, a.Appeler("POST", "/api/rien", null, "  ").Statut);
        Assert.Equal(400, a.Appeler("POST", Demandes, null, "{").Statut);
        Assert.Equal(400, a.Appeler("PATCH", $"{Demandes}/x", "personne", " ").Statut);
        // Sans corps : la résolution habituelle.
        Assert.Equal(404, a.Appeler("POST", "/api/rien").Statut);
        Assert.Equal(401, a.Appeler("POST", Demandes, null, "{}").Statut);
    }
}
