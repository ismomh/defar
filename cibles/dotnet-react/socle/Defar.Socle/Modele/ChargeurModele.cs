using System.Text.Json.Nodes;

namespace Defar.Socle.Modele;

/// <summary>Le modèle résolu n'a pas la forme de docs/modele-resolu.md.</summary>
public sealed class ErreurModele(string message) : Exception(message);

/// <summary>Résultat d'un chargement : le modèle, et les propriétés rencontrées que la spécification ne décrit pas.</summary>
public sealed record ModeleCharge(ModeleResolu Modele, IReadOnlyList<string> ProprietesNonDecrites);

/// <summary>
/// Chargement de <c>defar-modele/1</c>. Chaque propriété lue est une propriété décrite par
/// docs/modele-resolu.md ; celles qui restent après lecture sont rendues dans
/// <see cref="ModeleCharge.ProprietesNonDecrites"/> (un trou de la spécification, ou un modèle plus récent
/// que le socle). Une propriété obligatoire absente ou mal typée lève <see cref="ErreurModele"/>.
/// </summary>
public static class ChargeurModele
{
    public static ModeleResolu Charger(string json) => ChargerAvecControle(json).Modele;

    public static ModeleCharge ChargerAvecControle(string json)
    {
        var racine = JsonNode.Parse(json) as JsonObject ?? throw new ErreurModele("le modèle résolu doit être un objet JSON");
        return ChargerAvecControle(racine);
    }

    public static ModeleCharge ChargerAvecControle(JsonObject racine)
    {
        var inconnues = new List<string>();
        var l = new Lecteur(racine, "", inconnues);
        var format = l.Texte("format");
        if (format != ModeleResolu.FormatAttendu)
            throw new ErreurModele($"format « {format} » non pris en charge (attendu : « {ModeleResolu.FormatAttendu} »)");

        var modele = new ModeleResolu(
            format,
            LireApp(l.Objet("app")),
            l.Dictionnaire("modules", (cle, o) => new ModuleModele(o.Texte("name"), o.Texte("label"), o.TexteOuNull("version"), o.Texte("origin"), o.TexteOuNull("description"))),
            l.Dictionnaire("roles", (cle, o) => new RoleApplicatif(o.Texte("name"), o.Texte("label"), o.Textes("includes"), o.TexteOuNull("description"))),
            l.Liste("menu", o => new GroupeMenu(o.Texte("group"), o.Liste("items", LireEntreeMenu))),
            l.Dictionnaire("enums", (cle, o) => new Enumeration(cle, o.Texte("label"), o.Liste("values", v => new ValeurEnum(v.Texte("code"), v.Texte("label"))))),
            l.Dictionnaire("entities", LireEntite),
            l.Dictionnaire("rules", LireRegle),
            l.Dictionnaire("moduleRoles", LireRoleModule),
            l.Dictionnaire("features", LireFonctionnalite),
            l.Dictionnaire("screens", (cle, o) => new Ecran(cle, o.Texte("module"), o.Texte("feature"), o.Texte("id"), o.TexteOuNull("title"),
                o.TexteOuNull("template"), o.TexteOuNull("entity"), o.Tableau("content") ?? [])),
            l.Liste("workflows", LireWorkflow),
            l.Dictionnaire("events", LireEvenement),
            l.Liste("subscriptions", o => new Abonnement(o.Texte("id"), o.Texte("module"), o.Texte("feature"), o.TexteOuNull("label"),
                o.Texte("event"), o.Noeud("when"), o.ObjetBrut("reaction") ?? throw new ErreurModele($"{o.Chemin}.reaction : obligatoire"))),
            l.Dictionnaire("notifications", LireNotification),
            l.Liste("elements", o => new ElementType(o.Texte("module"), o.TexteOuNull("feature"), o.TexteOuNull("file"), o.Texte("type"), o.Noeud("document"))),
            l.Liste("seed", o => new JeuDonnees(o.Texte("entity"), o.Tableau("rows") ?? [])),
            l.Liste("toImplement", o => new PartieAImplementer(o.Texte("element"), o.Texte("module"), o.Texte("kind"), o.Texte("usage"),
                o.TexteOuNull("entity"), o.TexteOuNull("description"), o.TexteOuNull("message"), o.TexteOuNull("event"),
                o.ObjetBrut("params"), o.TexteOuNull("source"), o.Noeud("inputs"), o.Noeud("outputs"))));
        l.Fin();
        return new ModeleCharge(modele, inconnues);
    }

    private static Application LireApp(Lecteur o)
    {
        var locale = o.Objet("locale");
        var auth = o.Objet("auth");
        var user = auth.ObjetOuNull("user");
        var app = new Application(
            o.Texte("name"), o.Texte("label"), o.TexteOuNull("version"), o.TexteOuNull("description"),
            new Locale(locale.Texte("language"), locale.Texte("timezone"), locale.TexteOuNull("currency")),
            o.ObjetBrut("designSystem") ?? [],
            o.ObjetBrut("target"),
            new Authentification(auth.TexteOuNull("provider"),
                user is null ? null : new UtilisateurAuth(user.Texte("entity"), user.Texte("login"), user.TexteOuNull("email"), user.TexteOuNull("claim")),
                auth.TexteOuNull("rolesClaim")));
        locale.Fin();
        user?.Fin();
        auth.Fin();
        return app;
    }

    private static EntreeMenu LireEntreeMenu(Lecteur o) =>
        new(o.Texte("id"), o.Texte("label"), o.TexteOuNull("icon"), o.TexteOuNull("category"), o.TexteOuNull("screen"), o.TexteOuNull("feature"));

    private static Entite LireEntite(string cle, Lecteur o)
    {
        var libelle = o.Objet("label");
        var comportements = o.Objet("behaviors");
        var entite = new Entite(
            cle, o.Texte("module"), o.Texte("name"),
            new LibelleEntite(libelle.Texte("singular"), libelle.Texte("plural")),
            o.TexteOuNull("description"), o.TexteOuNull("display"), o.TexteOuNull("key"), o.Booleen("referenceList"),
            new Comportements(comportements.Booleen("audit", true), comportements.Booleen("softDelete", true),
                comportements.Booleen("optimisticLock", true), comportements.Booleen("history")),
            o.Dictionnaire("members", LireMembre),
            o.Liste("constraints", c => new Contrainte(c.Texte("rule"), c.TexteOuNull("field"), c.TexteOuNull("than"), c.TexteOuNull("message"),
                c.TexteOuNull("description"), c.Noeud("when"), c.Noeud("expr"), c.Noeud("value"), c.Noeud("min"), c.Noeud("max"), c.TextesOuNull("fields"))),
            o.Textes("validations"),
            o.Textes("workflows"));
        libelle.Fin();
        comportements.Fin();
        return entite;
    }

    private static Membre LireMembre(string cle, Lecteur o)
    {
        var kind = o.Texte("kind");
        var nom = o.Texte("name");
        if (nom != cle) throw new ErreurModele($"{o.Chemin} : le nom « {nom} » ne correspond pas à la clé");
        var label = o.Texte("label");
        var description = o.TexteOuNull("description");
        var aide = o.TexteOuNull("help");
        var requis = o.Booleen("required");
        var lectureSeule = o.Booleen("readOnly");
        var cache = o.Booleen("hidden");
        Defaut? defaut = null;
        if (o.Noeud("default") is { } d)
            defaut = d is JsonObject objet && objet.Count == 1 && objet.ContainsKey("expr") ? new Defaut(null, objet["expr"]) : new Defaut(d, null);
        switch (kind)
        {
            case "attribute":
                Calcul? calcul = null;
                if (o.ObjetOuNull("computed") is { } c)
                {
                    calcul = new Calcul(c.Noeud("expr"), c.Booleen("toImplement"), c.TexteOuNull("element"), c.TexteOuNull("description"));
                    c.Fin();
                }
                var options = new OptionsAttribut(
                    o.Booleen("unique"), o.EntierOuNull("maxLength"), o.Noeud("min"), o.Noeud("max"), o.TexteOuNull("pattern"),
                    o.Booleen("notInPast"), o.EntierOuNull("scale"), o.EntierOuNull("precision"), o.TexteOuNull("currency"),
                    o.Booleen("multiline"), o.Noeud("accept"), o.Noeud("maxSize"));
                return new Attribut(nom, label, description, aide, requis, lectureSeule, cache, defaut,
                    o.Texte("type"), o.TexteOuNull("enum"), o.Booleen("state"), calcul, options);
            case "relation":
                return new Relation(nom, label, description, aide, requis, lectureSeule, cache, defaut,
                    o.Texte("relation"), o.Texte("target"), o.TexteOuNull("inverse"), o.Booleen("composition"), o.Booleen("reference"));
            default:
                throw new ErreurModele($"{o.Chemin}.kind : « {kind} » inconnu (attribute ou relation)");
        }
    }

    private static Regle LireRegle(string cle, Lecteur o)
    {
        var parametres = o.DictionnaireOuVide("params", (n, p) => new ParametreRegle(p.Booleen("required"), p.Booleen("field"), p.TexteOuNull("description")));
        return new Regle(cle, o.Texte("name"), o.Texte("kind"), o.Texte("usage"), o.Booleen("platform"),
            o.TexteOuNull("module"), o.TexteOuNull("feature"), o.TexteOuNull("entity"), o.TexteOuNull("label"), o.TexteOuNull("description"),
            o.TexteOuNull("message"), o.Noeud("expr"), o.TexteOuNull("rule"), o.ObjetBrut("with"), o.TexteOuNull("element"),
            o.TexteOuNull("source"), parametres);
    }

    private static RoleModule LireRoleModule(string cle, Lecteur o) =>
        new(cle, o.Texte("module"), o.Texte("name"), o.Texte("label"), o.TexteOuNull("description"), o.Textes("features"),
            o.Dictionnaire("entities", (e, d) =>
            {
                FiltreRole? filtre = null;
                if (d.ObjetOuNull("filter") is { } f)
                {
                    filtre = new FiltreRole(f.Noeud("expr"), f.TexteOuNull("rule"), f.ObjetBrut("with"), f.Booleen("toImplement"),
                        f.TexteOuNull("element"), f.TexteOuNull("description"));
                    f.Fin();
                }
                return new DroitEntite(d.Texte("access"), d.Booleen("create"), d.Booleen("update"), d.Booleen("delete"),
                    d.TextesParCle("attributes"), filtre);
            }));

    private static Fonctionnalite LireFonctionnalite(string cle, Lecteur o) =>
        new(cle, o.Texte("module"), o.Texte("name"), o.Texte("label"), o.TexteOuNull("description"), o.Textes("screens"),
            o.Liste("menu", LireEntreeMenu),
            o.ListeBrute("api", a => new OperationApi(
                a["id"]?.GetValue<string>() ?? throw new ErreurModele($"{o.Chemin}.api : id obligatoire"),
                a["label"]?.GetValue<string>(), a["operation"]?.GetValue<string>() ?? throw new ErreurModele($"{o.Chemin}.api : operation obligatoire"),
                a["entity"]?.GetValue<string>(), a["visibility"]?.GetValue<string>() ?? "internal", a["transition"]?.GetValue<string>(), a)));

    private static Workflow LireWorkflow(Lecteur o) =>
        new(o.Texte("id"), o.Texte("module"), o.Texte("feature"), o.TexteOuNull("label"), o.Texte("entity"), o.Texte("stateField"),
            o.Texte("initial"), o.Textes("final"), o.Textes("editableStates"),
            o.Liste("transitions", t => new Transition(t.Texte("id"), t.Texte("label"), t.Textes("from"), t.Texte("to"), t.Textes("roles"),
                t.Noeud("when"), t.Textes("requires"), t.TexteOuNull("approval"), t.Tableau("onComplete") ?? [])),
            o.DictionnaireOuVide("approvals", (id, c) => new Circuit(c.Texte("id"), c.Texte("label"), c.Texte("mode"), c.Texte("quorum"),
                c.TexteOuNull("onReject"), c.Texte("onNoApprover"), c.Booleen("allowSelfApproval"),
                c.Liste("steps", s => new EtapeCircuit(s.TexteOuNull("label"), s.ObjetBrut("approver") ?? throw new ErreurModele($"{s.Chemin}.approver : obligatoire"),
                    s.TexteOuNull("timeout"), s.TexteOuNull("onTimeout"), s.Noeud("when"), s.ObjetBrut("escalateTo"))))));

    private static Evenement LireEvenement(string cle, Lecteur o)
    {
        CycleDeVie? cycle = null;
        if (o.ObjetOuNull("lifecycle") is { } c)
        {
            cycle = new CycleDeVie(c.Texte("on"), c.TextesOuNull("fields"));
            c.Fin();
        }
        return new Evenement(cle, o.Texte("module"), o.Texte("name"), o.Texte("label"), o.TexteOuNull("description"), o.EntierOuNull("version"),
            o.TexteOuNull("entity"),
            o.DictionnaireOuVide("payload", (n, p) => new ChampCharge(p.Texte("type"), p.TexteOuNull("from"), p.Booleen("required"), p.TexteOuNull("description"))),
            cycle, o.Booleen("exported"), o.Booleen("external"), o.ObjetBrut("delivery"));
    }

    private static ModeleNotification LireNotification(string cle, Lecteur o) =>
        new(cle, o.Texte("id"), o.TexteOuNull("module"), o.Booleen("builtin"), o.Texte("label"), o.TexteOuNull("entity"), o.TexteOuNull("event"),
            o.TexteOuNull("screen"), o.Textes("channels"), o.TexteOuNull("subject") ?? "", o.TexteOuNull("body") ?? "");
}

/// <summary>Lit un objet JSON en notant les propriétés lues ; <see cref="Fin"/> relève les autres.</summary>
internal sealed class Lecteur(JsonObject objet, string chemin, List<string> inconnues)
{
    private readonly HashSet<string> lues = new(StringComparer.Ordinal);
    public string Chemin { get; } = chemin;

    private JsonNode? Prendre(string cle)
    {
        lues.Add(cle);
        return objet.TryGetPropertyValue(cle, out var v) ? v : null;
    }

    private string Sous(string cle) => Chemin.Length == 0 ? cle : $"{Chemin}.{cle}";

    public void Fin()
    {
        foreach (var (cle, _) in objet)
            if (!lues.Contains(cle)) inconnues.Add(Sous(cle));
    }

    public JsonNode? Noeud(string cle) => Prendre(cle);

    public string Texte(string cle) =>
        TexteOuNull(cle) ?? throw new ErreurModele($"{Sous(cle)} : texte obligatoire");

    public string? TexteOuNull(string cle) => Prendre(cle) switch
    {
        null => null,
        JsonValue v when v.TryGetValue<string>(out var s) => s,
        var autre => throw new ErreurModele($"{Sous(cle)} : texte attendu, et non {autre.ToJsonString()}"),
    };

    public bool Booleen(string cle, bool parDefaut = false) => Prendre(cle) switch
    {
        null => parDefaut,
        JsonValue v when v.TryGetValue<bool>(out var b) => b,
        var autre => throw new ErreurModele($"{Sous(cle)} : booléen attendu, et non {autre.ToJsonString()}"),
    };

    public int? EntierOuNull(string cle) => Prendre(cle) switch
    {
        null => null,
        JsonValue v when v.TryGetValue<int>(out var i) => i,
        JsonValue v when v.TryGetValue<System.Text.Json.JsonElement>(out var e) && e.TryGetInt32(out var j) => j,
        var autre => throw new ErreurModele($"{Sous(cle)} : entier attendu, et non {autre.ToJsonString()}"),
    };

    public IReadOnlyList<string> Textes(string cle) => TextesOuNull(cle) ?? [];

    public IReadOnlyList<string>? TextesOuNull(string cle) => Prendre(cle) switch
    {
        null => null,
        JsonArray t => t.Select((e, i) => e is JsonValue v && v.TryGetValue<string>(out var s) ? s
            : throw new ErreurModele($"{Sous(cle)}[{i}] : texte attendu")).ToList(),
        var autre => throw new ErreurModele($"{Sous(cle)} : liste de textes attendue, et non {autre.ToJsonString()}"),
    };

    public JsonObject? ObjetBrut(string cle) => Prendre(cle) switch
    {
        null => null,
        JsonObject o => o,
        var autre => throw new ErreurModele($"{Sous(cle)} : objet attendu, et non {autre.ToJsonString()}"),
    };

    public JsonArray? Tableau(string cle) => Prendre(cle) switch
    {
        null => null,
        JsonArray t => t,
        var autre => throw new ErreurModele($"{Sous(cle)} : liste attendue, et non {autre.ToJsonString()}"),
    };

    public Lecteur Objet(string cle) =>
        ObjetOuNull(cle) ?? throw new ErreurModele($"{Sous(cle)} : objet obligatoire");

    public Lecteur? ObjetOuNull(string cle) => ObjetBrut(cle) is { } o ? new Lecteur(o, Sous(cle), inconnues) : null;

    public IReadOnlyList<T> Liste<T>(string cle, Func<Lecteur, T> lire)
    {
        var t = Tableau(cle);
        if (t is null) return [];
        var resultat = new List<T>(t.Count);
        for (var i = 0; i < t.Count; i++)
        {
            if (t[i] is not JsonObject o) throw new ErreurModele($"{Sous(cle)}[{i}] : objet attendu");
            var l = new Lecteur(o, $"{Sous(cle)}[{i}]", inconnues);
            resultat.Add(lire(l));
            l.Fin();
        }
        return resultat;
    }

    /// <summary>Liste d'objets recopiés sans contrôle de leurs propriétés (opérations d'API : leur forme suit feature.json).</summary>
    public IReadOnlyList<T> ListeBrute<T>(string cle, Func<JsonObject, T> lire) =>
        (Tableau(cle) ?? []).Select((e, i) => e is JsonObject o ? lire(o) : throw new ErreurModele($"{Sous(cle)}[{i}] : objet attendu")).ToList();

    public IReadOnlyDictionary<string, T> Dictionnaire<T>(string cle, Func<string, Lecteur, T> lire)
    {
        if (ObjetBrut(cle) is not { } o) throw new ErreurModele($"{Sous(cle)} : objet obligatoire");
        return LireDictionnaire(o, cle, lire);
    }

    public IReadOnlyDictionary<string, T> DictionnaireOuVide<T>(string cle, Func<string, Lecteur, T> lire) =>
        ObjetBrut(cle) is { } o ? LireDictionnaire(o, cle, lire) : new OrderedDictionary<string, T>();

    /// <summary>Dictionnaire de textes (<c>attributes</c> d'un droit : membre → niveau).</summary>
    public IReadOnlyDictionary<string, string> TextesParCle(string cle)
    {
        var resultat = new OrderedDictionary<string, string>(StringComparer.Ordinal);
        if (ObjetBrut(cle) is not { } o) return resultat;
        foreach (var (k, v) in o)
            resultat[k] = v is JsonValue jv && jv.TryGetValue<string>(out var s) ? s : throw new ErreurModele($"{Sous(cle)}.{k} : texte attendu");
        return resultat;
    }

    private OrderedDictionary<string, T> LireDictionnaire<T>(JsonObject o, string cle, Func<string, Lecteur, T> lire)
    {
        var resultat = new OrderedDictionary<string, T>(StringComparer.Ordinal);
        foreach (var (k, v) in o)
        {
            if (v is not JsonObject sous) throw new ErreurModele($"{Sous(cle)}.{k} : objet attendu");
            var l = new Lecteur(sous, $"{Sous(cle)}.{k}", inconnues);
            resultat[k] = lire(k, l);
            l.Fin();
        }
        return resultat;
    }
}
