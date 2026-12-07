using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Api;
using Defar.Socle.Essai;

namespace Defar.Socle.Tests;

/// <summary>
/// gestion-salles servie par le routeur de l'API en mode essai (sans HTTP) : le moteur sur PostgreSQL, le jeu
/// d'essai, l'authentification Basic par persona.
/// </summary>
public sealed class ApiGestionSalles : IDisposable
{
    public ApplicationDeTest App { get; } = new("gestion-salles", "defar_api_gestion_salles");
    public ModeEssai Essai { get; }
    public Routeur Routeur { get; }
    public ApiDefar Api { get; }

    public ApiGestionSalles()
    {
        var source = JsonNode.Parse(Depot.ModeleResolu("gestion-salles"))!.AsObject();
        Essai = new ModeEssai(App.Moteur, App.Essai);
        Api = new ApiDefar(App.Moteur, source, essai: true);
        Routeur = ApiDefar.Routeur(Api, Essai, essai: true, Essai.Ajouter);
    }

    public void Dispose() => App.Dispose();
}

/// <summary>Une réponse du routeur, son corps relu en JSON.</summary>
public sealed record Rendu(int Statut, JsonNode? Json, Reponse Brute)
{
    public string? Entete(string nom) => Brute.Entetes is { } e && e.TryGetValue(nom, out var v) ? v : null;
    public string? Code => Json?["code"]?.GetValue<string>();
    public string? Detail => Json?["detail"]?.GetValue<string>();
}

/// <summary>
/// Contrat d'API (docs/contrat-api.md) sur gestion-salles, hors workflow : ordre de résolution des routes
/// (404, 405, 401), documents de problème RFC 9457, métadonnées, OpenAPI par utilisateur, données, agrégats,
/// fichiers, conditions d'affichage, points du mode essai.
/// </summary>
public class ApiGestionSallesTests : IClassFixture<ApiGestionSalles>
{
    private readonly ApiGestionSalles f;

    public ApiGestionSallesTests(ApiGestionSalles fixture)
    {
        f = fixture;
        Assert.Equal(200, Appeler("POST", "/api/essai/reinitialiser", corps: "{}").Statut);
    }

    private Rendu Appeler(string methode, string chemin, string? persona = null, string? corps = null,
        Dictionary<string, string?>? parametres = null, FichierRecu? fichier = null, Dictionary<string, string>? formulaire = null)
    {
        var reponse = f.Routeur.Traiter(new Requete
        {
            Methode = methode,
            Chemin = chemin,
            Parametres = parametres ?? new Dictionary<string, string?>(),
            Corps = corps is null ? null : Encoding.UTF8.GetBytes(corps),
            TypeContenu = corps is null ? null : "application/json",
            Autorisation = persona is null ? null : "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes(persona + ":x")),
            Fichier = fichier,
            Formulaire = formulaire ?? new Dictionary<string, string>(),
        });
        var octets = reponse.OctetsDuCorps();
        JsonNode? json = null;
        if (reponse.TypeContenu?.Contains("json") == true && octets.Length > 0) json = JsonNode.Parse(octets);
        return new Rendu(reponse.Statut, json, reponse);
    }

    private static void Probleme(Rendu r, int statut, string code)
    {
        Assert.Equal(statut, r.Statut);
        Assert.Equal(Reponse.TypeProbleme, r.Brute.TypeContenu);
        Assert.Equal($"https://fabrique.local/problems/{code}", r.Json!["type"]!.GetValue<string>());
        Assert.Equal(statut, r.Json["status"]!.GetValue<int>());
        Assert.Equal(code, r.Code);
        Assert.False(string.IsNullOrEmpty(r.Json["title"]?.GetValue<string>()));
        Assert.IsType<JsonArray>(r.Json["errors"]);
    }

    private string IdSalle(string nom) => f.App.Id("reservations:Salle", "nom", nom);

    // ------------------------------------------------------------------ routes

    [Theory]
    [InlineData("GET")]
    [InlineData("POST")]
    [InlineData("DELETE")]
    public void La_sonde_de_vie_repond_a_toute_methode_sans_authentification(string methode)
    {
        var r = Appeler(methode, "/sante");
        Assert.Equal(200, r.Statut);
        Assert.Equal("UP", r.Json!["status"]!.GetValue<string>());
    }

    [Fact]
    public void Un_chemin_inconnu_rend_404_avant_toute_authentification()
    {
        var r = Appeler("GET", "/api/inexistant");
        Probleme(r, 404, "not-found");
        Assert.Contains("chemin inconnu", r.Detail);
    }

    [Fact]
    public void Une_methode_non_admise_rend_405_avant_l_authentification()
    {
        var r = Appeler("PUT", "/api/data/reservations/Salle");
        Probleme(r, 405, "bad-request");
        Assert.Contains("PUT", r.Detail);
    }

    [Fact]
    public void Sans_identite_une_route_authentifiee_rend_401_avec_son_defi()
    {
        var r = Appeler("GET", "/api/meta/app");
        Probleme(r, 401, "unauthenticated");
        Assert.Equal("Basic realm=\"essai\", charset=\"UTF-8\"", r.Entete("WWW-Authenticate"));
    }

    [Fact]
    public void Une_persona_inconnue_est_refusee_et_le_login_vaut_la_persona()
    {
        Probleme(Appeler("GET", "/api/meta/session", "personne"), 401, "unauthenticated");
        var parLogin = Appeler("GET", "/api/meta/session", "A001");
        Assert.Equal(200, parLogin.Statut);
        Assert.Equal("awa", parLogin.Json!["id"]!.GetValue<string>());
    }

    // ------------------------------------------------------------------ métadonnées

    [Fact]
    public void Les_metadonnees_publiques_annoncent_l_essai()
    {
        var r = Appeler("GET", "/api/meta/public");
        Assert.Equal(200, r.Statut);
        Assert.True(r.Json!["trial"]!.GetValue<bool>());
        Assert.Equal("essai", r.Json["auth"]!["mode"]!.GetValue<string>());
        Assert.Equal("gestion-salles", r.Json["name"]!.GetValue<string>());
    }

    [Fact]
    public void Hors_essai_les_metadonnees_publiques_ne_parlent_pas_d_essai()
    {
        var source = JsonNode.Parse(Depot.ModeleResolu("gestion-salles"))!.AsObject();
        var api = new ApiDefar(f.App.Moteur, source, essai: false);
        var routeur = ApiDefar.Routeur(api, new SansAuthentification(), essai: false);
        var r = routeur.Traiter(new Requete { Methode = "GET", Chemin = "/api/meta/public" });
        var json = JsonNode.Parse(r.OctetsDuCorps())!;
        Assert.False(json["trial"]!.GetValue<bool>());
        Assert.Equal("oidc", json["auth"]!["mode"]!.GetValue<string>());
        // Hors essai, aucun point /api/essai/ n'existe et sans jeton tout est refusé.
        Assert.Equal(404, routeur.Traiter(new Requete { Methode = "GET", Chemin = "/api/essai/horloge" }).Statut);
        var refus = routeur.Traiter(new Requete { Methode = "GET", Chemin = "/api/meta/app", Autorisation = "Basic YXdhOng=" });
        Assert.Equal(401, refus.Statut);
        Assert.Equal("Bearer", refus.Entetes!["WWW-Authenticate"]);
    }

    [Fact]
    public void La_session_rend_l_identite_et_la_fiche_de_l_utilisateur()
    {
        var r = Appeler("GET", "/api/meta/session", "fatou").Json!;
        Assert.Equal("A003", r["login"]!.GetValue<string>());
        Assert.Equal(["agent", "gestionnaire-salles"], r["roles"]!.AsArray().Select(x => x!.GetValue<string>()).Order());
        Assert.Equal("rh-socle:Agent", r["userEntity"]!.GetValue<string>());
        Assert.Equal("Fatou Ndiaye", r["record"]!["_display"]!.GetValue<string>());
        Assert.Equal(["reservations:demandeur", "reservations:gestionnaire", "rh-socle:lecteur"],
            r["moduleRoles"]!.AsArray().Select(x => x!.GetValue<string>()));
    }

    [Fact]
    public void Le_modele_servi_depend_des_roles()
    {
        var awa = Appeler("GET", "/api/meta/app", "awa").Json!;
        var fatou = Appeler("GET", "/api/meta/app", "fatou").Json!;
        Assert.Equal("defar-meta/1", awa["format"]!.GetValue<string>());
        Assert.Null(awa["entities"]!["rh-socle:Agent"]);
        Assert.NotNull(fatou["entities"]!["rh-socle:Agent"]);
        Assert.False(awa["entities"]!["reservations:Salle"]!["create"]!.GetValue<bool>());
        Assert.True(fatou["entities"]!["reservations:Salle"]!["create"]!.GetValue<bool>());
        // Un membre calculé est servi en lecture seule.
        var duree = awa["entities"]!["reservations:Reservation"]!["members"]!["duree"]!;
        Assert.True(duree["computed"]!.GetValue<bool>());
        Assert.Equal("read", duree["access"]!.GetValue<string>());
    }

    [Fact]
    public void L_openapi_est_celui_de_l_utilisateur()
    {
        var awa = Appeler("GET", "/api/openapi.json", "awa").Json!;
        var fatou = Appeler("GET", "/api/openapi.json", "fatou").Json!;
        Assert.Equal("3.1.0", awa["openapi"]!.GetValue<string>());
        Assert.Null(awa["paths"]!["/api/data/reservations/Salle"]!["post"]);
        Assert.NotNull(fatou["paths"]!["/api/data/reservations/Salle"]!["post"]);
        Assert.Null(awa["paths"]!["/api/data/rh-socle/Agent"]);
        Assert.Equal("api.reservations.creer-reservation",
            awa["paths"]!["/api/services/reservations/creer-reservation"]!["post"]!["operationId"]!.GetValue<string>());
        // Les textes multilignes ne se regroupent pas.
        var groupe = awa["paths"]!["/api/data/reservations/Salle/aggregate"]!["get"]!["parameters"]![0]!["description"]!.GetValue<string>();
        Assert.EndsWith("Membres directs admis : nom, type, capacite, active.", groupe);
        Assert.Equal("essai", awa["components"]!["securitySchemes"]!.AsObject().Single().Key);
    }

    // ------------------------------------------------------------------ données

    [Fact]
    public void L_entite_inconnue_puis_le_corps_puis_les_droits()
    {
        Probleme(Appeler("POST", "/api/data/reservations/Inconnue", "awa", "[]"), 404, "not-found");
        var corps = Appeler("POST", "/api/data/reservations/Salle", "awa", "[]");
        Probleme(corps, 400, "bad-request");
        Assert.Equal("le corps de la requête est un objet JSON", corps.Detail);
        Probleme(Appeler("POST", "/api/data/reservations/Salle", "awa", "{\"nom\":\"X\"}"), 403, "forbidden");
        Probleme(Appeler("POST", "/api/data/reservations/Salle", "fatou", "{"), 400, "bad-request");
    }

    [Fact]
    public void Creer_lire_modifier_supprimer_une_salle()
    {
        var type = f.App.Id("reservations:TypeSalle", "code", "REUNION");
        var cree = Appeler("POST", "/api/data/reservations/Salle", "fatou", $$"""{"nom":"Kapok","type":"{{type}}","capacite":8}""");
        Assert.Equal(201, cree.Statut);
        var id = cree.Json!["id"]!.GetValue<string>();
        Assert.Equal("A003", cree.Json["_audit"]!["createdBy"]!["login"]!.GetValue<string>());
        Assert.False(string.IsNullOrEmpty(cree.Json["_audit"]!["createdBy"]!["label"]!.GetValue<string>()));

        var lu = Appeler("GET", $"/api/data/reservations/Salle/{id}", "awa");
        Assert.Equal(200, lu.Statut);
        Assert.Equal("Kapok", lu.Json!["nom"]!.GetValue<string>());
        Assert.False(lu.Json["_allowed"]!["update"]!.GetValue<bool>());

        var modifie = Appeler("PATCH", $"/api/data/reservations/Salle/{id}", "fatou", """{"capacite":10,"_version":1}""");
        Assert.Equal(200, modifie.Statut);
        Assert.Equal(10, modifie.Json!["capacite"]!.GetValue<int>());
        Probleme(Appeler("PATCH", $"/api/data/reservations/Salle/{id}", "fatou", """{"capacite":12,"_version":1}"""), 409, "conflict");

        Assert.Equal(204, Appeler("DELETE", $"/api/data/reservations/Salle/{id}", "fatou").Statut);
        Probleme(Appeler("GET", $"/api/data/reservations/Salle/{id}", "fatou"), 404, "not-found");
    }

    [Fact]
    public void Les_erreurs_de_validation_sont_rendues_ensemble()
    {
        var r = Appeler("POST", "/api/data/reservations/Salle", "fatou", "{}");
        Probleme(r, 422, "validation");
        var chemins = r.Json!["errors"]!.AsArray().Select(e => $"{e!["path"]}:{e["code"]}").ToList();
        Assert.Equal(["nom:required", "type:required", "capacite:required"], chemins);

        var blanc = Appeler("POST", "/api/data/reservations/Salle/validate", "fatou", """{"capacite":-1}""");
        Assert.Equal(200, blanc.Statut);
        Assert.Contains(blanc.Json!["errors"]!.AsArray(), e => e!["path"]!.GetValue<string>() == "capacite" && e["code"]!.GetValue<string>() == "min");
        Probleme(Appeler("POST", "/api/data/reservations/Salle/validate", "fatou", """{"inconnu":1}"""), 400, "bad-request");
    }

    [Fact]
    public void Les_listes_sont_paginees_et_cloisonnees()
    {
        var awa = Appeler("GET", "/api/data/reservations/Reservation", "awa").Json!;
        Assert.All(awa["items"]!.AsArray(), i => Assert.Equal("Awa Diop", i!["demandeur"]!["_display"]!.GetValue<string>()));
        Assert.Equal(20, awa["size"]!.GetValue<int>());
        var page = Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["size"] = "1", ["page"] = "2", ["sort"] = "nom" }).Json!;
        Assert.Single(page["items"]!.AsArray());
        Assert.Equal(2, page["page"]!.GetValue<int>());
        Probleme(Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["sort"] = "inconnu" }), 400, "bad-request");
        Probleme(Appeler("GET", "/api/data/rh-socle/Agent", "awa"), 403, "forbidden");
    }

    [Fact]
    public void Valeurs_par_defaut_et_agregats()
    {
        var defauts = Appeler("GET", "/api/data/reservations/Reservation/defaults", "awa");
        Assert.Equal(200, defauts.Statut);
        Assert.Null(defauts.Json!["id"]);

        var agregat = Appeler("GET", "/api/data/reservations/Salle/aggregate", "fatou",
            parametres: new() { ["group"] = "type", ["measure"] = "count", ["sort"] = "-count" });
        Assert.Equal(200, agregat.Statut);
        Probleme(Appeler("GET", "/api/data/reservations/Salle/aggregate", "fatou"), 400, "bad-request");
        Probleme(Appeler("GET", "/api/data/reservations/Salle/aggregate", "fatou", parametres: new() { ["group"] = "localisation", ["measure"] = "count" }), 400, "bad-request");
    }

    [Fact]
    public void Les_api_declarees_suivent_les_fonctionnalites()
    {
        Probleme(Appeler("GET", "/api/external/v1/reservations/reservations-validees", "awa"), 403, "forbidden");
        Assert.Equal(200, Appeler("GET", "/api/external/v1/reservations/reservations-validees", "fatou").Statut);
        Probleme(Appeler("GET", "/api/external/v2/reservations/reservations-validees", "fatou"), 404, "not-found");
        Probleme(Appeler("GET", "/api/services/reservations/inconnue", "awa"), 404, "not-found");
    }

    // ------------------------------------------------------------------ fichiers et conditions

    [Fact]
    public void Un_fichier_depose_se_relit_par_son_deposant_seulement()
    {
        Probleme(Appeler("POST", "/api/files", "fatou"), 400, "bad-request");
        var refuse = Appeler("POST", "/api/files", "fatou", fichier: new FichierRecu("plan.txt", "text/plain", [1, 2, 3]),
            formulaire: new() { ["entity"] = "reservations:Salle", ["attribute"] = "photo" });
        Probleme(refuse, 422, "validation");
        Assert.Equal("format", refuse.Json!["errors"]![0]!["code"]!.GetValue<string>());

        var depose = Appeler("POST", "/api/files", "fatou", fichier: new FichierRecu("plan.png", "image/png", [1, 2, 3]),
            formulaire: new() { ["entity"] = "reservations:Salle", ["attribute"] = "photo" });
        Assert.Equal(201, depose.Statut);
        var id = depose.Json!["id"]!.GetValue<string>();
        Assert.Equal(3, depose.Json["size"]!.GetValue<int>());

        var relu = Appeler("GET", $"/api/files/{id}", "fatou");
        Assert.Equal(200, relu.Statut);
        Assert.Equal("image/png", relu.Brute.TypeContenu);
        Assert.Equal([1, 2, 3], relu.Brute.Octets);
        Assert.Equal("inline; filename*=UTF-8''plan.png", relu.Entete("Content-Disposition"));
        Probleme(Appeler("GET", $"/api/files/{id}", "awa"), 404, "not-found");
    }

    [Fact]
    public void Les_conditions_d_un_ecran_inconnu_ou_ferme_sont_refusees()
    {
        Probleme(Appeler("POST", "/api/screens/reservations/inconnu/conditions", "awa", "{}"), 404, "not-found");
        Probleme(Appeler("POST", "/api/screens/reservations/salle-list/conditions", "awa", "{}"), 403, "forbidden");
        var r = Appeler("POST", "/api/screens/reservations/reservation-detail/conditions", "awa", "{}");
        Assert.Equal(200, r.Statut);
        Assert.IsType<JsonObject>(r.Json);
    }

    // ------------------------------------------------------------------ mode essai

    [Fact]
    public void L_horloge_d_essai_se_fige_avance_et_se_libere()
    {
        var depart = Appeler("GET", "/api/essai/horloge").Json!;
        Assert.True(depart["frozen"]!.GetValue<bool>());
        Assert.Equal("2027-01-04T08:00:00Z", depart["instant"]!.GetValue<string>());

        var avance = Appeler("POST", "/api/essai/horloge", corps: """{"avancer":"P1DT2H"}""").Json!;
        Assert.Equal("2027-01-05T10:00:00Z", avance["instant"]!.GetValue<string>());
        var fixe = Appeler("POST", "/api/essai/horloge", corps: """{"instant":"2027-03-01T09:00"}""").Json!;
        Assert.True(fixe["frozen"]!.GetValue<bool>());
        Probleme(Appeler("POST", "/api/essai/horloge", corps: """{"avancer":"P1X"}"""), 400, "bad-request");

        var libre = Appeler("POST", "/api/essai/horloge", corps: "{}").Json!;
        Assert.False(libre["frozen"]!.GetValue<bool>());
        Appeler("POST", "/api/essai/reinitialiser", corps: "{}");
        Assert.True(Appeler("GET", "/api/essai/horloge").Json!["frozen"]!.GetValue<bool>());
    }

    [Theory]
    // Relecture de la fin de l'étape 3 (écart de spécification 40) : comme la référence, le corps est un objet,
    // avancer présent (même null) est une durée à chiffres ASCII, instant un texte ou null ; une durée hors de portée
    // est refusée (avant : 500 pour « P١D », « P999999999999D », « PT9223372036854775807S » ; horloge libérée pour
    // { "avancer": null }, { "instant": 5 }, un corps vide ou null).
    [InlineData("")]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("""{"avancer":null}""")]
    [InlineData("""{"avancer":"P١D"}""")]
    [InlineData("""{"avancer":"P999999999999D"}""")]
    [InlineData("""{"avancer":"PT9223372036854775807S"}""")]
    [InlineData("""{"avancer":"P3000000D"}""")]
    [InlineData("""{"instant":5}""")]
    [InlineData("""{"instant":"x"}""")]
    public void L_horloge_d_essai_refuse_un_corps_mal_forme(string corps)
    {
        Appeler("POST", "/api/essai/reinitialiser", corps: "{}");
        Probleme(Appeler("POST", "/api/essai/horloge", corps: corps), 400, "bad-request");
        var horloge = Appeler("GET", "/api/essai/horloge").Json!;
        Assert.Equal(("2027-01-04T08:00:00Z", true), (horloge["instant"]!.GetValue<string>(), horloge["frozen"]!.GetValue<bool>()));
    }

    [Fact]
    public void Les_points_d_essai_servent_l_executeur_de_scenarios()
    {
        var personas = Appeler("GET", "/api/essai/personas").Json!["personas"]!;
        Assert.Equal("A001", personas["awa"]!["login"]!.GetValue<string>());

        var reinit = Appeler("POST", "/api/essai/reinitialiser", corps: """{"clock":"2027-02-01T08:00"}""").Json!;
        Assert.Equal("2027-02-01T08:00:00Z", reinit["instant"]!.GetValue<string>());
        Assert.NotNull(reinit["refs"]!["point-projet"]);

        var manquants = Appeler("GET", "/api/essai/non-implementes").Json!["items"]!.AsArray();
        Assert.Contains(manquants, i => i!["element"]!.GetValue<string>() == "reservations:rules.pasDeChevauchement");

        var observe = Appeler("POST", "/api/essai/observer", corps: $$"""{"entity":"reservations:Reservation","id":"{{f.App.Ref("point-projet")}}","paths":["statut","salle"]}""").Json!;
        Assert.True(observe["exists"]!.GetValue<bool>());
        Assert.Equal("SOUMISE", observe["values"]!["statut"]!.GetValue<string>());
        Assert.Equal("Baobab", observe["values"]!["salle"]!["_display"]!.GetValue<string>());

        Assert.Equal(0, Appeler("GET", "/api/essai/notifications", parametres: new() { ["depuis"] = "0" }).Json!["total"]!.GetValue<int>());
        Assert.Equal(IdSalle("Baobab"), observe["values"]!["salle"]!["id"]!.GetValue<string>());
    }

    // ------------------------------------------------------------------ écarts de la comparaison différentielle

    [Theory]
    [InlineData("""{"+":[1]}""", "+")]
    [InlineData("""{"map":[[1],{"var":""}]}""", "map")]
    [InlineData("""{"==":[{"var":["nom","x"]},"Baobab"]}""", "var")]
    public void Un_filtre_hors_du_sous_ensemble_traduisible_est_refuse_meme_constant(string filtre, string operateur)
    {
        var liste = Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["filter"] = filtre });
        Probleme(liste, 400, "bad-request");
        Assert.Contains($"« {operateur} »", liste.Detail);
        Probleme(Appeler("GET", "/api/data/reservations/Salle/aggregate", "awa", parametres: new() { ["measure"] = "count", ["filter"] = filtre }), 400, "bad-request");
    }

    [Fact]
    public void Un_filtre_illisible_se_refuse_avant_les_droits_d_une_liste_mais_apres_ceux_d_un_agregat()
    {
        var parametres = new Dictionary<string, string?> { ["filter"] = "{ illisible" };
        Probleme(Appeler("GET", "/api/data/rh-socle/Agent", "awa", parametres: parametres), 400, "bad-request");
        Probleme(Appeler("GET", "/api/data/reservations/Inconnue", "awa", parametres: parametres), 404, "not-found");
        Probleme(Appeler("GET", $"/api/data/reservations/Salle/{IdSalle("Baobab")}/reservations", "awa", parametres: parametres), 400, "bad-request");
        Probleme(Appeler("GET", "/api/data/rh-socle/Agent/aggregate", "awa", parametres: new() { ["measure"] = "count", ["filter"] = "{ illisible" }), 403, "forbidden");
    }

    [Fact]
    public void Une_mesure_sur_un_decimal_sans_echelle_declaree_a_l_echelle_zero()
    {
        var colonnes = Appeler("GET", "/api/data/reservations/Reservation/aggregate", "fatou",
            parametres: new() { ["measure"] = "sum:duree,avg:duree,min:duree,max:duree" }).Json!["columns"]!.AsArray();
        Assert.Equal([0, 2, 0, 0], colonnes.Select(c => c!["scale"]!.GetValue<int>()));
    }

    [Fact]
    public void Le_cote_non_porteur_est_ignore_a_la_creation_et_refuse_a_la_modification()
    {
        var type = f.App.Id("reservations:TypeSalle", "code", "REUNION");
        var creee = Appeler("POST", "/api/data/reservations/Salle", "fatou", corps: $$"""{"nom":"Kapok","type":"{{type}}","capacite":10,"reservations":[]}""");
        Assert.Equal(201, creee.Statut);
        var malFormee = Appeler("POST", "/api/data/reservations/Salle", "fatou", corps: """{"reservations":"pas-une-liste"}""");
        Probleme(malFormee, 422, "validation");
        Assert.Equal("reservations", malFormee.Json!["errors"]![0]!["path"]!.GetValue<string>());
        Assert.Equal("format", malFormee.Json["errors"]![0]!["code"]!.GetValue<string>());
        Probleme(Appeler("PATCH", $"/api/data/reservations/Salle/{IdSalle("Baobab")}", "fatou", corps: """{"reservations":[]}"""), 400, "bad-request");
    }
    // ------------------------------------------------------------------ relecture de la fin de l'étape 2

    private string IdType() =>
        Appeler("GET", "/api/data/reservations/TypeSalle", "fatou", parametres: new() { ["size"] = "1" }).Json!["items"]![0]!["id"]!.GetValue<string>();

    [Fact]
    public void Une_cle_repetee_dans_un_corps_ou_un_filtre_vaut_sa_derniere_valeur()
    {
        // Avant : 500 (« An item with the same key has already been added »), la référence garde la dernière valeur.
        var r = Appeler("POST", "/api/data/reservations/Salle", "fatou", $$"""{"nom":"Premier","nom":"Dernier","capacite":3,"type":"{{IdType()}}"}""");
        Assert.Equal(201, r.Statut);
        Assert.Equal("Dernier", r.Json!["nom"]!.GetValue<string>());
        var liste = Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["filter"] = """{"==":[1,1],"==":[1,2]}""" });
        Assert.Equal(200, liste.Statut);
        Assert.Equal(0, liste.Json!["total"]!.GetValue<int>());
        var agregat = Appeler("GET", "/api/data/reservations/Salle/aggregate", "fatou",
            parametres: new() { ["measure"] = "count", ["filter"] = """{"var":"nom","var":"active"}""" });
        Assert.Equal(200, agregat.Statut);
    }

    [Fact]
    public void Le_caractere_nul_est_refuse_a_l_ecriture_et_dans_un_filtre_et_ne_trouve_rien_en_recherche()
    {
        // Avant : 500 (PostgreSQL 22021 : invalid byte sequence for encoding "UTF8": 0x00).
        var r = Appeler("POST", "/api/data/reservations/Salle", "fatou", $$"""{"nom":"a\u0000b","capacite":3,"type":"{{IdType()}}"}""");
        Probleme(r, 422, "validation");
        Assert.Equal("nom", r.Json!["errors"]![0]!["path"]!.GetValue<string>());
        Assert.Equal("format", r.Json["errors"]![0]!["code"]!.GetValue<string>());
        var q = Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["q"] = "\0" });
        Assert.Equal(200, q.Statut);
        Assert.Equal(0, q.Json!["total"]!.GetValue<int>());
        Probleme(Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["filter"] = """{"==":[{"var":"nom"},"\u0000"]}""" }), 400, "bad-request");
        Probleme(Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["filter"] = """{"in":[{"var":"nom"},["a","\u0000"]]}""" }), 400, "bad-request");
        // Filet du magasin : un texte à lier qui contient U+0000 donne 400, jamais une erreur de la base.
        Probleme(Appeler("POST", "/api/essai/resoudre", corps: """{"entity":"reservations:Salle","key":"a\u0000"}"""), 400, "bad-request");
    }

    [Fact]
    public void Un_entier_hors_de_portee_est_mal_forme_et_non_range_vide()
    {
        // Avant : 201, et la capacité (obligatoire) rangée vide en silence.
        var r = Appeler("POST", "/api/data/reservations/Salle", "fatou", $$"""{"nom":"Immense","capacite":99999999999999999999,"type":"{{IdType()}}"}""");
        Probleme(r, 422, "validation");
        Assert.Equal("capacite", r.Json!["errors"]![0]!["path"]!.GetValue<string>());
        Assert.Equal("format", r.Json["errors"]![0]!["code"]!.GetValue<string>());
        Assert.Equal(201, Appeler("POST", "/api/data/reservations/Salle", "fatou", $$"""{"nom":"Grande","capacite":9223372036854775807,"type":"{{IdType()}}"}""").Statut);
    }

    [Fact]
    public void Fields_omet_un_chemin_vers_plusieurs_enregistrements_et_la_lecture_l_ignore()
    {
        // Avant : salle.reservations listait aussi les réservations des autres (invisibles pour awa).
        var baobab = IdSalle("Baobab");
        Assert.Equal(201, Appeler("POST", "/api/data/reservations/Reservation", "mariama",
            $$"""{"objet":"Entretien confidentiel","debut":"2027-01-06T10:00","fin":"2027-01-06T11:00","salle":"{{baobab}}"}""").Statut);
        var r = Appeler("GET", "/api/data/reservations/Reservation", "awa",
            parametres: new() { ["fields"] = "objet,salle.reservations,salle.type,salle.inconnu,salle.nom.x,salle._display" });
        Assert.Equal(200, r.Statut);
        Assert.DoesNotContain("Entretien confidentiel", r.Json!.ToJsonString());
        foreach (var item in r.Json!["items"]!.AsArray())
        {
            var salle = item!["salle"]!.AsObject();
            Assert.False(salle.ContainsKey("reservations"));
            Assert.True(salle.ContainsKey("type"));
            // Membre inconnu au-delà d'une relation : null, comme la référence.
            Assert.True(salle.ContainsKey("inconnu") && salle["inconnu"] is null);
            Assert.True(salle.ContainsKey("nom.x") && salle["nom.x"] is null);
            // _display et id restent servis (ils ne sont pas des membres, mais le lien les porte).
            Assert.False(string.IsNullOrEmpty(salle["_display"]?.GetValue<string>()));
            Assert.False(string.IsNullOrEmpty(salle["id"]?.GetValue<string>()));
        }
        // La lecture d'un enregistrement ignore fields (paramètre de liste).
        var id = r.Json!["items"]![0]!["id"]!.GetValue<string>();
        var lu = Appeler("GET", $"/api/data/reservations/Reservation/{id}", "awa", parametres: new() { ["fields"] = "objet" });
        Assert.True(lu.Json!.AsObject().ContainsKey("debut"));
    }

    [Fact]
    public void Filter_null_vaut_l_absence_de_filtre_et_un_filtre_d_api_declaree_illisible_rend_400()
    {
        var tout = Appeler("GET", "/api/data/reservations/Salle", "fatou").Json!["total"]!.GetValue<int>();
        Assert.Equal(tout, Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["filter"] = "null" }).Json!["total"]!.GetValue<int>());
        Assert.Equal(0, Appeler("GET", "/api/data/reservations/Salle", "fatou", parametres: new() { ["filter"] = "0" }).Json!["total"]!.GetValue<int>());
        // Avant : 500 (JsonException non rattrapée).
        Probleme(Appeler("GET", "/api/external/v1/reservations/reservations-validees", "ibrahima", parametres: new() { ["filter"] = "xx" }), 400, "bad-request");
        Assert.Equal(200, Appeler("GET", "/api/external/v1/reservations/reservations-validees", "ibrahima", parametres: new() { ["filter"] = "null" }).Statut);
    }
    [Fact]
    public void Un_depot_json_mal_type_rend_400_ou_404_et_jamais_500()
    {
        // Avant : 500 (« An element of type 'Number' cannot be converted to a 'System.String' »).
        Probleme(Appeler("POST", "/api/files", "fatou", """{"name":1,"content":"aGVsbG8="}"""), 400, "bad-request");
        Probleme(Appeler("POST", "/api/files", "fatou", """{"name":"a.txt","content":12}"""), 400, "bad-request");
        Probleme(Appeler("POST", "/api/files", "fatou", """{"name":"a.txt","content":"aGVsbG8=","contentType":5}"""), 400, "bad-request");
        Probleme(Appeler("POST", "/api/files", "fatou", """{"name":"a.txt","content":"aGVsbG8=","entity":5,"attribute":"photo"}"""), 404, "not-found");
        Probleme(Appeler("POST", "/api/files", "fatou", """{"name":"a\u0000.txt","content":"aGVsbG8="}"""), 400, "bad-request");
        Assert.Equal(201, Appeler("POST", "/api/files", "fatou", """{"name":"a.txt","content":"aGVsbG8=","contentType":"text/plain"}""").Statut);
    }

    [Fact]
    public void Un_tri_prefixe_par_plus_est_un_attribut_inconnu()
    {
        // Avant : « +nom » triait par nom (200) ; la grammaire n'a que « - » (contrat-api.md), la référence refuse.
        Probleme(Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["sort"] = "+nom" }), 400, "bad-request");
        Probleme(Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["sort"] = "nom,+capacite" }), 400, "bad-request");
        Assert.Equal(200, Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["sort"] = " -nom" }).Statut);
    }

    [Fact]
    public void Un_identifiant_se_compare_tel_quel()
    {
        // Avant : une autre écriture du même UUID (majuscules, sans tirets, accolades) désignait l'enregistrement
        // (Guid.TryParse) ; la référence compare les chaînes (identifiants opaques, contrat-api.md).
        var id = IdSalle("Baobab");
        Assert.Equal(200, Appeler("GET", $"/api/data/reservations/Salle/{id}", "awa").Statut);
        foreach (var autre in new[] { id.ToUpperInvariant(), id.Replace("-", ""), "{" + id + "}", "(" + id + ")" })
            Probleme(Appeler("GET", $"/api/data/reservations/Salle/{Uri.EscapeDataString(autre)}", "awa"), 404, "not-found");
        var r = Appeler("POST", "/api/data/reservations/Salle", "fatou", $$"""{"nom":"Copie","capacite":3,"type":"{{IdType().ToUpperInvariant()}}"}""");
        Probleme(r, 422, "validation");
        Assert.Equal("reference", r.Json!["errors"]![0]!["code"]!.GetValue<string>());
    }

    [Fact]
    public void La_somme_d_un_decimal_se_sert_a_l_echelle_de_sa_colonne()
    {
        // Avant : 2.5 sous une colonne d'échelle 0 (duree, calculée, décimal sans échelle) ; la référence sert 3.
        var salle = IdSalle("Fromager");
        foreach (var jour in new[] { "12", "13" })
            Assert.Equal(201, Appeler("POST", "/api/data/reservations/Reservation", "awa",
                $$"""{"objet":"Quart d'heure","debut":"2027-04-{{jour}}T09:00:00Z","fin":"2027-04-{{jour}}T10:15:00Z","salle":"{{salle}}"}""").Statut);
        var r = Appeler("GET", "/api/data/reservations/Reservation/aggregate", "awa", parametres: new()
        {
            ["measure"] = "sum:duree,avg:duree,max:duree",
            ["filter"] = """{"==":[{"var":"objet"},"Quart d'heure"]}""",
        });
        Assert.Equal(200, r.Statut);
        Assert.Equal(0, r.Json!["columns"]![0]!["scale"]!.GetValue<int>());
        var rangee = r.Json["rows"]![0]!;
        Assert.Equal("3", rangee["sum:duree"]!.ToJsonString());
        Assert.Equal("1.25", rangee["avg:duree"]!.ToJsonString());
        Assert.Equal("1.25", rangee["max:duree"]!.ToJsonString());
    }

    [Fact]
    public void Un_fichier_demande_un_nom_non_vide_et_un_type_admis_tel_quel()
    {
        // Avant : nom vide accepté (201) ; IMAGE/PNG et « image/png; charset=x » admis pour accept [image/png] ;
        // la référence refuse les trois.
        var png = Convert.ToBase64String(Convert.FromHexString("89504e470d0a1a0a"));
        Probleme(Appeler("POST", "/api/files", "fatou", $$"""{"name":"","contentType":"image/png","content":"{{png}}"}"""), 400, "bad-request");
        foreach (var type in new[] { "IMAGE/PNG", "image/png; charset=x", " image/png" })
        {
            var r = Appeler("POST", "/api/files", "fatou",
                $$"""{"name":"a.png","contentType":"{{type}}","content":"{{png}}","entity":"reservations:Salle","attribute":"photo"}""");
            Probleme(r, 422, "validation");
            Assert.Equal("format", r.Json!["errors"]![0]!["code"]!.GetValue<string>());
        }
        Assert.Equal(201, Appeler("POST", "/api/files", "fatou",
            $$"""{"name":"a.png","contentType":"image/png","content":"{{png}}","entity":"reservations:Salle","attribute":"photo"}""").Statut);
    }

    [Fact]
    public void Un_filtre_imbrique_se_lit_jusqu_a_256_niveaux_comme_un_corps()
    {
        // Avant : un filtre au-delà de 64 niveaux était illisible (400), un corps jusqu'à 256 ; la référence lit les deux.
        static string Imbrique(int n) => string.Concat(Enumerable.Repeat("""{"!":[""", n)) + "true" + string.Concat(Enumerable.Repeat("]}", n));
        var r = Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["filter"] = Imbrique(101) });
        Assert.Equal(200, r.Statut);
        Assert.Equal(0, r.Json!["total"]!.GetValue<int>());
        Assert.True(Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["filter"] = Imbrique(126) }).Json!["total"]!.GetValue<int>() > 0);
        Probleme(Appeler("GET", "/api/data/reservations/Salle", "awa", parametres: new() { ["filter"] = Imbrique(129) }), 400, "bad-request");
    }
}
