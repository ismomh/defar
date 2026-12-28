import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Un essai du seul calcul se passe de page (`@vitest-environment node`).
if (typeof Element !== 'undefined') preparerLaPage();

function preparerLaPage() {
  afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); });
  // jsdom n'a ni observateurs ni media queries.
  class Observateur { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  Object.assign(globalThis, { ResizeObserver: Observateur, IntersectionObserver: Observateur });
  globalThis.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.scrollTo ??= () => {};
  globalThis.CSS ??= {} as typeof CSS;
  CSS.escape ??= (s: string) => s.replace(/[^\w-]/g, (c) => `\\${c}`);
}
