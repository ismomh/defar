using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Moteur;

/// <summary>Étapes d'un assistant servi à une session : leur nombre et l'étape de chaque membre lié (la première qui le lie).</summary>
public sealed record EtapesAssistant(int Nombre, IReadOnlyDictionary<string, int> EtapeDuMembre);

// Modèles d'écran calendrier et assistant (docs/execution.md, « Modèles d'écran : calendrier et assistant ») :
// validation d'une étape d'assistant, présence d'un calendrier dans /api/meta/app.
public sealed partial class MoteurDonnees
{
    private static readonly Regex Chiffres = new("^[0-9]+$", RegexOptions.CultureInvariant);

    /// <summary>
    /// Étapes du premier <c>wizard</c> du contenu d'un écran <b>servi à la session</b> (après retrait des composants à
    /// <c>roles</c>), ou <c>null</c> si l'écran n'en a pas. Membres d'une étape : le premier segment de chaque
    /// <c>bind</c> (chaîne ou liste) d'un composant de l'étape, et la <c>relation</c> d'un tableau (dont les
    /// <c>bind</c> désignent alors les membres des lignes) ; les <c>bind</c> propres d'un composant qui porte
    /// <c>entity</c> ne lient rien. Le contenu et les emplacements de tout composant se parcourent. Les étapes
    /// masquées par leur <c>when</c> comptent dans la numérotation. Composants <c>wizard</c> et <c>step</c>, ou leurs
    /// noms de balise <c>wf-wizard</c> et <c>wf-step</c>.
    /// </summary>
    public static EtapesAssistant? EtapesDeLAssistant(Session session, Ecran ecran)
    {
        var assistant = Servis(session, ecran.Content).FirstOrDefault(n => n.Type is "wizard" or "wf-wizard");
        if (assistant.Corps is null) return null;
        var etapes = (assistant.Corps["content"] as JsonArray ?? [])
            .OfType<JsonObject>().Where(n => n.Count == 1 && n.First().Key is "step" or "wf-step" && n.First().Value is JsonObject)
            .Select(n => (JsonObject)n.First().Value!).ToList();
        var etapeDuMembre = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < etapes.Count; i++)
            foreach (var membre in MembresLies(session, etapes[i]))
                etapeDuMembre.TryAdd(membre, i + 1);
        return new EtapesAssistant(etapes.Count, etapeDuMembre);
    }

    /// <summary>Nœuds servis à la session (un nœud à <c>roles</c> sans aucun de ses rôles de module est retiré avec son contenu), en profondeur, dans l'ordre.</summary>
    private static IEnumerable<(string Type, JsonObject Corps)> Servis(Session session, JsonNode? contenu)
    {
        foreach (var noeud in contenu as JsonArray ?? [])
        {
            if (noeud is not JsonObject { Count: 1 } o || o.First().Value is not JsonObject corps) continue;
            if (!Servi(session, corps)) continue;
            yield return (o.First().Key, corps);
            foreach (var enfant in Enfants(session, corps)) yield return enfant;
        }
    }

    private static IEnumerable<(string Type, JsonObject Corps)> Enfants(Session session, JsonObject corps)
    {
        foreach (var enfant in Servis(session, corps["content"])) yield return enfant;
        foreach (var (_, emplacement) in corps["slots"] as JsonObject ?? [])
            foreach (var enfant in Servis(session, emplacement)) yield return enfant;
    }

    private static bool Servi(Session session, JsonObject corps) =>
        session.EstSysteme || corps["roles"] is not JsonArray { Count: > 0 } roles
        || roles.Any(r => r is JsonValue v && v.TryGetValue<string>(out var role) && session.RolesModule.Contains(role));

    /// <summary>Membres liés par le contenu d'une étape, dans l'ordre du contenu.</summary>
    private static IEnumerable<string> MembresLies(Session session, JsonObject etape)
    {
        var membres = new List<string>();
        void Parcourir(JsonObject corps)
        {
            foreach (var noeud in new[] { corps["content"] }.Concat((corps["slots"] as JsonObject ?? []).Select(p => p.Value)))
                foreach (var enfant in noeud as JsonArray ?? [])
                {
                    if (enfant is not JsonObject { Count: 1 } o || o.First().Value is not JsonObject c || !Servi(session, c)) continue;
                    if (c["relation"] is JsonValue r && r.TryGetValue<string>(out var relation))
                        membres.Add(relation.Split('.')[0]);
                    else if (!c.ContainsKey("entity"))
                    switch (c["bind"])
                    {
                        case JsonValue v when v.TryGetValue<string>(out var lien):
                            membres.Add(lien.Split('.')[0]);
                            break;
                        case JsonArray liens:
                            foreach (var l in liens)
                                if (l is JsonValue lv && lv.TryGetValue<string>(out var s)) membres.Add(s.Split('.')[0]);
                            break;
                    }
                    Parcourir(c);
                }
        }
        Parcourir(etape);
        return membres;
    }

    /// <summary>
    /// <c>POST /api/screens/{module}/{écran}/validate?step=n</c> (contrat d'API, « Validation d'une étape ») : écran
    /// inconnu (<c>404</c>), fonctionnalité fermée (<c>403</c>), écran qui n'est pas un assistant (<c>400</c>),
    /// <c>step</c> absent, qui n'est pas un entier écrit en chiffres (blancs autour ignorés), ou hors de 1..N (<c>400</c>), corps qui n'est pas un
    /// objet (<c>400</c>, lu par <paramref name="lireCorps"/> à ce moment) ; puis la validation à blanc de
    /// <c>…/validate</c>, dont on ne garde que les erreurs jugeables à l'étape <c>n</c>, chacune avec son <c>step</c>.
    /// </summary>
    public Objet ValiderEtape(Session session, string reference, string? step, Func<JsonNode?> lireCorps)
    {
        if (!Modele.Ecrans.TryGetValue(reference, out var ecran)) throw ErreurMoteur.Introuvable($"écran inconnu : {reference}");
        if (!session.EstSysteme && !Droits.Fonctionnalites(Modele, session).Contains(ecran.Feature))
            throw ErreurMoteur.Interdit($"vous n'avez pas accès à l'écran {reference}");
        var etapes = ecran.Entity is null || ecran.Template != "wizard" ? null : EtapesDeLAssistant(session, ecran);
        if (etapes is null) throw ErreurMoteur.Requete($"« {reference} » n'est pas un assistant");
        // Blancs autour ignorés (comme la référence) ; puis des chiffres seulement.
        step = step?.Trim().Trim('\uFEFF').Trim();
        if (step is null || !Chiffres.IsMatch(step) || !int.TryParse(step, out var n) || n < 1 || n > etapes.Nombre)
            throw ErreurMoteur.Requete($"step : un numéro d'étape de 1 à {etapes.Nombre} est attendu");
        var corps = lireCorps() as JsonObject ?? throw ErreurMoteur.Requete("le corps de la requête est un objet JSON");

        var entite = Modele.Entite(ecran.Entity!);
        var rendues = new List<object?>();
        foreach (var erreur in ErreursDeValidation(session, ecran.Entity!, corps, null))
        {
            var etape = EtapeDe(entite, erreur, etapes);
            if (etape is null ? n != etapes.Nombre : etape > n) continue;
            var o = erreur.VersObjet();
            o["step"] = etape is null ? null : (decimal)etape.Value;
            rendues.Add(o);
        }
        return new Objet { ["errors"] = rendues };
    }

    /// <summary>
    /// Étape d'une erreur : la plus grande étape parmi les membres cités qui sont liés dans l'assistant ; <c>null</c> si
    /// les membres cités sont inconnus ou qu'aucun n'est lié. Une erreur de membre (valeur mal formée, obligatoire,
    /// options, erreur d'une ligne) cite le premier segment de son chemin.
    /// </summary>
    private static int? EtapeDe(Entite entite, ErreurChamp erreur, EtapesAssistant etapes)
    {
        if (erreur.CitesInconnus) return null;
        var cites = erreur.Cites ?? (erreur.Path.Length == 0 ? [] : [erreur.Path.Split('.')[0]]);
        int? etape = null;
        foreach (var membre in cites)
            if (entite.Membre(membre) is not null && etapes.EtapeDuMembre.TryGetValue(membre, out var k) && (etape is null || k > etape))
                etape = k;
        return etape;
    }

    /// <summary>
    /// Un composant <c>calendar</c> est-il servi à la session (contrat d'API, « Calendrier ») ? Il faut un rôle sur son
    /// entité, le premier membre de <c>from</c> et de <c>to</c> lisible partout (niveau autre que <c>none</c> pour chacun
    /// de ses rôles), et <c>lane</c> lisible selon la règle des listes (premier membre par au moins un rôle, la suite
    /// comme un chemin à travers les relations).
    /// </summary>
    public bool CalendrierServi(Session session, string? entite, JsonObject corps)
    {
        if (session.EstSysteme) return true;
        if (entite is null || !Modele.Entites.TryGetValue(entite, out var e)) return false;
        var roles = Droits.RolesSur(Modele, session, e);
        if (roles.Count == 0) return false;
        foreach (var cle in new[] { "from", "to" })
            if (corps[cle] is JsonValue v && v.TryGetValue<string>(out var chemin) && Droits.NiveauPartout(roles, chemin.Split('.')[0]) < Niveau.Lecture)
                return false;
        if (corps["lane"] is not JsonValue l || !l.TryGetValue<string>(out var ligne)) return true;
        if (Droits.NiveauEntite(roles, ligne.Split('.')[0]) < Niveau.Lecture) return false;
        return !ligne.Contains('.') || Executer(session, op => SuiteIllisible(op, e, ligne, partout: false) is null);
    }
}
