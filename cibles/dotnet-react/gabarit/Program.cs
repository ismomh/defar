using Defar.Socle.Configuration;

// Application « {{libelle}} » fabriquée par defar : le socle exécute le modèle résolu (defar/modele.json). Rien n'est
// engendré par entité ni par écran ; les seules classes propres à l'application sont les îlots de Ilots/.
var builder = WebApplication.CreateBuilder(args);
builder.AddDefar();
var app = builder.Build();
app.MapDefar();
app.Run();
