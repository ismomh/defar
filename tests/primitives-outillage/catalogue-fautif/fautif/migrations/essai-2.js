// Migration du type « essai » vers la version 2 (module fautif, tests) : ajoute valeur ; échoue sur un élément « casse ».
export default function migrer(element) {
  if (element.casse) throw new Error('élément irrécupérable');
  const { casse, ...reste } = element;
  return { ...reste, valeur: reste.valeur ?? 0 };
}
