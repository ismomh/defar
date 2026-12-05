// Les chaînes d'un écran sont du HTML : elles sont assainies avant d'être affichées.
import DOMPurify from 'dompurify';
import { memo } from 'react';

const REGLAGES = {
  ALLOWED_TAGS: ['a', 'abbr', 'b', 'br', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'kbd', 'li', 'mark', 'ol', 'p', 'pre', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u', 'ul'],
  ALLOWED_ATTR: ['href', 'title', 'target', 'rel'],
  ALLOW_DATA_ATTR: false,
};

let prepare = false;
function preparer(): void {
  if (prepare) return;
  prepare = true;
  // Un lien vers l'extérieur s'ouvre à part, sans donner la main sur la page.
  DOMPurify.addHook('afterSanitizeAttributes', (noeud) => {
    if (noeud.tagName === 'A' && noeud.getAttribute('target') === '_blank') noeud.setAttribute('rel', 'noopener noreferrer');
  });
}

/** HTML débarrassé de tout ce qui s'exécute (scripts, gestionnaires, adresses javascript:). */
export function assainir(html: string): string {
  preparer();
  return DOMPurify.sanitize(html, REGLAGES);
}

const BALISE = /[<&]/;

/** Texte d'un écran : rendu tel quel s'il ne contient aucune balise, assaini sinon. */
export const Html = memo(function Html({ html, bloc = false }: { html: string; bloc?: boolean }) {
  if (!BALISE.test(html)) return bloc ? <div className="df-texte">{html}</div> : <>{html}</>;
  const propre = assainir(html);
  return bloc
    ? <div className="df-texte" dangerouslySetInnerHTML={{ __html: propre }} />
    : <span dangerouslySetInnerHTML={{ __html: propre }} />;
});

/** Texte sans balise d'un fragment HTML (libellé accessible, export). */
export function texteBrut(html: string): string {
  if (!BALISE.test(html)) return html;
  const gabarit = document.createElement('template');
  gabarit.innerHTML = assainir(html);
  return gabarit.content.textContent ?? '';
}
