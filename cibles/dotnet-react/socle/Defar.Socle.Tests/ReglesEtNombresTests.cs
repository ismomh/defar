using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;

namespace Defar.Socle.Tests;

/// <summary>
/// Ce que les vecteurs ne fixent pas mais que la spécification demande : décimaux exacts, erreur
/// <c>depassement</c>, appel des règles nommées d'un modèle (paramètres évalués, chaînes transmises telles quelles).
/// </summary>
public class ReglesEtNombresTests
{
    private static readonly ContexteEvaluation Contexte = new(Instant.FromUtc(2027, 1, 11, 9, 0));

    private static object? Evaluer(string expression, string donnees = "{}", ContexteEvaluation? contexte = null) =>
        Evaluateur.Evaluer(JsonNode.Parse(expression), Valeurs.Lire(donnees), contexte ?? Contexte);

    [Fact]
    public void Decimaux_exacts()
    {
        Assert.Equal(true, Evaluer("""{ "==": [{ "+": [0.1, 0.2] }, 0.3] }"""));
        Assert.Equal(0.3m, Evaluer("""{ "+": [0.1, 0.2] }"""));
        Assert.Equal("0.3", Valeurs.EcrireNombre((decimal)Evaluer("""{ "*": [0.1, 3] }""")!));
        Assert.Equal(true, Evaluer("""{ "==": [{ "-": [1, 0.9] }, 0.1] }"""));
    }

    [Fact]
    public void Depassement()
    {
        var e = Assert.Throws<ErreurEvaluation>(() => Evaluer("""{ "*": [79228162514264337593543950335, 2] }"""));
        Assert.Equal("depassement", e.Code);
        var lecture = Assert.Throws<ErreurEvaluation>(() => Evaluer("""{ "+": [1e40, 1] }"""));
        Assert.Equal("depassement", lecture.Code);
    }

    /// <summary>Écarts réglés dans docs/expressions.md (voir AVANCEMENT.md, « Écarts de spécification »).</summary>
    [Fact]
    public void Heure_sans_secondes_et_substr_entier()
    {
        Assert.Equal(true, Evaluer("""{ "==": ["14:00", "14:00:00"] }"""));
        Assert.Equal(true, Evaluer("""{ "<": ["08:30", "17:00:00"] }"""));
        Assert.Equal(false, Evaluer("""{ "<": ["8:30:00", "17:00:00"] }""")); // pas une heure : un texte face à une heure
        Assert.Equal(true, Evaluer("""{ "==": ["2027-01-11T09:00Z", "2027-01-11T09:00:00Z"] }"""));
        Assert.Equal("ab", Evaluer("""{ "substr": ["😀ab", 1] }"""));
        Assert.Throws<ErreurEvaluation>(() => Evaluer("""{ "substr": ["abcdef", 1.5] }"""));
        Assert.Throws<ErreurEvaluation>(() => Evaluer("""{ "substr": ["abcdef", 1, 0.5] }"""));
    }

    /// <summary>Cas limites comparés en boîte noire à l'évaluateur de référence (src/evaluation.js) lors de la relecture.</summary>
    [Fact]
    public void Comme_la_reference_hors_vecteurs()
    {
        string Code(string expression) => Assert.Throws<ErreurEvaluation>(() => Evaluer(expression)).Code;
        Assert.Equal("operateur-inconnu", Code("""{ "if": [true, 1, { "heuresEntre": [] }] }"""));
        Assert.Equal("arite-operateur", Code("""{ "==": [1] }"""));
        Assert.Equal("arite-operateur", Code("""{ "rule": ["r", 1] }"""));
        Assert.Equal("type-operande", Code("""{ "+": ["1", 2] }"""));
        Assert.Equal("variable-invalide", Code("""{ "var": 1.5 }"""));
        Assert.Equal("variable-invalide", Code("""{ "missing": [true, "a"] }"""));
        Assert.Equal("regle-sans-registre", Code("""{ "rule": "r" }"""));
        Assert.Equal("depassement", Code("""{ "+": [1e-40, 0] }""")); // non nul, mais lu comme zéro par decimal
        Assert.Equal(true, Evaluer("""{ "==": ["2027-01-01T10:00+19:00", "2026-12-31T15:00:00Z"] }"""));
        Assert.Equal("2027-01-11T09:00:00.000Z", Evaluer("""{ "now": [] }"""));
        Assert.Equal("2027-01-11T09:00:00.123Z", Evaluer("""{ "now": [] }""", "{}",
            Contexte with { Maintenant = Instant.FromUtc(2027, 1, 11, 9, 0).PlusNanoseconds(123_456_789) }));
    }

    [Fact]
    public void Fuseau_inconnu_refuse()
    {
        var e = Assert.Throws<ErreurEvaluation>(() => Temps.Fuseau("Afrique/Dakar"));
        Assert.Equal("contexte-invalide", e.Code);
    }

    private static ContexteEvaluation ContexteGestionSalles(object? utilisateur)
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
        return Contexte with
        {
            Fuseau = Temps.Fuseau(modele.App.Locale.Timezone),
            Regles = new RegistreReglesModele(modele),
            Utilisateur = new UtilisateurEvaluation(utilisateur, new HashSet<string> { "reservations:demandeur" }),
        };
    }

    [Fact]
    public void Regle_expr_du_modele()
    {
        var contexte = ContexteGestionSalles(null);
        const string appel = """{ "rule": "reservations:capaciteMax" }""";
        Assert.Equal(true, Evaluer(appel, """{ "participants": 8, "salle": { "id": "s1", "capacite": 12 } }""", contexte));
        Assert.Equal(false, Evaluer(appel, """{ "participants": 15, "salle": { "id": "s1", "capacite": 12 } }""", contexte));
    }

    [Fact]
    public void Regle_call_vers_currentUser()
    {
        var awa = Valeurs.Lire("""{ "id": "a1", "matricule": "A001" }""");
        const string appel = """{ "rule": "reservations:mesReservations" }""";
        Assert.Equal(true, Evaluer(appel, """{ "demandeur": { "id": "a1" } }""", ContexteGestionSalles(awa)));
        Assert.Equal(false, Evaluer(appel, """{ "demandeur": { "id": "a2" } }""", ContexteGestionSalles(awa)));
        // Sans enregistrement lié, l'utilisateur ne désigne rien, pas même un demandeur vide.
        Assert.Equal(false, Evaluer(appel, """{ "demandeur": null }""", ContexteGestionSalles(null)));
        // Appel direct de la règle de la plateforme : le paramètre chaîne est un nom de champ.
        Assert.Equal(true, Evaluer("""{ "rule": ["currentUser", { "field": "demandeur" }] }""", """{ "demandeur": "a1" }""", ContexteGestionSalles(awa)));
    }

    [Fact]
    public void Regle_a_implementer_sans_implementation()
    {
        var e = Assert.Throws<ErreurEvaluation>(() => Evaluer("""{ "rule": "reservations:pasDeChevauchement" }""", "{}", ContexteGestionSalles(null)));
        Assert.Equal("not-implemented", e.Code);
    }

    [Fact]
    public void Parametres_evalues_sur_l_enregistrement()
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu("suivi-achats"));
        var contexte = Contexte with { Regles = new RegistreReglesModele(modele) };
        const string appel = """{ "rule": ["achats:montantAuMoins", { "seuil": { "var": "plafond" } }] }""";
        Assert.Equal(true, Evaluer(appel, """{ "total": 500, "plafond": 400 }""", contexte));
        Assert.Equal(false, Evaluer(appel, """{ "total": 300, "plafond": 400 }""", contexte));
        Assert.Equal(true, Evaluer("""{ "rule": "achats:soumissible" }""", """{ "total": 10, "urgence": "URGENTE" }""", contexte));
    }
}
