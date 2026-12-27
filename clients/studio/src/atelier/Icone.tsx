// Icônes du studio : un jeu fermé, tracé au même trait (18 px, trait 1,6), toujours décoratif : le texte voisin nomme.
const TRACES = {
  accueil: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
  besoin: 'M4 20l1-4L16.5 4.5l3 3L8 19zM14 7l3 3',
  objets: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  regles: 'M3 6.5h6l2 2.5h10v10.5H3z',
  cycles: 'M7 5h4v4H7zM13 15h4v4h-4zM9 9v4a2 2 0 0 0 2 2h2M17 5v5M14.5 7.5h5',
  ecrans: 'M3 5h18v12H3zM9 21h6M12 17v4',
  droits: 'M12 3l7 3v5.5c0 4.5-3 7.5-7 9.5-4-2-7-5-7-9.5V6z',
  automatismes: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 2',
  documents: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  reprises: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M4 20h16',
  structures: 'M9.5 3h5v5h-5zM3 16h5v5H3zM16 16h5v5h-5zM12 8v4M5.5 16v-4h13v4',
  parametres: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 5h4v4h-4zM7 15h4v4H7z',
  scenarios: 'M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6.5h9M11 12.5h9M11 18.5h9',
  anomalies: 'M12 4l9 16H3zM12 10v4.5M12 17.2v.1',
  assistant: 'M4 5h16v11H11l-4 4v-4H4z',
  changements: 'M7 4v16M7 8h6a4 4 0 0 1 4 4v1M14.5 10.5L17 13l2.5-2.5M7 20h10',
  livraison: 'M12 16V4M7.5 8.5L12 4l4.5 4.5M4 15v5h16v-5',
  application: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  membres: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM3 20c0-4 2.5-5.5 6-5.5s6 1.5 6 5.5M16 5.5a3.5 3.5 0 0 1 0 6.5M17.5 14.7c2.3.6 3.5 2.3 3.5 5.3',
  plus: 'M12 5v14M5 12h14', moins: 'M5 12h14',
  chercher: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5',
  actions: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  fermer: 'M6 6l12 12M18 6L6 18',
  retour: 'M10 6l-6 6 6 6M4 12h16',
  ouvrir: 'M13 5h6v6M19 5l-9 9M17 14v5H5V7h5',
  bas: 'M6 9l6 6 6-6', droite: 'M9 6l6 6-6 6', haut: 'M6 15l6-6 6 6',
  coche: 'M5 12.5l4.5 4.5L19 7.5',
  crayon: 'M4 20l1-4L16.5 4.5l3 3L8 19z',
  corbeille: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5.5M13.5 11v5.5',
  jouer: 'M7 4.5v15l12-7.5z',
  annuler: 'M9 7L4.5 11.5 9 16M4.5 11.5H15a4.5 4.5 0 0 1 0 9h-3',
  schema: 'M3 5h7v5H3zM14 14h7v5h-7zM6.5 10v6.5H14',
  liste: 'M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5h.01',
  ranger: 'M4 4h6v6H4zM14 4h6v6h-6zM9 14h6v6H9z',
  verrou: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11v5M12 8v.01',
  copier: 'M9 9h11v11H9zM15 9V4H4v11h5',
  deplacer: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
} as const;
export type NomIcone = keyof typeof TRACES;

export function Icone({ nom, taille = 18 }: { nom: NomIcone; taille?: number }) {
  const point = nom === 'actions' || nom === 'deplacer';
  return <svg className="icone" width={taille} height={taille} viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={TRACES[nom]} strokeWidth={point ? 3 : 1.6} /></svg>;
}
