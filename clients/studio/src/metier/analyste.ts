// Nom de l'analyste dans le studio local, gardé dans son navigateur : il accompagne une approbation ou une décision. Dans
// le Studio Web, c'est le compte qui signe.
const NOM_ANALYSTE = 'defar-studio-analyste';
export const nomRetenu = () => { try { return localStorage.getItem(NOM_ANALYSTE) ?? ''; } catch { return ''; } };
export const retenirNom = (nom: string) => { try { localStorage.setItem(NOM_ANALYSTE, nom); } catch { /* le nom vaut pour cette fois */ } };
