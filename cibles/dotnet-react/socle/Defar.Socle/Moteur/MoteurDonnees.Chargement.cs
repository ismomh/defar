using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using NodaTime;

namespace Defar.Socle.Moteur;

/// <summary>Enregistrement désigné par un nom <c>_ref</c> d'un jeu de données.</summary>
public sealed record Designe(string Entity, string Id);

// Chargement des données (docs/execution.md, « Chargement des données ») : données de référence, jeu d'essai,
// données d'un scénario ; sans contrôle de droits ni validation ni événement.
public sealed partial class MoteurDonnees
{
    private static readonly Guid EspaceDesIdentifiants = Guid.Parse("6f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0");
    private readonly Dictionary<string, Designe> references = new(StringComparer.Ordinal);

    /// <summary>Noms <c>_ref</c> chargés depuis la dernière réinitialisation.</summary>
    public IReadOnlyDictionary<string, Designe> References => references;

    /// <summary>Identifiant déterministe de forme v5 (RFC 9562, SHA-1) dérivé d'un nom.</summary>
    public static string IdentifiantDeterministe(string nom)
    {
        var espace = EspaceDesIdentifiants.ToByteArray(bigEndian: true);
        var octets = Encoding.UTF8.GetBytes(nom);
        var empreinte = SHA1.HashData([.. espace, .. octets]);
        var id = empreinte[..16];
        id[6] = (byte)((id[6] & 0x0F) | 0x50);
        id[8] = (byte)((id[8] & 0x3F) | 0x80);
        return new Guid(id, bigEndian: true).ToString("D");
    }

    /// <summary>
    /// Vide la base et recharge les données de référence (<c>seed</c>) puis <paramref name="jeux"/>, horloge figée
    /// à <paramref name="horloge"/> (ou rendue au temps réel si <c>null</c>).
    /// </summary>
    public IReadOnlyDictionary<string, Designe> Reinitialiser(Instant? horloge, IEnumerable<JeuDonnees>? jeux = null)
    {
        Horloge.Figer(horloge);
        Ilots.OublierAppels();
        return Magasin.Executer(() =>
        {
            Magasin.Vider();
            references.Clear();
            return Charger(Modele.Seed.Concat(jeux ?? []));
        });
    }

    /// <summary>
    /// Met l'application dans l'état d'un jeu d'essai (<c>trial.json</c> résolu : <c>clock</c>, <c>personas</c>,
    /// <c>data</c>) : annuaire des personas, horloge figée, données de référence et données de l'essai.
    /// </summary>
    public IReadOnlyDictionary<string, Designe> ChargerEssai(JsonObject essai)
    {
        Annuaire.Vider();
        foreach (var (_, noeud) in essai["personas"] as JsonObject ?? [])
        {
            if (noeud is not JsonObject persona) continue;
            var login = persona["login"]!.GetValue<string>();
            var libelle = persona["label"]?.GetValue<string>() ?? login;
            var roles = (persona["roles"] as JsonArray ?? []).Select(r => r!.GetValue<string>()).ToList();
            Annuaire.Inscrire(new PersonneAnnuaire(login, libelle, roles));
        }
        Instant? horloge = essai["clock"] is JsonValue c && c.TryGetValue<string>(out var s) ? Temps.LireInstant(s, Fuseau) : null;
        var jeux = (essai["data"] as JsonArray ?? []).OfType<JsonObject>()
            .Select(j => new JeuDonnees(j["entity"]!.GetValue<string>(), j["rows"] as JsonArray ?? [])).ToList();
        return Reinitialiser(horloge, jeux);
    }

    /// <summary>Session d'une personne de l'annuaire (persona du jeu d'essai).</summary>
    public Session SessionDe(string login)
    {
        var personne = Annuaire.Trouver(login) ?? throw new ArgumentException($"personne inconnue : « {login} »");
        return Session(personne.Login, personne.Libelle, personne.Roles);
    }

    private sealed record LigneACharger(Entite Entite, JsonObject Ligne, string Id, string? Parent, string? Lien);

    /// <summary>
    /// Charge des jeux <c>[{ entity, rows }]</c> ; rend la table des noms <c>_ref</c> chargés. Une ligne peut donner
    /// son identifiant (<c>id</c>, un UUID) : les vecteurs d'agrégats s'en servent pour fixer l'ordre des identifiants.
    /// </summary>
    public IReadOnlyDictionary<string, Designe> Charger(IEnumerable<JeuDonnees> jeux) => Executer(Moteur.Session.Systeme, op =>
    {
        var lignes = new List<LigneACharger>();
        var cles = new Dictionary<(string, string), string>();
        var rangs = new Dictionary<string, int>(StringComparer.Ordinal);
        var prevus = new HashSet<(string, string)>();

        // Première passe : identifiants, noms et clés de toutes les lignes (enfants compris).
        void Recenser(Entite e, JsonObject ligne, string? parent, string? lien, string? idImpose)
        {
            string id;
            var cle = e.Key is not null && e.Membre(e.Key) is Attribut a ? Cles.Canonique(a, Valeurs.DepuisJson(ligne[e.Key])) : null;
            if (idImpose is not null) id = idImpose;
            else if (ligne["id"] is JsonValue donne && donne.TryGetValue<string>(out var uuid) && IdentifiantRecu.Lire(uuid, out _)) id = uuid;
            else if (ligne["_ref"] is JsonValue r0 && r0.TryGetValue<string>(out var connu) && references.TryGetValue(connu, out var d0) && d0.Entity == e.Reference)
                id = d0.Id;
            else if (cle is not null && (cles.TryGetValue((e.Reference, cle), out var deja) || (deja = ParCle(op, e, cle)) is not null)) id = deja!;
            else if (ligne["_ref"] is JsonValue r && r.TryGetValue<string>(out var nom)) id = IdentifiantDeterministe($"{e.Reference}#ref:{nom}");
            else if (cle is not null) id = IdentifiantDeterministe($"{e.Reference}#cle:{cle}");
            else
            {
                rangs[e.Reference] = rangs.GetValueOrDefault(e.Reference) + 1;
                id = IdentifiantDeterministe($"{e.Reference}#rang:{rangs[e.Reference]}");
            }
            if (ligne["_ref"] is JsonValue r2 && r2.TryGetValue<string>(out var nom2)) references[nom2] = new Designe(e.Reference, id);
            if (cle is not null) cles[(e.Reference, cle)] = id;
            lignes.Add(new LigneACharger(e, ligne, id, parent, lien));
            prevus.Add((e.Reference, id));
            foreach (var composition in e.Relations.Where(x => x.Composition))
            {
                var enfants = ligne[composition.Name] switch
                {
                    JsonArray liste => liste.OfType<JsonObject>().ToList(),
                    JsonObject seul => [seul],
                    _ => [],
                };
                var cible = Modele.Entite(composition.Target);
                for (var i = 0; i < enfants.Count; i++)
                {
                    var idEnfant = enfants[i]["_ref"] is null && enfants[i]["id"] is null && (cible.Key is null || enfants[i][cible.Key] is null)
                        ? IdentifiantDeterministe($"{id}#{composition.Name}:{i}")
                        : null;
                    Recenser(cible, enfants[i], id, composition.Inverse, idEnfant);
                }
            }
        }
        foreach (var jeu in jeux)
        {
            var e = Modele.Entites.TryGetValue(jeu.Entity, out var x) ? x : throw ErreurMoteur.Requete($"jeu de données : entité inconnue « {jeu.Entity} »");
            foreach (var ligne in jeu.Rows.OfType<JsonObject>()) Recenser(e, ligne, null, null, null);
        }

        // Seconde passe : écriture.
        var charges = new List<(Entite, string)>();
        foreach (var (e, ligne, id, parent, lien) in lignes)
        {
            var existant = op.Magasin.Lire(e, id, supprimesAussi: true);
            var enregistrement = existant ?? new EnregistrementStocke { Id = id };
            enregistrement.Supprime = false;
            foreach (var membre in e.Membres)
            {
                if (membre is Attribut { EstCalcule: true } || membre is Relation { Composition: true }) continue;
                if (membre is Relation r && (r.Cardinalite == "oneToMany" || !Porteur.PorteLaRelation(e, r))) continue;
                if (membre.Name == lien)
                {
                    enregistrement.Valeurs[membre.Name] = parent;
                    continue;
                }
                if (!ligne.ContainsKey(membre.Name))
                {
                    if (existant is null) enregistrement.Valeurs[membre.Name] = Defaut(op, e, membre, enregistrement);
                    continue;
                }
                enregistrement.Valeurs[membre.Name] = ValeurChargee(op, e, membre, ligne[membre.Name], cles, prevus);
            }
            if (existant is null)
            {
                Auditer(op, enregistrement, creation: true);
                op.Magasin.Inserer(e, enregistrement);
            }
            else
            {
                enregistrement.Version++;
                Auditer(op, enregistrement, creation: false);
                op.Magasin.MettreAJour(e, enregistrement);
            }
            op.Oublier();
            charges.Add((e, id));
        }
        Processus.Charge(op, charges);
        return (IReadOnlyDictionary<string, Designe>)new Dictionary<string, Designe>(references, StringComparer.Ordinal);
    });

    private object? ValeurChargee(Operation op, Entite e, Membre membre, JsonNode? noeud, Dictionary<(string, string), string> cles, HashSet<(string, string)> prevus)
    {
        if (membre is Relation relation)
        {
            var cible = Modele.Entite(relation.Target);
            if (relation.VersUn) return noeud is null ? null : Designer(op, e, relation, cible, noeud, cles, prevus);
            if (noeud is not JsonArray liste) throw ErreurMoteur.Requete($"jeu de données « {e.Reference} » : « {membre.Name} » attend une liste");
            return liste.Select(n => (object?)Designer(op, e, relation, cible, n, cles, prevus)).ToList();
        }
        if (Convertir(op, membre, noeud, out var valeur) is { } message)
            throw ErreurMoteur.Requete($"jeu de données « {e.Reference} » : « {membre.Name} » : {message}");
        return valeur;
    }

    /// <summary>Une relation se renseigne par la clé métier de la cible (forme canonique), par <c>{ "ref": nom }</c> ou par un identifiant connu.</summary>
    private string Designer(Operation op, Entite e, Relation relation, Entite cible, JsonNode? noeud, Dictionary<(string, string), string> cles, HashSet<(string, string)> prevus)
    {
        string Echec(string quoi) => throw ErreurMoteur.Requete($"jeu de données « {e.Reference} » : « {relation.Name} » : {quoi} ne désigne aucun enregistrement de « {cible.Reference} »");
        if (noeud is JsonObject o)
        {
            if (o["ref"] is JsonValue r && r.TryGetValue<string>(out var nom))
                return references.TryGetValue(nom, out var d) && d.Entity == cible.Reference ? d.Id : Echec($"{{ ref: {nom} }}");
            if (o["id"] is JsonValue i && i.TryGetValue<string>(out var id) && (prevus.Contains((cible.Reference, id)) || op.Magasin.Lire(cible, id, true) is not null)) return id;
            return Echec(o.ToJsonString());
        }
        var valeur = Valeurs.DepuisJson(noeud);
        if (cible.Key is not null && cible.Membre(cible.Key) is Attribut cle && Cles.Canonique(cle, valeur) is { } canonique)
        {
            if (cles.TryGetValue((cible.Reference, canonique), out var trouve)) return trouve;
            if (ParCle(op, cible, canonique) is { } existant) return existant;
        }
        if (valeur is string s && IdentifiantRecu.Lire(s, out _) && (prevus.Contains((cible.Reference, s)) || op.Magasin.Lire(cible, s, true) is not null)) return s;
        return Echec(Valeurs.Apercu(valeur));
    }

    /// <summary>Enregistrement vivant d'une clé métier (forme canonique), ou <c>null</c>.</summary>
    private string? ParCle(Operation op, Entite e, string canonique)
    {
        if (e.Key is null || e.Membre(e.Key) is not Attribut cle || cle.EstCalcule) return null;
        var requete = new RequeteSql(e);
        var valeurBase = ConversionsSql.VersBase(cle, cle.Type == "integer" ? Valeurs.Nombre(canonique) : canonique, Fuseau);
        if (valeurBase is DBNull) return null;
        var p = requete.Parametre(valeurBase, ConversionsSql.TypeDe(cle));
        var ids = op.Magasin.Identifiants(requete, $"{requete.Alias}.{NomsSql.Guillemets(NomsSql.Colonne(cle))} = {p}", null, 1);
        return ids.Count > 0 ? ids[0] : null;
    }
}
