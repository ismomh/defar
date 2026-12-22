// Préparation des tests unitaires : ce que jsdom ne fournit pas et que les composants attendent.
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

/** Largeur d'écran des requêtes de média : celle de la fenêtre (1024 px dans jsdom), que les tests règlent. */
const largeurRespectee = (requete: string): boolean => {
  const bornes = [...requete.matchAll(/\((min|max)-width: (\d+)px\)/g)];
  return bornes.length > 0 && bornes.every(([, sens, px]) => (sens === 'min' ? window.innerWidth >= Number(px) : window.innerWidth <= Number(px)));
};

if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (requete: string): MediaQueryList => ({
    matches: largeurRespectee(requete),
    media: requete,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

if (typeof globalThis.ResizeObserver !== 'function') {
  globalThis.ResizeObserver = class {
    observe(): void { /* rien à observer dans jsdom */ }
    unobserve(): void { /* idem */ }
    disconnect(): void { /* idem */ }
  };
}

// jsdom ne calcule pas les styles des pseudo-éléments : on évite l'erreur « not implemented ».
const styleCalcule = window.getComputedStyle.bind(window);
window.getComputedStyle = (element: Element) => styleCalcule(element);

// Pas de défilement dans jsdom.
window.scrollTo = () => undefined;
Element.prototype.scrollIntoView = () => undefined;
