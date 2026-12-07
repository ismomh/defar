using Defar.Socle.Ilots;
using Defar.Socle.Json;

namespace Defar.Ilots.Achats;

/// <summary>
/// API achats:solder-demande (opération à implémenter) — « Solde la demande désignée par son identifiant : si elle
/// est commandée, elle passe à l'état « Reçue » ; dans tout autre état, ou si la demande n'existe pas, rien ne
/// change. Rend l'identifiant reçu, le statut de la demande après l'appel (vide si elle n'existe pas) et « soldee »
/// (vrai si l'appel l'a fait passer à « Reçue »). » Entrée <c>{ demande }</c> ; sortie <c>{ demande, statut, soldee }</c>.
/// </summary>
[Ilot("achats:api.solder-demande")]
public sealed class SolderDemande : IIlotApi
{
    public object? Appeler(ContexteIlot contexte)
    {
        var identifiant = (contexte.Entree as IReadOnlyDictionary<string, object?>)?.GetValueOrDefault("demande") as string;
        var demande = identifiant is null ? null : contexte.Donnees.Lire("DemandeAchat", identifiant);
        if (demande is null) return new Objet { ["demande"] = identifiant, ["statut"] = null, ["soldee"] = false };
        if (demande.GetValueOrDefault("statut") as string != "COMMANDEE")
            return new Objet { ["demande"] = identifiant, ["statut"] = demande.GetValueOrDefault("statut"), ["soldee"] = false };
        var apres = contexte.Donnees.Transition("DemandeAchat", identifiant!, "recevoir");
        return new Objet { ["demande"] = identifiant, ["statut"] = apres.GetValueOrDefault("statut"), ["soldee"] = true };
    }
}
