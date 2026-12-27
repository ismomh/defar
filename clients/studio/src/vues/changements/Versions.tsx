// « Versions publiées » du Studio Web : ce que chacune apporte, ce qui la sépare d'une autre, l'exporter, en repartir.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appelerStudio, PROJET_WEB, telecharger } from '../../api/client';
import { adresseProjetWeb, message, useWeb } from '../../api/etat';
import { clientRequetes, useProjet } from '../../api/requetes';
import { direEchec } from '../../api/saisies';
import type { ProjetWeb } from '../../api/types';
import { Alerte, Bouton, heure, jour, LienBouton, Marque, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { confirmer } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { Page } from '../../gabarits';
import { enClair } from '../../metier/revue';

export default function Versions() {
  const w = useWeb();
  const { data, error } = useQuery({ queryKey: ['web', 'versions'], queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/versions`), refetchOnMount: 'always', enabled: Boolean(PROJET_WEB) });
  const { data: projet } = useProjet();
  const [choix, setChoix] = useState<string | null>(null);
  const liste: any[] | undefined = (data as any)?.versions;
  const phrase = 'Chaque publication reste ici. La plus récente est la version de référence du projet.';
  if (!PROJET_WEB) return <Page titre="Versions publiées"><Vide titre="Les versions sont celles du studio en ligne" action={<LienBouton href="#/livrees">Voir la mise en service</LienBouton>}><p>Ici, un brouillon se publie dans les fichiers du projet, que Git garde.</p></Vide></Page>;
  if (error) return <Page titre="Versions publiées"><Alerte ton="attention" titre="Les versions ne se lisent pas"><p>{(error as Error).message}</p></Alerte></Page>;
  if (!liste || !w) return <Page titre="Versions publiées"><Silhouette annonce="Lecture des versions…" /></Page>;
  const v = liste.find((x) => x.id === choix) ?? liste[0];
  return (
    <Page large titre="Versions publiées" phrase={phrase} actions={[w.droit === 'responsable' && !w.archive && { libelle: 'Importer dans ce projet…', icone: 'reprises', href: `/importer/${w.id}` }]}>
      {projet?.brouillon && <p><strong>Un brouillon est en cours</strong>, {pluriel(projet.brouillon.etapes ?? 0, 'étape')}, pas encore publié. <a href="#/brouillon">Voir le brouillon</a></p>}
      {!v ? <Vide titre="Aucune version pour l'instant"><p>La première apparaîtra ici après la première publication.</p></Vide> : (
        <div className="versions">
          <nav aria-label="Liste des versions"><ul>{liste.map((x, i) => <li key={x.id}><button type="button" aria-current={x.id === v.id ? 'true' : undefined} onClick={() => setChoix(x.id)}><strong>{x.phrase}</strong><small>{jour(x.date)} à {heure(x.date)}, par {x.par.nom}</small>{(i === 0 || x.echecs > 0) && <span className="etiquettes">{i === 0 && <Marque ton="accent">Version de référence</Marque>}{x.echecs > 0 && <Marque ton="modifie">{pluriel(x.echecs, 'scénario')} en échec</Marque>}</span>}</button></li>)}</ul></nav>
          <UneVersion key={v.id} v={v} liste={liste} w={w} brouillon={Boolean(projet?.brouillon)} empreinte={projet?.empreinte} />
        </div>
      )}
    </Page>
  );
}

function UneVersion({ v, liste, w, brouillon, empreinte }: { v: any; liste: any[]; w: ProjetWeb; brouillon: boolean; empreinte?: string }) {
  const [avec, setAvec] = useState<string | null>(null);
  const [exportee, setExportee] = useState<string | null>(null);
  const memeJour = (x: any) => liste.filter((y) => jour(y.date) === jour(x.date)).length > 1;
  const options = [...liste.filter((x) => x.id !== v.id).map((x) => ({ valeur: x.id, numero: x.numero, libelle: `la version du ${jour(x.date)}${memeJour(x) ? ` à ${heure(x.date)}` : ''}` })), ...(brouillon ? [{ valeur: 'brouillon', numero: null, libelle: 'le brouillon en cours' }] : [])];
  const autre = options.find((o) => o.valeur === avec) ?? options.find((o) => o.numero === v.numero - 1) ?? options[0];
  const { data, error } = useQuery({ queryKey: ['web', 'differences', v.id, autre?.valeur, autre?.valeur === 'brouillon' ? empreinte : null], queryFn: () => appelerStudio('GET', `${adresseProjetWeb()}/versions/${v.id}/changements?depuis=${autre!.valeur}`), enabled: Boolean(autre) });
  const changements: any[] | undefined = (data as any)?.changements;
  const raison = w.archive ? 'Ce projet est archivé.' : w.droit !== 'responsable' ? 'Repartir d\'une version ouvre un brouillon à partir d\'elle : c\'est réservé aux responsables du projet.'
    : brouillon ? 'Un brouillon est en cours : publiez-le ou abandonnez-le avant de repartir d\'une version.'
      : w.main && w.main.id !== w.moi.id ? `${w.main.nom} a la main sur ce projet : attendez que la main soit rendue, ou reprenez-la depuis la barre du haut.` : null;
  const repartir = () => void confirmer({
    titre: `Repartir de la version du ${jour(v.date)} ?`, verbe: 'Ouvrir le brouillon', note: 'Un brouillon s\'ouvre avec le contenu de cette version, et vous prenez la main. Toutes les versions restent dans la liste ; rien n\'est publié.',
    faire: async () => {
      await appelerStudio('POST', `${adresseProjetWeb()}/versions/${v.id}/repartir`, {});
      await clientRequetes.invalidateQueries();
      aller('#/brouillon');
      message.poser({ ton: 'succes', titre: 'Brouillon ouvert', texte: `Il reprend la version du ${jour(v.date)}, « ${v.phrase} ». Vous avez la main ; ${liste.length > 1 ? `les ${liste.length} versions publiées sont toujours là` : 'la version publiée est toujours là'}.` });
    },
  });
  return (
    <section className="sous-partie" aria-labelledby="version-titre">
      <div><h2 id="version-titre">{v.phrase}</h2><p className="aide">Publiée le {jour(v.date)} à {heure(v.date)} par {v.par.nom}</p></div>
      <div className="gestes">{w.droit === 'responsable' && <Bouton empeche={raison} onPress={repartir}>Repartir de cette version…</Bouton>}<Bouton onPress={() => void telecharger(`${adresseProjetWeb()}/archive?version=${v.id}`, 'projet.zip').then(setExportee, direEchec('L\'export n\'a pas abouti'))}>Exporter</Bouton></div>
      {raison && !w.archive && <p className="aide">{raison}</p>}
      {exportee && <p role="status"><strong>Fichier « {exportee} » préparé.</strong> <span className="aide">Il contient le modèle, ses fichiers joints et les modules utilisés. Ni brouillon, ni conversation.</span></p>}
      <h3>Différences</h3>
      {autre ? <ChampChoix label="Par rapport à" valeur={autre.valeur} options={options} changer={setAvec} /> : <p className="aide">C'est la seule version : rien à comparer pour l'instant.</p>}
      {autre && <div aria-live="polite">{error ? <p className="est-faute">La comparaison n'a pas abouti : {(error as Error).message}</p> : !changements ? <p className="aide">Comparaison…</p> : changements.length ? <ul className="lignes">{changements.map((c, i) => <li key={i}>{enClair(c.resume)}</li>)}</ul> : <p className="aide">Aucune différence.</p>}</div>}
    </section>
  );
}
