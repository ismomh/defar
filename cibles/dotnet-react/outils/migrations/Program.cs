using System.Text.Encodings.Web;
using System.Text.Json;
using Defar.Socle.Migrations;
using Defar.Socle.Modele;

// Outil des migrations (docs : cibles/dotnet-react/AVANCEMENT.md, « Migrations ») :
//   initiale <modele.json> <V1.sql>
//   suivante <ancien.json> <nouveau.json> <Vn.sql> [<version des tables du système de l'ancienne>]
// La dernière ligne de la sortie est le bilan JSON { ecrite, automatiques, aDecider, systeme } ; le fichier n'est écrit
// que si le schéma change (modèle, ou tables du système d'un socle plus récent).
static ModeleResolu Charger(string chemin) => ChargeurModele.Charger(File.ReadAllText(chemin));

BilanMigration bilan;
string fichier;
switch (args)
{
    case ["initiale", var modele, var sortie]:
        bilan = Migration.Initiale(Charger(modele));
        fichier = sortie;
        break;
    case ["suivante", var ancien, var nouveau, var sortie]:
        bilan = Migration.Suivante(Charger(ancien), Charger(nouveau));
        fichier = sortie;
        break;
    case ["suivante", var ancien, var nouveau, var sortie, var systeme] when int.TryParse(systeme, out var versionSysteme):
        bilan = Migration.Suivante(Charger(ancien), Charger(nouveau), versionSysteme);
        fichier = sortie;
        break;
    default:
        Console.Error.WriteLine("usage : initiale <modele.json> <V1.sql> | suivante <ancien.json> <nouveau.json> <Vn.sql> [<version système>]");
        return 2;
}
if (bilan.Ecrite)
{
    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(fichier))!);
    File.WriteAllText(fichier, bilan.Sql);
}
Console.WriteLine(JsonSerializer.Serialize(new { ecrite = bilan.Ecrite, automatiques = bilan.Automatiques, aDecider = bilan.ADecider, systeme = bilan.Systeme },
    new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
return 0;
