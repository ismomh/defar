using System.Text;
using Defar.Socle.Donnees;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Migrations;

/// <summary>
/// Bilan d'une migration écrite : le script, le nombre d'instructions appliquées d'office, et ce qui reste à
/// décider (une ligne par décision, le SQL proposé figurant en commentaire dans le script).
/// </summary>
public sealed record BilanMigration(bool Ecrite, string Sql, int Automatiques, IReadOnlyList<string> ADecider)
{
    /// <summary>Version des tables du système que la migration laisse dans la base (<see cref="SchemaSql.VersionSysteme"/>).</summary>
    public int Systeme { get; init; } = SchemaSql.VersionSysteme;
}

/// <summary>
/// Migrations de la base écrites depuis le modèle (docs/cibles/spring-react.md, « Migrations », reprise par
/// dotnet-react) : la première version crée le schéma complet ; une version suivante compare le schéma déduit du
/// modèle de la dernière migration à celui du modèle courant. Ce qui ajoute ou relâche est appliqué d'office
/// (tables, colonnes, index, clés étrangères, codes d'énumération ajoutés, obligation retirée) ; ce qui pourrait
/// détruire ou refuser des données (dont un index unique posé sur une colonne qui existait) reste en commentaire <c>-- À DÉCIDER : …</c> avec le SQL proposé, pour qu'un
/// humain le tranche en éditant la migration avant de la livrer (l'exécutant refuse une migration non tranchée).
/// </summary>
public static partial class Migration
{
    /// <summary>Début de la ligne d'en-tête qui donne la version des tables du système (« -- Tables du système : version 2. »).</summary>
    public const string EnteteSysteme = "Tables du système : version";

    [System.Text.RegularExpressions.GeneratedRegex(@"^--\s*Tables du système : version ([0-9]+)\.?\s*$", System.Text.RegularExpressions.RegexOptions.Multiline)]
    private static partial System.Text.RegularExpressions.Regex MotifSysteme();

    /// <summary>
    /// Version des tables du système qu'une migration dit avoir mises dans la base (ligne d'en-tête) ; 1 si elle ne le dit
    /// pas (migration écrite avant le 7 décembre 2026).
    /// </summary>
    public static int VersionSystemeDe(string sql)
    {
        var m = MotifSysteme().Match(sql.Normalize(NormalizationForm.FormC));
        return m.Success && int.TryParse(m.Groups[1].Value, out var v) ? v : 1;
    }

    /// <summary>Migration initiale : le schéma complet du modèle (<see cref="SchemaSql.Script(ModeleResolu)"/>).</summary>
    public static BilanMigration Initiale(ModeleResolu modele)
    {
        var instructions = SchemaSql.Instructions(modele);
        var sql = Entete(modele, "initiale", SchemaSql.VersionSysteme) + string.Concat(instructions.Select(i => i + ";\n"));
        return new BilanMigration(true, sql, instructions.Count, []);
    }

    /// <summary>
    /// Migration d'un modèle au suivant ; <see cref="BilanMigration.Ecrite"/> est faux si le schéma ne change pas.
    /// <paramref name="systemeAncien"/> : version des tables du système de la base (en-tête de la dernière migration) ; une
    /// version plus ancienne que celle du socle fait ajouter les tables qui manquent, même si le modèle n'a pas changé.
    /// </summary>
    public static BilanMigration Suivante(ModeleResolu ancien, ModeleResolu nouveau, int systemeAncien = SchemaSql.VersionSysteme)
    {
        var avant = SchemaSql.Schema(ancien, systemeAncien);
        var apres = SchemaSql.Schema(nouveau);
        var tables = new List<string>();
        var colonnes = new List<string>();
        var index = new List<string>();
        var cles = new List<string>();
        var decisions = new List<(string Raison, IReadOnlyList<string> Sql)>();
        void Decider(string raison, params string[] sql) => decisions.Add((raison, sql));

        if (avant.LangueDuTri != apres.LangueDuTri)
            Decider($"langue du tri changée ({avant.LangueDuTri} → {apres.LangueDuTri}) : la collation « {SchemaSql.Collation} » est à recréer, et les colonnes qui l'emploient à revoir",
                $"DROP COLLATION {G(SchemaSql.Collation)}", SchemaSql.CreationCollation(apres.LangueDuTri));

        var anciennes = avant.Tables.ToDictionary(t => t.Nom, StringComparer.Ordinal);
        var nouvelles = apres.Tables.ToDictionary(t => t.Nom, StringComparer.Ordinal);

        foreach (var table in apres.Tables)
        {
            if (!anciennes.TryGetValue(table.Nom, out var precedente))
            {
                tables.Add(SchemaSql.CreationTable(table));
                index.AddRange(table.Index.Select(i => SchemaSql.CreationIndex(table.Nom, i)));
                cles.AddRange(table.ClesEtrangeres.Select(c => SchemaSql.CreationCle(table.Nom, c)));
                continue;
            }
            Comparer(precedente, table, colonnes, index, cles, Decider);
        }
        foreach (var table in avant.Tables.Where(t => !nouvelles.ContainsKey(t.Nom)))
            Decider($"table « {table.Nom} » retirée du modèle : ses données seraient perdues", $"DROP TABLE {G(table.Nom)}");

        var automatiques = tables.Concat(colonnes).Concat(index).Concat(cles).ToList();
        if (automatiques.Count == 0 && decisions.Count == 0) return new BilanMigration(false, "", 0, []);

        var sb = new StringBuilder(Entete(nouveau, $"suivante (depuis la version {ancien.App.Version ?? "?"})", systemeAncien));
        foreach (var instruction in automatiques) sb.Append(instruction).Append(";\n");
        foreach (var (raison, sql) in decisions)
        {
            sb.Append('\n').Append(ExecutantMigrations.MarqueADecider).Append(' ').Append(raison).Append('\n');
            foreach (var instruction in sql)
            {
                if (instruction.StartsWith("--", StringComparison.Ordinal))
                {
                    sb.Append(instruction).Append('\n');
                    continue;
                }
                foreach (var ligne in (instruction + ";").Split('\n'))
                    sb.Append("-- ").Append(ligne).Append('\n');
            }
        }
        return new BilanMigration(true, sb.ToString(), automatiques.Count, decisions.Select(d => d.Raison).ToList());
    }

    private static void Comparer(TableSql avant, TableSql apres, List<string> colonnes, List<string> index, List<string> cles,
        Action<string, string[]> decider)
    {
        var t = G(apres.Nom);
        var anciennes = avant.Colonnes.ToDictionary(c => c.Nom, StringComparer.Ordinal);
        var nouvelles = apres.Colonnes.ToDictionary(c => c.Nom, StringComparer.Ordinal);
        var ajoutees = apres.Colonnes.Where(c => !anciennes.ContainsKey(c.Nom)).ToList();

        if (!avant.ClePrimaire.SequenceEqual(apres.ClePrimaire))
            decider($"table « {apres.Nom} » : clé primaire changée ({string.Join(", ", avant.ClePrimaire)} → {string.Join(", ", apres.ClePrimaire)})",
                [$"ALTER TABLE {t} DROP CONSTRAINT {G(apres.Nom + "_pkey")}", $"ALTER TABLE {t} ADD PRIMARY KEY ({string.Join(", ", apres.ClePrimaire.Select(G))})"]);

        foreach (var colonne in ajoutees)
        {
            // Une colonne obligatoire sans valeur par défaut ne s'ajoute pas à une table qui a des lignes.
            if (colonne.NonNul && colonne.Defaut is null)
                decider($"table « {apres.Nom} » : colonne obligatoire « {colonne.Nom} » sans valeur par défaut (refusée si la table a des lignes)",
                    [$"ALTER TABLE {t} ADD COLUMN {SchemaSql.DefinitionColonne(apres, colonne)}"]);
            else colonnes.Add($"ALTER TABLE {t} ADD COLUMN {SchemaSql.DefinitionColonne(apres, colonne)}");
        }

        foreach (var colonne in avant.Colonnes.Where(c => !nouvelles.ContainsKey(c.Nom)))
        {
            var indice = ajoutees.Where(a => a.Type == colonne.Type).Select(a => a.Nom).ToList();
            var sql = new List<string>();
            if (indice.Count > 0)
            {
                sql.Add($"-- si « {colonne.Nom} » est renommée en « {indice[0]} » (retirer alors l'ajout de « {indice[0]} » ci-dessus) :");
                sql.Add($"ALTER TABLE {t} RENAME COLUMN {G(colonne.Nom)} TO {G(indice[0])}");
                sql.Add("-- sinon :");
            }
            sql.Add($"ALTER TABLE {t} DROP COLUMN {G(colonne.Nom)}");
            decider($"table « {apres.Nom} » : colonne « {colonne.Nom} » retirée du modèle : ses données seraient perdues"
                    + (indice.Count > 0 ? $" (renommée en « {indice[0]} » ?)" : ""), [.. sql]);
        }

        foreach (var colonne in apres.Colonnes.Where(c => anciennes.ContainsKey(c.Nom)))
        {
            var precedente = anciennes[colonne.Nom];
            var c = G(colonne.Nom);
            if (precedente.Type != colonne.Type)
                decider($"table « {apres.Nom} » : type de « {colonne.Nom} » changé ({precedente.Type} → {colonne.Type})",
                    [$"ALTER TABLE {t} ALTER COLUMN {c} TYPE {colonne.Type} USING {c}::{colonne.Type}"]);
            if (precedente.NonNul && !colonne.NonNul) colonnes.Add($"ALTER TABLE {t} ALTER COLUMN {c} DROP NOT NULL");
            else if (!precedente.NonNul && colonne.NonNul)
                decider($"table « {apres.Nom} » : « {colonne.Nom} » devient obligatoire (refusé si une ligne n'a pas de valeur)",
                    [$"ALTER TABLE {t} ALTER COLUMN {c} SET NOT NULL"]);
            if (precedente.Defaut != colonne.Defaut)
                decider($"table « {apres.Nom} » : valeur par défaut de « {colonne.Nom} » changée ({precedente.Defaut ?? "aucune"} → {colonne.Defaut ?? "aucune"})",
                    [colonne.Defaut is null ? $"ALTER TABLE {t} ALTER COLUMN {c} DROP DEFAULT" : $"ALTER TABLE {t} ALTER COLUMN {c} SET DEFAULT {colonne.Defaut}"]);
            var codesAvant = precedente.Codes ?? [];
            var codesApres = colonne.Codes ?? [];
            if (!codesAvant.SequenceEqual(codesApres, StringComparer.Ordinal))
            {
                var contrainte = G(NomsSql.Objet("ck", apres.Nom, colonne.Nom));
                var remplacer = new List<string> { $"ALTER TABLE {t} DROP CONSTRAINT IF EXISTS {contrainte}" };
                if (colonne.Codes is not null)
                    remplacer.Add($"ALTER TABLE {t} ADD CONSTRAINT {contrainte} CHECK ({c} IN ({string.Join(", ", colonne.Codes.Select(x => $"'{Valeurs.Echapper(x)}'"))}))");
                var retires = codesAvant.Except(codesApres, StringComparer.Ordinal).ToList();
                if (retires.Count == 0 || precedente.Type != colonne.Type) colonnes.AddRange(remplacer);
                else
                    decider($"table « {apres.Nom} » : code(s) {string.Join(", ", retires.Select(r => $"« {r} »"))} retiré(s) de « {colonne.Nom} » (refusé si des lignes les portent)",
                        [.. remplacer]);
            }
        }

        var indexAvant = avant.Index.ToDictionary(i => i.Nom, StringComparer.Ordinal);
        var indexApres = apres.Index.ToDictionary(i => i.Nom, StringComparer.Ordinal);
        // Un index unique posé sur une colonne qui existait (attribut devenu unique, filtre des vivants changé) serait
        // refusé si des lignes portent la même valeur, comme un code retiré : à décider, avec le retrait de l'index qu'il
        // remplace sous le même nom. Sur une colonne nouvelle (vide), il s'applique d'office.
        bool UniqueSurColonneExistante(IndexSql i) => i.Unique && anciennes.ContainsKey(i.Colonne);
        foreach (var i in avant.Index.Where(i => !indexApres.TryGetValue(i.Nom, out var n) || n != i))
            if (nouvelles.ContainsKey(i.Colonne) && !(indexApres.TryGetValue(i.Nom, out var n) && UniqueSurColonneExistante(n)))
                index.Add($"DROP INDEX {G(i.Nom)}");
        foreach (var i in apres.Index.Where(i => !indexAvant.TryGetValue(i.Nom, out var a) || a != i))
        {
            if (!UniqueSurColonneExistante(i))
            {
                index.Add(SchemaSql.CreationIndex(apres.Nom, i));
                continue;
            }
            var remplace = indexAvant.ContainsKey(i.Nom);
            decider($"table « {apres.Nom} » : « {i.Colonne} » devient unique (refusé si des lignes portent la même valeur)",
                remplace ? [$"DROP INDEX {G(i.Nom)}", SchemaSql.CreationIndex(apres.Nom, i)] : [SchemaSql.CreationIndex(apres.Nom, i)]);
        }

        var clesAvant = avant.ClesEtrangeres.ToDictionary(k => k.Nom, StringComparer.Ordinal);
        var clesApres = apres.ClesEtrangeres.ToDictionary(k => k.Nom, StringComparer.Ordinal);
        foreach (var k in avant.ClesEtrangeres)
        {
            if (!nouvelles.ContainsKey(k.Colonne)) continue; // part avec la colonne (décision ci-dessus)
            if (!clesApres.TryGetValue(k.Nom, out var n)) cles.Add($"ALTER TABLE {t} DROP CONSTRAINT {G(k.Nom)}");
            else if (n != k)
                decider($"table « {apres.Nom} » : « {k.Colonne} » désigne maintenant « {n.Cible} » (au lieu de « {k.Cible} ») : les valeurs existantes seraient refusées",
                    [$"ALTER TABLE {t} DROP CONSTRAINT {G(k.Nom)}", SchemaSql.CreationCle(apres.Nom, n)]);
        }
        foreach (var k in apres.ClesEtrangeres.Where(k => !clesAvant.ContainsKey(k.Nom)))
            cles.Add(SchemaSql.CreationCle(apres.Nom, k));
    }

    private static string Entete(ModeleResolu modele, string nature, int systemeAncien) =>
        $"-- Migration {nature} de « {modele.App.Name} » {modele.App.Version ?? ""}\n" +
        "-- Écrite par le socle dotnet-react depuis le modèle résolu (Defar.Socle.Migrations) : ne pas modifier, sauf pour\n" +
        "-- trancher une ligne « À DÉCIDER » avant de livrer.\n" +
        (systemeAncien == SchemaSql.VersionSysteme ? "" : $"-- Tables du système mises à jour depuis la version {systemeAncien}.\n") +
        $"-- {EnteteSysteme} {SchemaSql.VersionSysteme}.\n";

    private static string G(string identifiant) => NomsSql.Guillemets(identifiant);
}
