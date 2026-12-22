// Galerie des composants (décision DT-9) : page interne de développement, absente du client construit. Chaque
// état d'une liste, la fiche à côté, les champs et les jetons, dans les deux thèmes et les deux densités.
//   npx vite, puis http://127.0.0.1:18102/galerie.html
import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App as Antd, ConfigProvider } from 'antd';
import frFR from 'antd/locale/fr_FR';
import 'dayjs/locale/fr';
import { ReglagesDApparence } from '../coquille/Coquille';
import { affichage } from '../theme/affichage';
import { apparence } from '../theme/apparence';
import { useThemeApplique } from '../theme/appliquer';
import { ACCENT_PAR_DEFAUT, COULEURS, POLICE } from '../theme/jetons';
import '../theme/polices.css';
import '../styles.css';
import { COMMANDES } from './donnees';
import './galerie.css';
import { PageDeGalerie } from './Page';

function Cas({ nom, children }: { nom: string; children: ReactNode }) {
  return <section className="galerie-cas" aria-label={nom} data-cas={nom}><p className="galerie-nom">{nom}</p>{children}</section>;
}

function Galerie() {
  const theme = useThemeApplique(ACCENT_PAR_DEFAUT, POLICE);
  return (
    <ConfigProvider locale={frFR} theme={theme}>
      <Antd>
        <main className="galerie">
          <div className="galerie-tete"><p className="galerie-titre">Galerie des composants</p><div className="galerie-reglages"><ReglagesDApparence /></div></div>
          <Cas nom="Jetons de couleur">
            <ul className="galerie-jetons">
              {Object.keys(COULEURS.clair).filter((n) => !n.startsWith('ombre')).map((n) => { const v = `--df-${n.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`; return <li key={n}><span style={{ background: `var(${v})` }} />{v}</li>; })}
            </ul>
          </Cas>
          <Cas nom="Liste et fiche à côté">
            <div className="df-corps galerie-cadre">
              <div className="df-contenu"><PageDeGalerie adresse={`/e/atelier/commande-list?f.statut=parmi:BROUILLON,SOUMISE&f.livraison=periode:venir30&ouvert=${COMMANDES[0]!.id}`} /></div>
              <div id="df-emplacement-du-panneau" />
            </div>
          </Cas>
          <Cas nom="Liste vide"><PageDeGalerie adresse="/e/atelier/commande-vide" /></Cas>
          <Cas nom="Aucun résultat"><PageDeGalerie adresse="/e/atelier/commande-vide?f.urgent=est:true" /></Cas>
          <Cas nom="Première lecture"><PageDeGalerie adresse="/e/atelier/commande-lente" /></Cas>
          <Cas nom="Lecture en échec"><PageDeGalerie adresse="/e/atelier/commande-panne" /></Cas>
          <Cas nom="Accès refusé"><PageDeGalerie adresse="/e/atelier/commande-refus" /></Cas>
          <Cas nom="Maître-détail"><PageDeGalerie adresse="/e/atelier/commande-validation" /></Cas>
          <Cas nom="Fiche en pleine page"><PageDeGalerie adresse={`/e/atelier/commande-detail/${COMMANDES[0]!.id}`} /></Cas>
        </main>
      </Antd>
    </ConfigProvider>
  );
}

apparence.pour('galerie', null);
affichage.pour('galerie', null);
createRoot(document.getElementById('racine')!).render(<StrictMode><Galerie /></StrictMode>);
