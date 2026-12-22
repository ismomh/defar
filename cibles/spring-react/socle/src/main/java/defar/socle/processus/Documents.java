package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.documents.CodeDeVerification;
import defar.socle.documents.Pdf;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Ressources;
import defar.socle.moteur.Acces;
import defar.socle.moteur.Lecture;
import defar.socle.moteur.MiseEnForme;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.moteur.Session;

/**
 * Documents d'un enregistrement (docs/execution.md, « Documents » ; docs/conception-documents.md, décisions 6 à 8,
 * section 6) : portage de {@code src/execution/documents.js}. Un document est un gabarit PDF à champs, rempli par une
 * correspondance à sources fermées ({@code value}, {@code step}, {@code transition}, {@code status},
 * {@code verification}) :
 * <ul>
 * <li>à la demande ({@code GET …/{id}/_documents/{nom}}), par un rôle qui cite le document dans sa rubrique
 * {@code documents} ET voit lui-même l'enregistrement par son filtre et sa portée ; marqué « Document non
 * définitif », rien n'est conservé ;</li>
 * <li>figé, par l'action {@code produce} d'une transition, dans sa transaction : le PDF est rangé dans
 * {@code defar_fichier} avec sa marque (document, enregistrement, empreinte, code) et devient la valeur de l'attribut
 * {@code attachTo}.</li>
 * </ul>
 * Les valeurs canoniques ({@value #FORMAT}), seules comparées entre les moteurs, sont calculées ici puis jointes au PDF
 * ({@code valeurs.json}). Un spécimen de signature (attribut image {@code renderOnly}) n'est lu que par le rendu.
 */
final class Documents {

    static final String FORMAT = "defar-document-valeurs/1";
    static final String MENTION_DEFINITIF = "Document définitif";
    static final String MENTION_NON_DEFINITIF = "Document non définitif";
    /** Issue d'une étape, telle que l'écrit une source {@code step} montrée en {@code outcome}. */
    static final Map<String, String> ISSUES = Map.of("approved", "Accord", "rejected", "Refus", "skipped", "Étape passée");

    private static final Pattern FINS_DE_LIGNE = Pattern.compile("\r\n?");

    private final Moteur moteur;
    private final Historique historique;
    private final JdbcTemplate jdbc;
    private final MiseEnForme miseEnForme;

    Documents(Moteur moteur, Historique historique) {
        this.moteur = moteur;
        this.historique = historique;
        this.jdbc = moteur.magasin().jdbc();
        this.miseEnForme = new MiseEnForme(moteur.modele());
    }

    /** Le modèle déclare-t-il au moins un document ? */
    boolean avecDocuments() {
        return !moteur.modele().documents().isEmpty();
    }

    /** Rôles (parmi ceux de l'accès) qui citent le document dans leur rubrique {@code documents}. */
    private List<Acces.RoleSur> rolesQuiCitent(List<Acces.RoleSur> roles, String refDoc) {
        return roles.stream().filter(r -> {
            var role = moteur.modele().rolesDeModule().get(r.role());
            return role != null && role.documents().contains(refDoc);
        }).toList();
    }

    /**
     * Documents que la session peut obtenir à la demande sur cet enregistrement ({@code _allowed.documents}) : ceux
     * qu'un de ses rôles cite et qui voit lui-même l'enregistrement (rôles de l'accès : retenus par leur filtre et leur
     * portée, après {@code for}). L'accès d'approbateur ne compte pas. Rend les noms courts des documents.
     */
    List<String> permis(Session session, String ref, Acces acces) {
        List<String> noms = new ArrayList<>();
        moteur.modele().documentsDe(ref).forEach((refDoc, d) -> {
            if (session.systeme() || acces.systeme() || !rolesQuiCitent(acces.roles(), refDoc).isEmpty()) {
                noms.add((String) d.get("name"));
            }
        });
        return noms;
    }

    // ---------------------------------------------------------------- valeurs canoniques

    /**
     * Ce qu'un calcul rend : les valeurs canoniques, et ce qu'il faut pour le rendu.
     *
     * @param valeurs valeurs canoniques ({@value #FORMAT})
     * @param champs  valeurs à écrire dans les champs (hors boutons)
     * @param images  nom d'un bouton → octets de l'image
     */
    record Calcul(Map<String, Object> valeurs, List<Pdf.Valeur> champs, Map<String, byte[]> images) {
    }

    /** Valeur au bout d'un chemin, et le membre qui la porte. */
    private record Lu(Object valeur, Membre membre) {
        static final Lu VIDE = new Lu(null, null);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> objet(Object o) {
        return o instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    /**
     * Valeurs canoniques d'un document sur un enregistrement, et ce qu'il faut pour le rendre.
     *
     * @param session   le système pour un document figé ou une observation ; la personne pour un document à la demande
     * @param roles     rôles de la session qui permettent le document (portée des chemins cloisonnés)
     * @param definitif document figé
     * @param code      code de vérification, ou {@code null}
     * @param producedAt instant de production (ISO)
     */
    Calcul valeursCanoniques(String refDoc, Entite e, Map<String, Object> enr, Session session, List<Acces.RoleSur> roles, boolean definitif,
            String code, String producedAt) {
        Map<String, Object> doc = moteur.modele().documents().get(refDoc);
        Map<String, Map<String, Object>> inventaire = new LinkedHashMap<>();
        for (Object c : (List<?>) objet(objet(doc.get("template")).get("inventory")).getOrDefault("fields", List.of())) {
            inventaire.put((String) objet(c).get("name"), objet(c));
        }
        Map<String, Rangees> lignes = lignesDesRangees(doc, e, enr);
        Map<String, Object> fields = new LinkedHashMap<>();
        List<Pdf.Valeur> champs = new ArrayList<>();
        Map<String, byte[]> images = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entree : objet(doc.get("fields")).entrySet()) {
            String nom = entree.getKey();
            Map<String, Object> champ = inventaire.get(nom);
            if (champ == null) {
                continue; // le validateur l'a refusé ; un gabarit remplacé sans relecture n'est pas rempli
            }
            String type = (String) champ.get("type");
            Object[] image = new Object[1];
            Object canon = valeurDuChamp(doc, e, enr, lignes, session, roles, definitif, code, type, objet(entree.getValue()), image);
            fields.put(nom, canon);
            if ("button".equals(type)) {
                if (image[0] != null) {
                    images.put(nom, (byte[]) image[0]);
                }
            } else if ("checkbox".equals(type)) {
                champs.add(new Pdf.Valeur(nom, type, Boolean.TRUE.equals(canon)));
            } else {
                champs.add(new Pdf.Valeur(nom, type, canon));
            }
        }
        if (doc.get("blank") instanceof List<?> vides) {
            vides.forEach(nom -> fields.put((String) nom, null));
        }
        Map<String, Object> valeurs = new LinkedHashMap<>();
        valeurs.put("format", FORMAT);
        valeurs.put("document", refDoc);
        valeurs.put("template", objet(doc.get("template")).get("resource"));
        valeurs.put("record", enr.get(Magasin.ID));
        valeurs.put("definitive", definitif);
        valeurs.put("producedAt", producedAt);
        valeurs.put("fields", fields);
        return new Calcul(valeurs, champs, images);
    }

    /** Lignes d'une composition montrée par des rangées, dans l'ordre de l'écran. */
    private record Rangees(Entite entite, List<Map<String, Object>> lignes) {
    }

    /**
     * Lignes répétées ({@code rows} ; docs/conception-rapports.md, décision R7), par composition citée. Un enregistrement
     * qui a plus de lignes que de rangées (écrit avant la borne) est refusé (422) : rien n'est omis en silence.
     */
    private Map<String, Rangees> lignesDesRangees(Map<String, Object> doc, Entite e, Map<String, Object> enr) {
        Map<String, Rangees> lignes = new LinkedHashMap<>();
        for (Object o : objet(doc.get("rows")).values()) {
            Map<String, Object> rangees = objet(o);
            String relation = (String) rangees.get("relation");
            int nombre = ((Number) rangees.get("count")).intValue();
            Membre m = e.membre(relation);
            List<Map<String, Object>> liste = moteur.lies(e, enr, m);
            if (liste.size() > nombre) {
                throw Probleme.invalide(List.of(Probleme.erreur(relation, "document", "« " + doc.get("label") + " » ne peut pas être produit : « "
                        + m.libelle() + " » compte " + liste.size() + " lignes, le gabarit en contient " + nombre + " au plus")));
            }
            lignes.put(relation, new Rangees(moteur.modele().entite(m.cible()), liste));
        }
        return lignes;
    }

    /** Valeur canonique d'un champ ; {@code image[0]} reçoit les octets posés dans un bouton. */
    private Object valeurDuChamp(Map<String, Object> doc, Entite e, Map<String, Object> enr, Map<String, Rangees> lignes, Session session,
            List<Acces.RoleSur> roles, boolean definitif, String code, String type, Map<String, Object> source, Object[] image) {
        if (Boolean.TRUE.equals(source.get("status"))) {
            return definitif ? MENTION_DEFINITIF : MENTION_NON_DEFINITIF;
        }
        if (Boolean.TRUE.equals(source.get("verification"))) {
            return code;
        }
        if (source.get("value") instanceof String chemin) {
            Lu lu;
            if (source.get("row") instanceof Map<?, ?> rangee) {
                // Champ d'une rangée : lu depuis la ligne de ce rang ; une rangée sans ligne reste vide.
                Rangees r = lignes.get((String) rangee.get("relation"));
                int rang = ((Number) rangee.get("index")).intValue();
                lu = rang > r.lignes().size() ? Lu.VIDE : valeurAuChemin(r.entite(), r.lignes().get(rang - 1), chemin, session, roles);
            } else {
                lu = valeurAuChemin(e, enr, chemin, session, roles);
            }
            Object valeur = lu.valeur();
            switch (type) {
                case "checkbox" -> {
                    return valeur instanceof Boolean b ? b : null;
                }
                case "radio", "dropdown", "list" -> {
                    if (valeur == null || "".equals(valeur)) {
                        return null;
                    }
                    String cle = texteJs(valeur);
                    Object option = objet(source.get("options")).get(cle);
                    return option != null ? texteJs(option) : cle;
                }
                case "button" -> {
                    byte[] octets = valeur instanceof Map<?, ?> fichier ? octetsDuFichier(fichier.get(Magasin.ID)) : null;
                    if (octets == null) {
                        return null;
                    }
                    image[0] = octets;
                    return Map.of("image", CodeDeVerification.sha256(octets));
                }
                default -> {
                    return texte(miseEnForme.formater(valeur, lu.membre(), true));
                }
            }
        }
        // step ou transition : une entrée de l'historique, figée au moment de l'acte.
        Historique.Acte acte = null;
        String id = (String) enr.get(Magasin.ID);
        if (source.get("step") instanceof String etape) {
            int point = etape.indexOf('.');
            String circuit = etape.substring(0, point);
            String run = dernierTour(e.ref(), id, circuit);
            acte = run == null ? null : historique.derniereEtape(e.ref(), id, run, etape.substring(point + 1));
        } else if (source.get("transition") instanceof String transition) {
            acte = historique.derniereTransition(e.ref(), id, transition);
        }
        if (acte == null) {
            return null;
        }
        return switch (String.valueOf(source.get("show"))) {
            case "by" -> texte(acte.parLibelle());
            case "onBehalfOf" -> texte(acte.pourLibelle());
            case "at" -> texte(miseEnForme.formater(acte.instant(), null));
            case "outcome" -> texte(acte.issue() == null ? null : ISSUES.getOrDefault(acte.issue(), acte.issue()));
            case "signature" -> {
                byte[] octets = specimenDe(objet(doc.get("specimens")), acte.par());
                image[0] = octets;
                Map<String, Object> signature = new LinkedHashMap<>();
                signature.put("image", octets == null ? null : CodeDeVerification.sha256(octets));
                signature.put("by", acte.par());
                yield signature;
            }
            default -> null;
        };
    }

    /** Identifiant du dernier tour (le plus récent ouvert) d'un circuit sur l'enregistrement, ou {@code null}. */
    private String dernierTour(String ref, String id, String circuit) {
        if (Identifiants.uuid(id) == null) {
            return null;
        }
        List<String> tours = jdbc.queryForList("SELECT " + citer(Nommage.ID) + "::text FROM " + citer(Nommage.TABLE_APPROBATIONS)
                + " WHERE \"entite\" = ? AND \"enregistrement\" = ? AND \"circuit\" = ? ORDER BY \"rang\" DESC LIMIT 1", String.class, ref,
                Identifiants.uuid(id), circuit);
        return tours.isEmpty() ? null : tours.get(0);
    }

    /**
     * Valeur au bout d'un chemin d'attribut (à travers des relations vers un enregistrement), lue comme le système. À
     * la demande (session non système), la suite d'un chemin qui traverse une relation vers une entité cloisonnée vaut
     * vide si la cible n'est pas visible à l'utilisateur (règle 9b) ; le lien lui-même reste montré comme dans la fiche.
     */
    private Lu valeurAuChemin(Entite e, Map<String, Object> enr, String chemin, Session session, List<Acces.RoleSur> roles) {
        String[] segments = chemin.split("\\.", -1);
        Entite courante = e;
        Object v = moteur.vue(e, enr, Session.SYSTEME);
        for (int i = 0; i < segments.length; i++) {
            Membre m = courante == null ? null : courante.membre(segments[i]);
            if (m == null || !(v instanceof Map<?, ?> objet)) {
                return Lu.VIDE;
            }
            Object suivant = objet.get(segments[i]);
            if (i == segments.length - 1) {
                // Une relation vers plusieurs au bout du chemin est refusée par le validateur ; par prudence, rien n'est lu.
                return m.estRelation() && !m.versUn() ? Lu.VIDE : new Lu(suivant, m);
            }
            if (!m.versUn() || !(suivant instanceof Map<?, ?> cibleVue)) {
                return Lu.VIDE;
            }
            Entite cible = moteur.modele().entite(m.cible());
            if (!session.systeme() && moteur.estCloisonnee(cible.ref())) {
                Map<String, Object> enrCible = moteur.magasin().lire(cible, cibleVue.get(Magasin.ID));
                if (enrCible == null || !moteur.cibleVisible(session, cible, enrCible, roles)) {
                    return Lu.VIDE;
                }
            }
            v = suivant;
            courante = cible;
        }
        return Lu.VIDE;
    }

    /** Texte d'un champ : NFC, retours à la ligne en {@code \n} ; vide → {@code null}. */
    private static String texte(String v) {
        if (v == null) {
            return null;
        }
        String t = Normalizer.normalize(FINS_DE_LIGNE.matcher(v).replaceAll("\n"), Normalizer.Form.NFC);
        return t.isEmpty() ? null : t;
    }

    /** {@code String(v)} de JavaScript pour une valeur simple. */
    private static String texteJs(Object v) {
        if (Valeurs.estNombre(v)) {
            return Nombres.ecrire(Nombres.decimal(v));
        }
        return String.valueOf(v);
    }

    /** Octets d'un fichier de {@code defar_fichier}, ou {@code null}. */
    private byte[] octetsDuFichier(Object id) {
        Magasin.Fichier fichier = id == null ? null : moteur.magasin().contenuDuFichier(id);
        return fichier == null ? null : fichier.contenu();
    }

    /**
     * Spécimen de la personne {@code login} dans le registre du document ({@code { entity, attribute }}) : l'image de
     * l'enregistrement du registre dont le titulaire ({@code renderOnly.holder}) est l'enregistrement utilisateur de ce
     * login, lue au moment du rendu. Rend les octets, ou {@code null}.
     */
    private byte[] specimenDe(Map<String, Object> registre, String login) {
        if (registre.isEmpty() || login == null) {
            return null;
        }
        Entite entite = moteur.modele().entites().get((String) registre.get("entity"));
        Membre membre = entite == null ? null : entite.membre((String) registre.get("attribute"));
        Object titulaire = membre == null ? null : objet(membre.option("renderOnly")).get("holder");
        Membre relation = titulaire instanceof String nom ? entite.membre(nom) : null;
        Map<String, Object> utilisateur = relation == null ? null : moteur.enregistrementUtilisateur(login);
        if (utilisateur == null) {
            return null;
        }
        Object idUtilisateur = utilisateur.get(Magasin.ID);
        Map<String, Object> ligne = null;
        if (relation.estRelation() && moteur.modele().porteLaRelation(entite, relation)) {
            Requete requete = new Requete(moteur.modele(), entite);
            ligne = moteur.magasin().premier(requete.si(moteur.magasin().designe(requete, relation, idUtilisateur)));
        } else {
            for (Map<String, Object> candidat : moteur.magasin().enregistrements(new Requete(moteur.modele(), entite))) {
                if (moteur.vue(entite, candidat, Session.SYSTEME).get(relation.nom()) instanceof Map<?, ?> lie && idUtilisateur.equals(lie.get(Magasin.ID))) {
                    ligne = candidat;
                    break;
                }
            }
        }
        if (ligne == null || Boolean.TRUE.equals(ligne.get(Magasin.SUPPRIME))) {
            return null;
        }
        return ligne.get(membre.nom()) instanceof Map<?, ?> fichier ? octetsDuFichier(fichier.get(Magasin.ID)) : null;
    }

    // ---------------------------------------------------------------- rendu

    /** Octets du gabarit d'un document (ressource reçue avec le modèle). */
    private byte[] gabaritDe(Map<String, Object> doc) {
        String empreinte = (String) objet(doc.get("template")).get("resource");
        Ressources.Ressource r = empreinte == null ? null : moteur.ressources().ressource(empreinte);
        if (r == null) {
            throw new IllegalStateException("gabarit du document « " + doc.get("label") + " » absent des ressources reçues avec le modèle (" + empreinte + ")");
        }
        return r.octets();
    }

    /**
     * Rend le PDF d'un document : gabarit rempli dans la police du projet (ou la police par défaut), champs en lecture seule, valeurs canoniques
     * jointes, mention « Document non définitif » sur chaque page s'il ne l'est pas. Un échec de rendu (option absente,
     * texte trop long, image illisible) est un refus 422 qui nomme le document.
     */
    private byte[] rendre(String refDoc, Calcul calcul, String chemin) {
        Map<String, Object> doc = moteur.modele().documents().get(refDoc);
        boolean definitif = Boolean.TRUE.equals(calcul.valeurs().get("definitive"));
        try {
            return Pdf.remplir(new Pdf.Remplissage(gabaritDe(doc), moteur.policeDesDocuments(), calcul.champs(), calcul.images(),
                    definitif ? null : MENTION_NON_DEFINITIF, Json.ecrire(calcul.valeurs()), (String) calcul.valeurs().get("producedAt")));
        } catch (Pdf.ErreurDeRendu ex) {
            throw Probleme.invalide(List.of(Probleme.erreur(chemin, "document", "« " + doc.get("label") + " » ne peut pas être produit : " + ex.getMessage())));
        }
    }

    // ---------------------------------------------------------------- à la demande

    /**
     * Document à la demande.
     *
     * @param valeurs valeurs canoniques
     * @param pdf     octets du PDF, ou {@code null} quand seules les valeurs sont demandées
     * @param nom     nom du fichier ({@code <nom>.pdf})
     */
    record Rendu(Map<String, Object> valeurs, byte[] pdf, String nom) {
    }

    /** Document d'une entité par son nom court (celui du module de l'entité), ou 404. */
    private String documentDe(Entite e, String nom) {
        String refDoc = e.module() + ":" + nom;
        Map<String, Object> doc = moteur.modele().documents().get(refDoc);
        if (doc == null || !e.ref().equals(doc.get("entity"))) {
            throw Probleme.introuvable("« " + nom + " » n'est pas un document de cette entité");
        }
        return refDoc;
    }

    /**
     * {@code GET /api/data/{module}/{Entité}/{id}/_documents/{nom}} : 404 si l'enregistrement n'est pas visible (403
     * sans aucun droit sur l'entité, comme la fiche) ; 403 s'il l'est sans qu'un rôle qui cite le document le voie
     * lui-même ; sinon le PDF à la demande (« Document non définitif »), ou ses valeurs canoniques avec
     * {@code format=values}. Rien n'est conservé.
     */
    Rendu aLaDemande(Session session, String ref, String id, String nom, boolean seulementLesValeurs) {
        Entite e = moteur.entite(ref);
        String refDoc = documentDe(e, nom);
        return moteur.transaction(() -> {
            Lecture.Visible visible = moteur.lecture().visible(session, e, id);
            List<Acces.RoleSur> roles = session.systeme() ? List.of() : rolesQuiCitent(visible.acces().roles(), refDoc);
            if (!session.systeme() && roles.isEmpty()) {
                throw Probleme.interdit("vous ne pouvez pas obtenir le document « " + moteur.modele().documents().get(refDoc).get("label")
                        + " » de cet enregistrement");
            }
            Calcul calcul = valeursCanoniques(refDoc, e, visible.enr(), session, roles, false, null, moteur.instant());
            if (seulementLesValeurs) {
                return new Rendu(calcul.valeurs(), null, nom + ".pdf");
            }
            return new Rendu(calcul.valeurs(), rendre(refDoc, calcul, nom), nom + ".pdf");
        });
    }

    // ---------------------------------------------------------------- figé

    /**
     * Action {@code produce} d'une transition ({@code { document, attachTo }}), dans sa transaction, après les actions
     * qui la précèdent : le document est calculé comme le système, rendu, rangé dans {@code defar_fichier} avec sa
     * marque, et sa valeur de fichier est rendue (l'appelant l'écrit dans {@code attachTo}). Un échec de rendu fait
     * échouer la transition (422).
     */
    Map<String, Object> produire(Entite e, Map<String, Object> enr, Map<String, Object> produce) {
        String refDoc = (String) produce.get("document");
        String attachTo = (String) produce.get("attachTo");
        Map<String, Object> doc = moteur.modele().documents().get(refDoc);
        String id = Identifiants.nouveau();
        String producedAt = moteur.instant();
        Calcul sansCode = valeursCanoniques(refDoc, e, enr, Session.SYSTEME, List.of(), true, null, producedAt);
        String code = CodeDeVerification.code(id, CodeDeVerification.sha256(CodeDeVerification.jsonCanonique(sansCode.valeurs())));
        Calcul calcul = valeursCanoniques(refDoc, e, enr, Session.SYSTEME, List.of(), true, code, producedAt);
        byte[] pdf = rendre(refDoc, calcul, attachTo);
        Magasin.Fichier fichier = new Magasin.Fichier(id, doc.get("name") + ".pdf", "application/pdf", pdf.length, pdf, null, false,
                new Magasin.Production(refDoc, (String) enr.get(Magasin.ID), CodeDeVerification.sha256(pdf), code));
        moteur.magasin().deposerFichier(fichier, Instant.parse(producedAt));
        return Magasin.valeurDeFichier(fichier);
    }

    /**
     * {@code GET /api/documents/verification/{code}}, ouvert à tout utilisateur connecté : 404 si le code est inconnu ;
     * sinon {@code { document, label, producedAt, sha256 }} ({@code label} : celui du document), plus
     * {@code record { id, label }} si l'utilisateur lit l'enregistrement ({@code label} : son {@code _display}).
     */
    Map<String, Object> verifier(Session session, String saisi) {
        String code = CodeDeVerification.normalise(saisi);
        return moteur.transaction(() -> {
            Magasin.Fichier fichier = code == null ? null : moteur.magasin().fichierProduit(code);
            if (fichier == null) {
                throw Probleme.introuvable("code de vérification inconnu");
            }
            Magasin.Production p = fichier.production();
            Map<String, Object> doc = moteur.modele().documents().get(p.document());
            Map<String, Object> sortie = new LinkedHashMap<>();
            sortie.put("document", p.document());
            sortie.put("label", doc == null || doc.get("label") == null ? p.document() : doc.get("label"));
            sortie.put("producedAt", moteur.magasin().deposeLe(fichier.id()));
            sortie.put("sha256", p.sha256());
            Entite e = doc == null ? null : moteur.modele().entites().get((String) doc.get("entity"));
            Map<String, Object> enr = e == null ? null : moteur.magasin().lire(e, p.enregistrement());
            if (enr != null && !Boolean.TRUE.equals(enr.get(Magasin.SUPPRIME)) && moteur.acces(session, e, enr).visible()) {
                Map<String, Object> enregistrement = new LinkedHashMap<>();
                enregistrement.put("id", enr.get(Magasin.ID));
                enregistrement.put("label", moteur.affichage(e, enr));
                sortie.put("record", enregistrement);
            }
            return sortie;
        });
    }

    // ---------------------------------------------------------------- observation (essai, scénarios, vecteurs)

    /**
     * Valeurs canoniques observées sans contrôle de droits ({@code POST /api/essai/observer}, constat
     * {@code document}) : {@code produit} lit le {@code valeurs.json} joint au fichier de l'attribut {@code attachTo}
     * d'une action {@code produce} de ce document ; sinon le document à la demande, calculé comme le système. Rend
     * {@code { valeurs }} (nul s'il n'y a pas de document figé) ou {@code { erreur }}.
     */
    Map<String, Object> observer(String ref, String id, String nom, boolean produit) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        Entite e = moteur.modele().entites().get(ref);
        String refDoc = e == null ? nom : nom.contains(":") ? nom : e.module() + ":" + nom;
        Map<String, Object> doc = moteur.modele().documents().get(refDoc);
        if (e == null || doc == null || !ref.equals(doc.get("entity"))) {
            sortie.put("erreur", "« " + nom + " » n'est pas un document de cette entité");
            return sortie;
        }
        return moteur.transaction(() -> {
            Map<String, Object> enr = moteur.magasin().lire(e, id);
            if (enr == null) {
                sortie.put("erreur", "enregistrement inconnu");
                return sortie;
            }
            if (!produit) {
                sortie.put("valeurs", valeursCanoniques(refDoc, e, enr, Session.SYSTEME, List.of(), false, null, moteur.instant()).valeurs());
                return sortie;
            }
            for (String attribut : attributsDeProduction(ref, refDoc)) {
                Object idFichier = enr.get(attribut) instanceof Map<?, ?> f ? f.get(Magasin.ID) : null;
                Magasin.Fichier fichier = idFichier == null ? null : moteur.magasin().contenuDuFichier(idFichier);
                if (fichier == null || fichier.production() == null || !refDoc.equals(fichier.production().document())) {
                    continue;
                }
                String joint = Pdf.valeursJointes(fichier.contenu());
                sortie.put("valeurs", joint == null ? null : Json.lire(joint));
                return sortie;
            }
            sortie.put("valeurs", null);
            return sortie;
        });
    }

    /** Attributs {@code attachTo} des actions {@code produce} de ce document dans les workflows de l'entité. */
    Set<String> attributsDeProduction(String ref, String refDoc) {
        Set<String> noms = new LinkedHashSet<>();
        for (Map<String, Object> w : moteur.workflowsDe(ref)) {
            for (Object t : w.get("transitions") instanceof List<?> l ? l : List.of()) {
                for (Object action : objet(t).get("onComplete") instanceof List<?> l ? l : List.of()) {
                    Map<String, Object> produce = objet(objet(action).get("produce"));
                    if (refDoc.equals(produce.get("document"))) {
                        noms.add((String) produce.get("attachTo"));
                    }
                }
            }
        }
        return noms;
    }
}
