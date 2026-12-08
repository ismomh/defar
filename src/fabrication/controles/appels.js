// Famille « appels » (docs/conception-primitives.md, section 13 ; docs/fabrication.md) : appels sortants
// envoyés aussitôt, clé d'idempotence stable, délais de reprise de la table, résultat émis une fois, aucun
// appel sans transition validée. Ne joue rien pour un modèle sans réaction callService.
//
// Comme les autres familles, l'attendu se déduit du seul modèle résolu par des règles écrites une seconde
// fois ici (table des délais de reprise, forme de la clé d'idempotence, refus et validation à blanc). Le
// contrôle d'une valeur par le sous-ensemble de JSON Schema (conformeAuSchema) est pris ailleurs, et c'est
// voulu : il est figé par tests/vecteurs/services.json — une des « fonctions des vecteurs » de la
// section 13, sans dépendre du transport de l'oracle.
import { conformeAuSchema } from '../../primitives.js';
import { evaluer } from '../../evaluation.js';
import { droitsSur, premierEcart } from './contexte.js';

/** Délais entre deux tentatives d'un appel (section 8.5) : 1 min, 5 min, 15 min, 1 h, 4 h, puis 4 h. */
const DELAIS_DE_REPRISE = [60_000, 300_000, 900_000, 3_600_000, 14_400_000];
const delaiApres = (tentative) => DELAIS_DE_REPRISE[Math.min(tentative, DELAIS_DE_REPRISE.length) - 1];
const secondes = (ms) => `PT${Math.round(ms / 1000)}S`;
const enClair = (ms) => (ms % 3_600_000 === 0 ? `${ms / 3_600_000} h` : `${ms / 60_000} min`);

/** Événements émis par une transition (actions onComplete « emit »). */
const emisPar = (t) => (t.onComplete ?? []).filter((a) => typeof a?.emit === 'string').map((a) => a.emit);

