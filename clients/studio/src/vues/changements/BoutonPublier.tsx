// Publier un brouillon : d'un clic dans le studio local, par la page « Publier » dans le Studio Web, où chaque publication
// est une version avec sa phrase.
import { useState } from 'react';
import { message, useWeb } from '../../api/etat';
import { direEchec, ecrireEnFile } from '../../api/saisies';
import { Bouton, LienBouton, pluriel } from '../../atelier/base';
import { aller } from '../../cadre/route';

async function publier() {
  const r = await ecrireEnFile('/api/brouillon/publier', {});
  const modules = new Set([...r.ecrits, ...r.supprimes].map((f: string) => /^modules\/([^/]+)\//.exec(f)?.[1]).filter(Boolean));
  aller('#/brouillon');
  message.poser({
    ton: 'succes', titre: 'Brouillon publié dans le projet', texte: `${pluriel(r.fiche.changements.length, 'changement publié', 'changements publiés')}${modules.size ? `, dans ${pluriel(modules.size, 'module')}` : ''}.`,
    detail: { titre: 'Fichiers du projet écrits', texte: `${r.ecrits.join(', ') || 'aucun'}${r.supprimes.length ? ` ; supprimés : ${r.supprimes.join(', ')}` : ''}.` },
  });
}

export function BoutonPublier({ erreurs }: { erreurs: number }) {
  const w = useWeb();
  const [occupe, setOccupe] = useState(false);
  if (w) {
    if (w.droit === 'lecteur') return null;
    return <LienBouton href="#/publier" variante="principal">{w.droit === 'responsable' ? (w.demande ? 'Relire et publier' : 'Publier…') : w.demande ? 'Voir la demande' : 'Demander la publication…'}</LienBouton>;
  }
  return <Bouton variante="principal" isPending={occupe} empeche={erreurs ? `Corrigez d'abord ${erreurs > 1 ? `les ${erreurs} erreurs` : 'l\'erreur'} du brouillon.` : null} onPress={() => { setOccupe(true); void publier().catch(direEchec('Le brouillon n\'est pas publié')).finally(() => setOccupe(false)); }}>Publier dans le projet</Bouton>;
}
