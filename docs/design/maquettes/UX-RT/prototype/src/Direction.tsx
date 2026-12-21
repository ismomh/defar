// Direction visuelle : jetons sémantiques clair et sombre, contrastes calculés, accent de deux projets, densités.
import { ACCENTS, DENSITES, ESPACES, MOUVEMENT, RAYONS, SURFACES, variablesCss } from './jetons';
import { ETATS_DEMANDE, DEMANDE } from './modele';
import { StatusBadge } from './composants/petits';

const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contraste = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

function Ratio({ a, b, min }: { a: string; b: string; min: number }) {
  const r = contraste(a, b);
  return <span className={r >= min ? 'df-ratio-ok' : 'df-ratio-ko'}>{r.toFixed(1).replace('.', ',')}:1 {r >= min ? '✓' : '✗'}</span>;
}

function Panneau({ theme }: { theme: 'clair' | 'sombre' }) {
  const s = SURFACES[theme];
  const lignes: [string, string, string, number, string][] = [
    ['Fond', 'fond', s.texte, 4.5, 'texte principal sur fond'],
    ['Panneau', 'panneau', s.texte, 4.5, 'texte principal'],
    ['Survol', 'survol', s.texte, 4.5, 'ligne survolée'],
    ['Texte discret', 'texteDiscret', s.panneau, 4.5, 'sur panneau'],
    ['Texte désactivé', 'texteDesactive', s.panneau, 0, 'non contraint (WCAG)'],
    ['Bordure', 'bordure', s.panneau, 0, 'séparation décorative'],
    ['Contour de champ', 'bordureChamp', s.panneau, 3, 'composant d’interface'],
    ['Focus', 'focus', s.panneau, 3, 'anneau de focus'],
  ];
  const etats: [string, string, string][] = [['Succès', 'succes', 'succesDoux'], ['Attention', 'attention', 'attentionDoux'], ['Erreur', 'erreur', 'erreurDoux'], ['Information', 'info', 'infoDoux'], ['Neutre', 'neutre', 'neutreDoux']];
  return (
    <div className="df-dir-panneau" style={{ ...(variablesCss(theme, ACCENTS.bleu, 'compacte') as any) }} data-theme={theme}>
      <h3>{theme === 'clair' ? 'Clair' : 'Sombre'}</h3>
      <table className="df-dir-table">
        <thead><tr><th>Jeton</th><th>Valeur</th><th>Contraste</th></tr></thead>
        <tbody>
          {lignes.map(([nom, cle, contre, min, note]) => (
            <tr key={cle}>
              <td><span className="df-pastille-couleur" style={{ background: (s as any)[cle] }} /> {nom}<div className="df-dir-note">--df-{cle} · {note}</div></td>
              <td><code>{(s as any)[cle]}</code></td>
              <td>{min ? <Ratio a={(s as any)[cle]} b={contre} min={min} /> : <span className="df-discret">—</span>}</td>
            </tr>
          ))}
          {etats.map(([nom, c, d]) => (
            <tr key={c}>
              <td><span className="df-pastille-couleur" style={{ background: (s as any)[c] }} /> {nom}<div className="df-dir-note">--df-{c} sur --df-{d}</div></td>
              <td><code>{(s as any)[c]}</code> / <code>{(s as any)[d]}</code></td>
              <td><Ratio a={(s as any)[c]} b={(s as any)[d]} min={4.5} /></td>
            </tr>
          ))}
          {Object.entries(ACCENTS).map(([k, a]) => (
            <tr key={k}>
              <td><span className="df-pastille-couleur" style={{ background: theme === 'clair' ? a.clair : a.sombre }} /> Accent {k}<div className="df-dir-note">--df-accent · {theme === 'clair' ? 'tel que déclaré' : 'éclairci par le socle'}</div></td>
              <td><code>{theme === 'clair' ? a.clair : a.sombre}</code></td>
              <td><Ratio a={theme === 'clair' ? a.clair : a.sombre} b={s.panneau} min={4.5} /> · bouton <Ratio a={theme === 'clair' ? '#FFFFFF' : a.surSombre} b={theme === 'clair' ? a.clair : a.sombre} min={4.5} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="df-dir-etats">{ETATS_DEMANDE.map((e) => <StatusBadge key={e.cle} entite={DEMANDE} valeur={e.cle} />)}</div>
      <div className="df-dir-boutons">
        {Object.entries(ACCENTS).map(([k, a]) => (
          <span key={k} className="df-dir-bouton" style={{ background: theme === 'clair' ? a.clair : a.sombre, color: theme === 'clair' ? '#fff' : a.surSombre }}>Approuver</span>
        ))}
        <span className="df-dir-bouton df-dir-bouton-defaut">Modifier</span>
        <span className="df-dir-champ">Champ de saisie</span>
      </div>
    </div>
  );
}

export function Direction() {
  return (
    <div className="df-direction">
      <h1 className="df-titre-page">Direction visuelle</h1>
      <p className="df-dir-intro">
        Sobre et dense, pensée pour des agents qui travaillent plusieurs heures par jour : surfaces neutres, bordures fines, ombres réservées à ce qui flotte (panneau, menus, dialogues),
        une seule couleur d’accent, celle du projet. L’identité reste distincte de l’Atelier du studio : plus neutre, plus froide, et l’accent change d’une application à l’autre.
      </p>
      <div className="df-dir-grille">
        <Panneau theme="clair" />
        <Panneau theme="sombre" />
      </div>

      <div className="df-dir-cartes">
        <section className="df-dir-carte">
          <h3>Typographie</h3>
          <p className="df-discret">Inter (OFL), embarquée dans le client, sans CDN ; la police du projet (<code>designSystem.font</code>) garde la priorité. Chiffres tabulaires pour montants et dates.</p>
          <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.01em' }}>Titre de page · 20 / 600</div>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Titre de fiche · 16 / 600</div>
          <div style={{ fontSize: 14 }}>Texte confortable · 14 / 400</div>
          <div style={{ fontSize: 13 }}>Texte compact · 13 / 400</div>
          <div style={{ fontSize: 12, color: 'var(--df-texteDiscret)' }}>Méta, en-têtes de colonnes · 12 / 500</div>
          <div className="df-nombre" style={{ fontSize: 14 }}>1 250 000 FCFA · 31/01/2027</div>
        </section>
        <section className="df-dir-carte">
          <h3>Espacements et rayons</h3>
          <div className="df-dir-espaces">{ESPACES.map((e) => <div key={e}><span style={{ width: e, height: e }} />{e}</div>)}</div>
          <p className="df-discret">Rayons : {RAYONS.petit} px (pastilles), {RAYONS.moyen} px (champs, boutons), {RAYONS.grand} px (panneaux, dialogues).</p>
        </section>
        <section className="df-dir-carte">
          <h3>Élévation</h3>
          <div className="df-dir-elevations">
            <div style={{ boxShadow: 'none', border: '1px solid var(--df-bordure)' }}>Niveau 0<br /><span className="df-discret">bordure seule</span></div>
            <div style={{ boxShadow: 'var(--df-ombreMenu)' }}>Niveau 1<br /><span className="df-discret">menus</span></div>
            <div style={{ boxShadow: 'var(--df-ombre)' }}>Niveau 2<br /><span className="df-discret">peek, dialogues</span></div>
          </div>
        </section>
        <section className="df-dir-carte">
          <h3>Mouvement</h3>
          <p>{MOUVEMENT.court} ms survol et focus · {MOUVEMENT.moyen} ms menus et pastilles · {MOUVEMENT.long} ms panneau. Courbe <code>{MOUVEMENT.courbe}</code>.</p>
          <p className="df-discret">« Mouvement réduit » : aucune translation, apparition instantanée.</p>
        </section>
        <section className="df-dir-carte">
          <h3>Densités</h3>
          <table className="df-dir-table">
            <thead><tr><th></th><th>Compacte</th><th>Confortable</th></tr></thead>
            <tbody>
              <tr><td>Hauteur de ligne</td><td>{DENSITES.compacte.ligne} px</td><td>{DENSITES.confortable.ligne} px</td></tr>
              <tr><td>Texte</td><td>{DENSITES.compacte.police} px</td><td>{DENSITES.confortable.police} px</td></tr>
              <tr><td>Contrôle</td><td>{DENSITES.compacte.controle} px</td><td>{DENSITES.confortable.controle} px</td></tr>
            </tbody>
          </table>
          <p className="df-discret">Projetées en Ant Design par <code>compactAlgorithm</code> et les jetons <code>controlHeight</code>, <code>fontSize</code>, <code>Table.cellPaddingBlock</code>.</p>
        </section>
        <section className="df-dir-carte">
          <h3>Règles</h3>
          <ul className="df-dir-regles">
            <li>Une seule action d’accent par vue.</li>
            <li>Un état se lit par son icône et son texte, jamais à la couleur seule.</li>
            <li>Montants alignés à droite, chiffres tabulaires.</li>
            <li>Focus visible partout (anneau 2 px, couleur focus).</li>
            <li>Repère <span className="df-nouveau">nouveau</span> sur ce que le runtime ne fait pas encore.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
