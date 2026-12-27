// « Application » : ce qui vaut pour toute l'application, en quatre onglets qui ont chacun leur adresse (maquette
// UX-AP). C'est d'ici que part un projet vide.
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useProjet } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { ContexteElement, useLecture } from '../../atelier/saisie';
import { useRoute } from '../../cadre/route';
import { Page, SelonFiche } from '../../gabarits';
import { Apparence } from './Apparence';
import { Capacites } from './Capacites';
import { APPLICATION } from './commun';
import { Connexion } from './Connexion';
import { Fenetres } from './Fenetres';
import { Depart, Menu, Modules } from './Modules';

const ONGLETS: { cle: string; libelle: string; Contenu: (p: { f: TypeFiche }) => React.ReactNode }[] = [
  { cle: 'modules', libelle: 'Modules et menu', Contenu: ({ f }) => <>{f.modules.length ? <Modules f={f} /> : <Depart f={f} />}{(f.modules.length > 0 || f.menu.length > 0) && <Menu f={f} />}</> },
  { cle: 'apparence', libelle: 'Apparence', Contenu: Apparence },
  { cle: 'connexion', libelle: 'Connexion et courriels', Contenu: Connexion },
  { cle: 'capacites', libelle: 'Capacités', Contenu: Capacites },
];

export default function Application() {
  const requete = useFiche(APPLICATION);
  const { data: projet } = useProjet();
  const fermee = useLecture();
  const demande = useRoute().requete.get('onglet');
  const { cle, Contenu } = ONGLETS.find((o) => o.cle === demande) ?? ONGLETS[0]!;
  const phrase = requete.data && !requete.data.modules.length ? 'Le projet est vide. Commencez par un module.' : `Ce qui vaut pour toute l'application « ${projet?.app?.label ?? '…'} ».`;
  return (
    <ContexteElement.Provider value={APPLICATION as Element}>
      <Page large titre="Application" phrase={fermee ? `En lecture : ${fermee}` : phrase}>
        <nav className="onglets-page" aria-label="Application">{ONGLETS.map((o) => <a key={o.cle} href={adresseDe({ sorte: 'application', onglet: o.cle })!} aria-current={o.cle === cle ? 'page' : undefined}>{o.libelle}</a>)}</nav>
        <SelonFiche requete={requete}>{(f) => <><Contenu f={f} /><Fenetres f={f} /></>}</SelonFiche>
      </Page>
    </ContexteElement.Provider>
  );
}
