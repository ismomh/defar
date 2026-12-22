// Courriel d'une notification (docs/conception-courriels.md, C1 à C5) : la copie, hors de l'application, d'une
// notification qui porte le canal email. Fonctions pures, partagées par la référence, les contrôles dérivés et les
// vecteurs (tests/vecteurs/courriels.json) ; spring-react les reproduit (defar.socle.courriels.Message).

/** Canal d'une notification envoyée par courriel. */
export const CANAL_COURRIEL = 'email';

/** Adresse de l'application dans les courriels composés à l'essai : un domaine réservé, qui ne mène nulle part. */
export const ADRESSE_A_L_ESSAI = 'https://application.example';

/** Longueur maximale d'un objet, en caractères. */
export const LONGUEUR_DE_L_OBJET = 200;

const OBJET_SANS_CONTENU = 'Une notification vous attend';

// Une seule adresse, en ASCII : ni nom affiché, ni liste, ni commentaire (« a@x.org, b@y.org » n'en désigne aucune).
const ATOME = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
const ETIQUETTE = '[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?';
const ADRESSE = new RegExp(`^${ATOME}(?:\\.${ATOME})*@${ETIQUETTE}(?:\\.${ETIQUETTE})+$`);

/** La valeur est-elle exactement une adresse électronique ? */
export function adresseValable(valeur) {
  return typeof valeur === 'string' && valeur.length <= 254 && ADRESSE.test(valeur);
}

/** Texte sur une seule ligne : aucun saut ni caractère de contrôle ne peut ajouter d'en-tête au message. */
function surUneLigne(texte) {
  return String(texte ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').replace(/^ | $/g, '');
}

/** Corps de la notification : sauts de ligne normalisés, sans autre caractère de contrôle ni blanc aux extrémités. */
function surPlusieursLignes(texte) {
  return String(texte ?? '')
    .replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ' ')
    .replace(/^[ \n\t]+|[ \n\t]+$/g, '');
}

function abreger(texte) {
  const caracteres = [...texte];
  return caracteres.length <= LONGUEUR_DE_L_OBJET ? texte : `${caracteres.slice(0, LONGUEUR_DE_L_OBJET - 1).join('')}…`;
}

/** Les courriels de l'application taisent-ils le contenu des notifications (email.content : "notice") ? */
export const contenuTu = (app) => app.email?.content === 'notice';

/** Adresse de la notification dans l'application : elle la marque lue, puis ouvre l'enregistrement. */
export const lienDeNotification = (adressePublique, id) => `${adressePublique.replace(/\/+$/, '')}/notifications/${id}`;

/**
 * Objet et texte du courriel d'une notification.
 * @param {{ app: object, adressePublique: string, notification: { id, label, subject, body } }} options
 * @returns {{ subject: string, text: string }}
 */
export function composerCourriel({ app, adressePublique, notification }) {
  const application = surUneLigne(app.label ?? app.name);
  const tu = contenuTu(app);
  const corps = tu ? `Une notification vous attend dans ${application}.` : surPlusieursLignes(notification.body);
  const objet = tu ? '' : surUneLigne(notification.subject) || surUneLigne(notification.label);
  return {
    subject: abreger(objet || OBJET_SANS_CONTENU),
    text: [
      ...(corps ? [corps] : []),
      `Ouvrir dans l'application :\n${lienDeNotification(adressePublique, notification.id)}`,
      `Message automatique de ${application}. Merci de ne pas y répondre.\n`,
    ].join('\n\n'),
  };
}
