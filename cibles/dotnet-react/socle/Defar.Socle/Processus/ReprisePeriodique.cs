using Defar.Socle.Moteur;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Defar.Socle.Processus;

/// <summary>
/// Reprise périodique (docs/execution.md, « Échéances » ; « Événements ») : chaque minute, avec l'horloge réelle,
/// traite les échéances des circuits et livre les événements restés en attente (livreur interrompu, redémarrage).
/// Horloge figée (mode essai), elle ne fait rien : les échéances suivent alors <c>POST /api/essai/horloge</c> et la
/// livraison se fait dans l'appel, avant la réponse.
/// </summary>
public sealed class ReprisePeriodique(MoteurDonnees moteur, ILogger<ReprisePeriodique> journal) : BackgroundService
{
    public static readonly TimeSpan Periode = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken arret)
    {
        using var minuterie = new PeriodicTimer(Periode);
        while (await minuterie.WaitForNextTickAsync(arret))
        {
            if (moteur.Horloge.Figee) continue;
            try
            {
                moteur.Processus.Echeances();
                moteur.Processus.Livrer();
                if (moteur.Processus is MoteurProcessus { LivraisonInterrompue: { } interrompue })
                    journal.LogWarning(interrompue, "Livraison des événements interrompue (erreur transitoire) : nouvel essai dans une minute.");
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                journal.LogError(e, "Reprise périodique en échec : nouvel essai dans une minute.");
            }
        }
    }
}
