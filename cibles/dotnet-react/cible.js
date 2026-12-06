// Cible dotnet-react (docs/fabrication.md, « Cibles » ; plan dans docs/cibles/seconde-cible.md) : socle .NET 10
// (ASP.NET Core, Npgsql, NodaTime) qui exécute le modèle résolu et sert le contrat d'API au client web générique.
//
// Contrat minimal de l'étape 0 : la chaîne connaît la cible, ses îlots et leur nom de fichier ; l'assemblage,
// la construction et le démarrage arrivent à l'étape 4 du plan et refusent d'ici là avec un message clair.

const ETAPE_4 = 'dotnet-react : assemblage, construction et démarrage arrivent à l\'étape 4 du plan (docs/cibles/seconde-cible.md) ; voir cibles/dotnet-react/AVANCEMENT.md';

/** Classe d'un îlot : dernier segment de l'élément, en casse Pascal (`reservations:rules.pasDeChevauchement` → `PasDeChevauchement`). */
function classeDeLIlot(element) {
  const dernier = element.split(/[:.]/).pop();
  return dernier.split(/[^A-Za-z0-9]+/).filter(Boolean).map((m) => m[0].toUpperCase() + m.slice(1)).join('');
}

const cible = {
  nom: 'dotnet-react',
  description: '.NET 10 LTS (ASP.NET Core, Npgsql, NodaTime), PostgreSQL 16 : le socle defar exécute le modèle résolu ; interface web générique (en cours)',
  ilots: { dossier: 'dotnet-react', extensions: ['cs'] },
  contratIlot: () => 'Une classe C# publique scellée de l\'espace de noms Defar.Ilots.<Module>, annotée [Ilot("<élément>")] ; ' +
    'les interfaces des îlots (IIlotValidation, IIlotCondition, IIlotCalcul, IIlotFiltre, IIlotApprobateur, IIlotReaction, IIlotApi) ' +
    'arrivent avec le moteur du socle (étape 2).',
  fichierIlot: ({ element }) => `${classeDeLIlot(element)}.cs`,
  ilotsIntegres: ['business-lifecycle:rules.awaitingDecision'],
  async assembler() { throw new Error(ETAPE_4); },
  async construire() { throw new Error(ETAPE_4); },
  async demarrer() { throw new Error(ETAPE_4); },
};

export default cible;
