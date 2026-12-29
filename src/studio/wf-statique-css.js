// Feuille du rendu statique des écrans (wf-statique.js) : à part, parce que le client du studio la charge aussi, dans la
// fenêtre isolée où il montre un écran.
/** Feuille de style du rendu statique : jetons --atelier-* seulement. */
export const CSS_WF_STATIQUE = `
.w-ecran { display: flex; flex-direction: column; gap: var(--atelier-space-3); padding: var(--atelier-space-4); background: var(--atelier-bg); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); overflow-x: auto; }
.w-pile { display: flex; flex-direction: column; gap: var(--atelier-space-3); min-width: 0; }
.w-rangee { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--atelier-space-3); }
.w-rangee > * { flex: 1 1 var(--atelier-size-sidebar); min-width: 0; }
.w-rangee > .w-bouton, .w-rangee > .w-pastille, .w-rangee > .w-texte { flex: 0 1 auto; }
.w-colonnes { display: grid; grid-template-columns: repeat(auto-fit, minmax(var(--atelier-size-sidebar), 1fr)); gap: var(--atelier-space-3); }
.w-colonnes.est-en-1 { grid-template-columns: minmax(0, 1fr); }
${[2, 3, 4].map((n) => `.w-colonnes.est-en-${n} { grid-template-columns: repeat(auto-fit, minmax(max(min(100%, ${n > 2 ? '150px' : 'var(--atelier-size-sidebar)'}), calc((100% - ${n - 1} * var(--atelier-space-3)) / ${n})), 1fr)); }`).join('\n')}
.w-marque { position: relative; outline: 2px solid var(--marque); outline-offset: 3px; border-radius: var(--atelier-radius-md); margin: var(--atelier-space-1) 0; }
.w-marque > .w-numero { position: absolute; z-index: 1; top: -11px; left: -11px; min-width: 20px; height: 20px; display: grid; place-items: center; border-radius: var(--atelier-radius-pill); background: var(--marque); color: var(--atelier-bg); font: var(--atelier-label); }
.w-marque.est-ajout { --marque: var(--atelier-added); }
.w-marque.est-modification { --marque: var(--atelier-changed); }
.w-marque.est-suppression { --marque: var(--atelier-removed); outline-style: dashed; }
.w-marque.est-deplacement { --marque: var(--atelier-accent); }
.w-titre { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: var(--atelier-space-2); }
.w-titre-texte, .w-carte-titre { margin: 0; font: var(--atelier-heading); color: var(--atelier-ink); }
.w-carte-titre { font: var(--atelier-body-strong); font-weight: 600; }
.w-sous-titre { margin: 0; font: var(--atelier-caption); color: var(--atelier-ink-secondary); }
.w-actions { display: flex; flex-wrap: wrap; gap: var(--atelier-space-2); align-items: center; }
.w-carte { display: flex; flex-direction: column; gap: var(--atelier-space-3); padding: var(--atelier-space-3) var(--atelier-space-4); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); background: var(--atelier-bg); }
.w-carte-tete { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--atelier-space-2); }
.w-champ { display: flex; flex-direction: column; gap: var(--atelier-space-1); min-width: 0; }
.w-libelle { font: var(--atelier-label); color: var(--atelier-ink-tertiary); }
.w-requis { color: var(--atelier-removed); }
.w-controle { display: flex; justify-content: space-between; gap: var(--atelier-space-2); min-height: var(--atelier-size-control); box-sizing: border-box; padding: var(--atelier-space-1) var(--atelier-space-3); align-items: center; border: 1px solid var(--atelier-control-border); border-radius: var(--atelier-radius-md); background: var(--atelier-bg); color: var(--atelier-ink); overflow-wrap: anywhere; }
.w-controle.w-zone { align-items: flex-start; min-height: var(--atelier-space-7); white-space: pre-wrap; }
.w-controle.est-lecture { background: var(--atelier-surface-muted); }
.w-indication, .w-aide, .w-legende .w-aide { color: var(--atelier-ink-secondary); font: var(--atelier-caption); }
.w-signe { color: var(--atelier-ink-secondary); }
.w-options { display: flex; flex-direction: column; gap: var(--atelier-space-1); }
.w-options.est-en-ligne { flex-direction: row; flex-wrap: wrap; gap: var(--atelier-space-3); }
.w-option { display: inline-flex; align-items: center; gap: var(--atelier-space-2); }
.w-rond, .w-case, .w-interrupteur { display: inline-block; flex: none; width: var(--atelier-space-4); height: var(--atelier-space-4); box-sizing: border-box; border: 1px solid var(--atelier-control-border); background: var(--atelier-bg); }
.w-rond { border-radius: var(--atelier-radius-pill); }
.w-case { border-radius: var(--atelier-radius-sm); }
.w-interrupteur { width: var(--atelier-space-6); border-radius: var(--atelier-radius-pill); }
.w-rond.est-coche { border: var(--atelier-space-1) solid var(--atelier-accent); }
.w-case.est-coche, .w-interrupteur.est-coche { background: var(--atelier-accent); border-color: var(--atelier-accent); }
.w-segments { display: inline-flex; flex-wrap: wrap; align-self: flex-start; border: 1px solid var(--atelier-control-border); border-radius: var(--atelier-radius-md); overflow: hidden; }
.w-segment { padding: var(--atelier-space-1) var(--atelier-space-3); }
.w-segment.est-coche { background: var(--atelier-accent-soft); color: var(--atelier-accent-ink); font: var(--atelier-body-strong); }
.w-graphique { display: flex; flex-direction: column; gap: var(--atelier-space-2); padding: var(--atelier-space-3); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); }
.w-graphique svg { display: block; width: 100%; max-width: 760px; height: auto; font: var(--atelier-caption); fill: var(--atelier-ink-secondary); }
.w-axe { stroke: var(--atelier-hairline); }
.w-courbe { stroke-width: 2; }
.w-legendes { display: flex; flex-wrap: wrap; gap: var(--atelier-space-1) var(--atelier-space-3); margin: 0; padding: 0; list-style: none; font: var(--atelier-caption); }
.w-puce { display: inline-block; width: 10px; height: 10px; margin-right: 6px; border-radius: 2px; }
${[1, 0.55, 0.3, 0.8, 0.42, 0.2].map((o, i) => `rect.w-serie-${i + 1}, circle.w-serie-${i + 1}:not([fill]) { fill: var(--atelier-accent); fill-opacity: ${o}; } .w-courbe.w-serie-${i + 1} { fill: none; stroke: var(--atelier-accent); stroke-opacity: ${o}; } circle[fill].w-serie-${i + 1} { stroke: var(--atelier-accent); stroke-opacity: ${o}; } .w-puce.w-serie-${i + 1} { background: var(--atelier-accent); opacity: ${o}; }`).join('\n')}
.w-bouton { display: inline-flex; align-items: center; gap: var(--atelier-space-1); min-height: var(--atelier-size-control); box-sizing: border-box; padding: var(--atelier-space-1) var(--atelier-space-3); border: 1px solid var(--atelier-control-border); border-radius: var(--atelier-radius-md); font: var(--atelier-body-strong); color: var(--atelier-ink); background: var(--atelier-bg); white-space: nowrap; }
.w-bouton.est-principal { background: var(--atelier-accent); border-color: var(--atelier-accent); color: var(--atelier-on-accent); }
.w-bouton.est-danger { color: var(--atelier-removed); }
.w-bouton.est-discret { border-color: transparent; }
.w-icone { flex: none; vertical-align: -3px; overflow: visible; }
.w-libelle > .w-icone, .w-liste-titre > .w-icone { margin-right: 6px; }
.w-etiquette { display: block; margin-bottom: var(--atelier-space-1); font: var(--atelier-label); color: var(--atelier-ink-secondary); }
.w-conditionne { display: flex; flex-direction: column; padding-left: var(--atelier-space-2); border-left: 2px dashed var(--atelier-control-border); }
.w-pastille { display: inline-block; padding: 0 var(--atelier-space-2); border-radius: var(--atelier-radius-pill); font: var(--atelier-label); background: var(--atelier-surface-control); color: var(--atelier-ink-tertiary); }
.w-pastille.est-success { background: var(--atelier-added-soft); color: var(--atelier-added); }
.w-pastille.est-warning { background: var(--atelier-changed-soft); color: var(--atelier-changed-ink); }
.w-pastille.est-error { background: var(--atelier-surface-control); color: var(--atelier-removed); }
.w-pastille.est-info { background: var(--atelier-accent-soft); color: var(--atelier-accent-ink); }
.w-alerte { padding: var(--atelier-space-2) var(--atelier-space-3); border-radius: var(--atelier-radius-lg); background: var(--atelier-surface-muted); color: var(--atelier-ink); }
.w-alerte.est-success { background: var(--atelier-added-soft); }
.w-alerte.est-warning { background: var(--atelier-changed-soft); color: var(--atelier-changed-ink); }
.w-alerte.est-info { background: var(--atelier-accent-soft); }
.w-cadre { display: flex; flex-direction: column; gap: var(--atelier-space-1); align-items: center; justify-content: center; min-height: var(--atelier-space-7); padding: var(--atelier-space-3); border: 1px dashed var(--atelier-control-border); border-radius: var(--atelier-radius-lg); color: var(--atelier-ink-secondary); text-align: center; }
.w-avatar { display: inline-flex; align-items: center; justify-content: center; width: var(--atelier-size-control); height: var(--atelier-size-control); border-radius: var(--atelier-radius-pill); background: var(--atelier-surface-control); font: var(--atelier-label); }
.w-indicateur { display: flex; flex-direction: column; gap: var(--atelier-space-1); padding: var(--atelier-space-3); border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-xl); }
.w-valeur { font: var(--atelier-figure); letter-spacing: var(--atelier-figure-tracking); }
.w-table { overflow-x: auto; }
.w-table table { width: 100%; border-collapse: collapse; font: var(--atelier-body); }
.w-table th { text-align: left; font: var(--atelier-caption); font-weight: 500; color: var(--atelier-ink-secondary); padding: var(--atelier-space-1) var(--atelier-space-2); border-bottom: 1px solid var(--atelier-hairline); }
.w-table td { padding: var(--atelier-space-2); border-bottom: 1px solid var(--atelier-hairline-soft); vertical-align: top; }
.w-table tr.est-choisie td { background: var(--atelier-accent-soft); }
.w-table .w-vide { color: var(--atelier-ink-secondary); text-align: center; }
.w-legende { margin: 0 0 var(--atelier-space-1); font: var(--atelier-body-strong); }
.w-liste { list-style: none; margin: 0; padding: 0; border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-lg); }
.w-liste li { display: flex; flex-wrap: wrap; gap: var(--atelier-space-1) var(--atelier-space-3); padding: var(--atelier-space-2) var(--atelier-space-3); border-bottom: 1px solid var(--atelier-hairline-soft); }
.w-liste li:last-child { border-bottom: 0; }
.w-liste li.est-choisie { background: var(--atelier-accent-soft); }
.w-liste-titre { font: var(--atelier-body-strong); flex: 1 1 auto; }
.w-chronologie, .w-etapes { margin: 0; padding: 0; list-style: none; display: flex; gap: var(--atelier-space-2); }
.w-chronologie { flex-direction: column; border-left: 1px solid var(--atelier-hairline); padding-left: var(--atelier-space-3); }
.w-chronologie li.est-courante strong { color: var(--atelier-accent-ink); }
.w-etapes { flex-wrap: wrap; }
.w-etapes li { display: inline-flex; align-items: center; gap: var(--atelier-space-1); color: var(--atelier-ink-secondary); }
.w-etapes li.est-courante { color: var(--atelier-ink); font: var(--atelier-body-strong); }
.w-numero { display: inline-flex; align-items: center; justify-content: center; width: var(--atelier-space-5); height: var(--atelier-space-5); border-radius: var(--atelier-radius-pill); border: 1px solid var(--atelier-control-border); font: var(--atelier-label); }
.w-etapes li.est-faite .w-numero { background: var(--atelier-added-soft); border-color: var(--atelier-added); color: var(--atelier-added); }
.w-etapes li.est-courante .w-numero { background: var(--atelier-accent); border-color: var(--atelier-accent); color: var(--atelier-on-accent); }
.w-onglets { display: flex; flex-direction: column; gap: var(--atelier-space-3); }
.w-onglets-tete { display: flex; flex-wrap: wrap; gap: var(--atelier-space-1); border-bottom: 1px solid var(--atelier-hairline); }
.w-onglet { padding: var(--atelier-space-1) var(--atelier-space-3); color: var(--atelier-ink-secondary); }
.w-onglet.est-actif { color: var(--atelier-ink); font: var(--atelier-body-strong); border-bottom: 2px solid var(--atelier-accent); }
.w-accordeon { border: 1px solid var(--atelier-hairline); border-radius: var(--atelier-radius-lg); padding: var(--atelier-space-2) var(--atelier-space-3); }
.w-accordeon summary { font: var(--atelier-body-strong); cursor: pointer; }
.w-accordeon[open] summary { margin-bottom: var(--atelier-space-2); }
.w-masque { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
progress { width: 100%; accent-color: var(--atelier-accent); }
`;
