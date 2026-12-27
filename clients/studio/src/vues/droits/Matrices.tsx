// Les deux matrices des droits (docs/refonte-studio-defar.md, section 6) : ce que les rôles de l'application ouvrent, et
// tout ce que règlent les rôles d'un module, en un seul tableau. Une case explique sa réponse et permet de la changer.
import { Fragment, useState, type ReactNode } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche, useIndex } from '../../api/requetes';
import type { AFaire } from '../../api/saisies';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { Bouton, pluriel, Vide } from '../../atelier/base';
import { Case } from '../../atelier/champs';
import { Icone } from '../../atelier/Icone';
import { Propriete, useLecture, useSaisie } from '../../atelier/saisie';
import { ouvrirPanneau } from '../../cadre/route';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { useActionsAide, useLibelleModule } from '../../metier/Liens';
import { AIDE_MODIFICATIONS, caseDAcces, elementAcces, elementRole, optionsPortee } from '../../metier/droits';
import { fenetre } from './commun';

/** Case à cocher qui s'enregistre aussitôt ; elle revient en arrière si le serveur refuse. */
export function CaseSaisie({ label, valeur, element, op }: { label: string; valeur: boolean; element: Element; op: (v: boolean) => AFaire }) {
  const { occupe, saisir } = useSaisie(element);
  const fermee = useLecture();
  const [attente, setAttente] = useState<boolean | null>(null);
  return <Case labelCache label={label} valeur={attente ?? valeur} lecture={Boolean(fermee) || occupe} changer={(v) => { setAttente(v); void saisir(op(v)).finally(() => setAttente(null)); }} />;
}

/** Tableau croisé : l'intitulé des lignes reste visible quand il défile en largeur. */
const Croise = ({ legende, colonnes, children }: { legende: string; colonnes: ReactNode[]; children: ReactNode }) => (
  <div className="tableau-cadre est-matrice" tabIndex={0} role="region" aria-label={legende}>
    <table className="tableau est-matrice"><caption className="sr">{legende}</caption><thead><tr><td />{colonnes.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>{children}</table>
  </div>
);
const Section = ({ titre, colonnes, children }: { titre: ReactNode; colonnes: number; children: ReactNode }) => <tbody><tr className="matrice-section"><th scope="rowgroup" colSpan={colonnes + 1}>{titre}</th></tr>{children}</tbody>;

// ---- Rôles de l'application ---------------------------------------------------------------------------------------

/** Au-delà, un seul module s'ouvre d'office. */
const LIGNES_OUVERTES = 30;
export function MatriceApplication({ element }: { element: Element }) {
  const requete = useFiche(element);
  const module = useLibelleModule();
  const [choix, setChoix] = useState<Record<string, boolean>>({});
  return (
    <SelonFiche requete={requete}>{(d) => {
      const lignes = d.modules.reduce((n: number, m: any) => n + m.fonctionnalites.length, 0);
      const creer = () => fenetre.poser({ sorte: 'roleApplicatif' });
      return (
        <Fiche large element={element} nom="Droits de l'application" sorte="Droits" titre="Qui fait quoi" phrase={<p>Un rôle de l'application est ce que porte une personne. Il réunit des rôles de module, qui ouvrent chacun des fonctionnalités.</p>} liste={{ href: '#/modele/droits', libelle: 'Droits' }}
          actions={[{ libelle: 'Créer un rôle de l\'application', icone: 'plus', faire: creer }, { libelle: 'Expliquer un droit', icone: 'info', href: adresseDe({ sorte: 'explication' })! }]}>
          <div className="partie">
            <Croise legende="Fonctionnalités ouvertes par chaque rôle de l'application" colonnes={d.colonnes.map((c: any) => <a href={adresseDe({ sorte: 'roleApplicatif', nom: c.nom })!}>{c.label}</a>)}>
              {d.modules.map((m: any, i: number) => {
                const ouvert = choix[m.module] ?? (lignes <= LIGNES_OUVERTES || i === 0);
                return (
                  <Section key={m.module} colonnes={d.colonnes.length} titre={<><button type="button" aria-expanded={ouvert} onClick={() => setChoix((c) => ({ ...c, [m.module]: !ouvert }))}><Icone nom={ouvert ? 'bas' : 'droite'} taille={12} />{m.label}<small>{pluriel(m.fonctionnalites.length, 'fonctionnalité')}</small></button>{!m.catalogue && <a href={adresseDe({ sorte: 'droits', module: m.module })!}>Rôles et accès du module</a>}</>}>
                    {ouvert && m.fonctionnalites.map((f: any) => (
                      <tr key={f.nom}><th scope="row">{f.label}</th>
                        {f.cases.map((rangs: number[], j: number) => {
                          const e: Element = { sorte: 'ouverture', role: d.colonnes[j].nom, module: m.module, nom: f.nom };
                          const par = rangs.map((r) => m.roles[r]?.label).filter(Boolean).join(', ');
                          return <td key={j}><button type="button" className={`matrice-case${rangs.length ? ' est-oui' : ''}`} data-origine={adresseDe(e)!} title={par ? `Par ${par}` : undefined} aria-label={`${d.colonnes[j].label}, ${f.label} : ${par ? `oui, par ${par}` : 'non'}`} onClick={() => ouvrirPanneau(e)}>{rangs.length ? <Icone nom="coche" taille={16} /> : '—'}</button></td>;
                        })}</tr>
                    ))}
                  </Section>
                );
              })}
            </Croise>
          </div>
          {d.sansRoleApplicatif?.length > 0 && <Partie id="seuls" titre="Rôles de module que personne ne porte" compte={d.sansRoleApplicatif.length}><p className="aide">Aucun rôle de l'application ne les réunit : ce qu'ils ouvrent n'est ouvert à personne.</p><ul className="lignes">{d.sansRoleApplicatif.map((x: any) => <li key={`${x.module}:${x.nom}`}><a href={adresseDe(elementRole(x.module, x.nom))!}>{x.label}</a> <small>{module(x.module)}</small></li>)}</ul></Partie>}
        </Fiche>
      );
    }}</SelonFiche>
  );
}

// ---- Rôles d'un module --------------------------------------------------------------------------------------------

function TableDuModule({ d, element }: { d: TypeFiche; element: Element }) {
  const fermee = useLecture();
  const m = d.fonctionnalites;
  const roles: any[] = m.lignes;
  const module = d.module as string;
  const n = roles.length;
  const org = d.organisation?.active ? d.organisation : null;
  const rang = (titre: ReactNode, cle: string, cellule: (l: any, i: number) => ReactNode) => <tr key={cle}><th scope="row">{titre}</th>{roles.map((l, i) => <td key={l.role}>{cellule(l, i)}</td>)}</tr>;
  const texte = (champ: string) => (l: any) => l[champ]?.apres ?? '—';
  const suivis = (d.entites as any[]).filter((e) => e.suivie && e.lignes.some((l: any) => l.apres && !['—', undefined].includes(l.apres.modifications)));
  const autour = [
    (m.avecPortee || org) && rang('Voit les fiches de', 'portee', (l) => (org && d.saisissable
      ? <Propriete seul type="choix" label={`Portée de « ${l.label} »`} valeur={l.scope ?? null} vide="Aucune portée" options={optionsPortee(org, l.scope)} op={(portee) => ({ op: 'definirPortee', module, role: l.role, portee })} />
      : texte('portee')(l))),
    roles.some((l) => l.reserve?.apres) && rang('Réservé à', 'reserve', (l) => (l.reserve?.apres ?? '—').replace(/^réservé à /, '')),
    m.avecReprises && rang('Reprises de données', 'reprises', texte('reprises')),
    m.avecRemplacements && rang('Nomme un remplaçant', 'remplacements', texte('remplacements')),
  ].filter(Boolean);
  return (
    <Croise legende={`Droits des rôles du module ${d.label}`} colonnes={roles.map((l) => <a href={adresseDe(elementRole(module, l.role))!}>{l.label}</a>)}>
      <Section titre="Fonctionnalités ouvertes" colonnes={n}>
        {m.colonnes.map((c: any, i: number) => rang(<a href={`#/modele/regles/${module}/${c.nom}`}>{c.label}</a>, c.nom, (l) => (d.saisissable
          ? <CaseSaisie label={`${l.label} : ${c.label}`} valeur={Boolean(l.cases[i]?.apres)} element={element} op={(v) => ({ op: v ? 'accorderFonctionnalite' : 'retirerFonctionnalite', module, role: l.role, fonctionnalite: c.nom })} />
          : l.cases[i]?.apres ? 'Oui' : '—')))}
      </Section>
      <Section titre="Accès aux objets" colonnes={n}>
        {(d.entites as any[]).map((e) => rang(<a href={`#/modele/objets/${module}/${e.entite}`}>{e.label}</a>, `o:${e.entite}`, (l) => {
          const { mot, detail } = caseDAcces(e.lignes.find((x: any) => x.role === l.role)?.apres);
          const a = elementAcces(module, l.role, e.entite);
          return <button type="button" className={`matrice-case${mot ? ' est-oui' : ''}`} data-origine={adresseDe(a)!} aria-label={`${l.label}, ${e.label} : ${mot ? [mot, ...detail].join(', ') : 'aucun accès'}`} onClick={() => ouvrirPanneau(a)}>{mot ?? '—'}{detail.map((x) => <small key={x}>{x}</small>)}</button>;
        }))}
      </Section>
      {suivis.length > 0 && <Section titre="Lit les modifications" colonnes={n}>
        {suivis.map((e) => rang(e.label, `j:${e.entite}`, (l) => {
          const v = e.lignes.find((x: any) => x.role === l.role)?.apres?.modifications;
          if (['—', undefined].includes(v)) return '—';
          return <>{d.saisissable ? <CaseSaisie label={`${l.label} lit les modifications de ${e.label}`} valeur={v !== 'Non'} element={element} op={(modifications) => ({ op: 'modifierDroits', module, role: l.role, entite: e.entite, modifications })} /> : v}{!['Oui', 'Non'].includes(v) && <small>{v}</small>}</>;
        }))}
      </Section>}
      {d.parametresModule?.length > 0 && <Section titre="Modifie les paramètres" colonnes={n}>
        {d.parametresModule.map((p: any) => rang(<a href={`#/modele/parametres/${module}/${p.nom}`}>{p.label}</a>, `p:${p.nom}`, (l) => <CaseSaisie label={`${l.label} peut modifier « ${p.label} »`} valeur={(l.reglages ?? []).includes(p.nom)} element={element} op={(v) => ({ op: v ? 'accorderParametre' : 'retirerParametre', module, role: l.role, parametre: p.nom })} />))}
      </Section>}
      {autour.length > 0 && <Section titre={fermee || !org ? 'À qui et où' : 'À qui et où, par structure'} colonnes={n}>{autour.map((x, i) => <Fragment key={i}>{x}</Fragment>)}</Section>}
    </Croise>
  );
}

export function MatriceModule({ element }: { element: Element }) {
  const requete = useFiche(element);
  const { data: index } = useIndex();
  const assistant = useActionsAide();
  const module = element.module!;
  const ajouter = () => fenetre.poser({ sorte: 'role', module });
  const applicatifs = index?.rolesApplicatifs.length ?? 0;
  return (
    <SelonFiche requete={requete} retour="#/modele/droits">{(d) => {
      const n = d.fonctionnalites.lignes.length;
      return (
        <Fiche large element={element} nom={`Droits de ${d.label}`} sorte="Droits du module" titre={d.label} phrase={n > 0 && <p>Cochez pour ouvrir une fonctionnalité. Une case d'accès s'ouvre pour le détail : opérations, fiches visibles, champs masqués.</p>} liste={{ href: '#/modele/droits', libelle: 'Droits' }}
          actions={[d.saisissable && { libelle: 'Ajouter un rôle', icone: 'plus', faire: ajouter }, d.saisissable && n > 1 && { libelle: 'Régler plusieurs rôles…', icone: 'coche', faire: () => fenetre.poser({ sorte: 'plusieurs', module }) }, n > 0 && { libelle: 'Expliquer un droit', icone: 'info', href: adresseDe({ sorte: 'explication' })! }, ...assistant({ sorte: 'droits', module }, `Droits du module ${d.label}`)]}>
          {n > 0 ? <div className="partie"><TableDuModule d={d} element={element} />{(d.entites as any[]).some((e) => e.suivie) && <p className="aide">{AIDE_MODIFICATIONS}</p>}</div>
            : <Vide titre="Ce module n'a pas encore de rôle" action={d.saisissable && <Bouton variante="principal" icone="plus" onPress={ajouter}>Ajouter le premier rôle</Bouton>}><p>Un rôle de module dit ce qu'on peut faire dans ce module : demander, valider, administrer.</p></Vide>}
          {n > 0 && !applicatifs && <Partie id="application" titre="Rôles de l'application" estVide vide="Aucun encore : sans eux, aucune personne n'a de droit." ajouter={{ libelle: 'Créer un rôle de l\'application', faire: () => fenetre.poser({ sorte: 'roleApplicatif' }) }} />}
        </Fiche>
      );
    }}</SelonFiche>
  );
}
