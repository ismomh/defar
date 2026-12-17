using Defar.Socle.Configuration;

// Application fabriquée minimale : le socle exécute le modèle résolu (defar/modele.json).
var builder = WebApplication.CreateBuilder(args);
builder.AddDefar();
var app = builder.Build();
app.MapDefar();
app.Run();
