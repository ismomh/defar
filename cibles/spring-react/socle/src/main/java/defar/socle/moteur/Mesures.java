package defar.socle.moteur;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.donnees.ErreurFiltre;
import defar.socle.donnees.Filtre;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Contexte;
import defar.socle.expressions.Enregistrements;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Operateurs;
import defar.socle.expressions.SousEnsembleTraduisible;
import defar.socle.expressions.Valeurs;
import defar.socle.modele.Entite;

/**
 * Enregistrements que parcourt « measure » (docs/execution.md, « Mesurer d'autres enregistrements ») : ceux d'une
 * entité, vivants, sans filtre de droits. Ce que la base sait juger de la condition restreint la requête (« self » y est
 * remplacé par sa valeur) ; l'évaluateur rejuge la condition entière sur les enregistrements lus. Un nombre se compte
 * dans la base quand elle juge toute la condition.
 */
final class Mesures implements Enregistrements {

    /** Ce que « self » ne sait pas écrire dans une requête : la condition est alors jugée en mémoire. */
    private static final class SansTraduction extends RuntimeException {
        private static final long serialVersionUID = 1L;

        SansTraduction() {
            super(null, null, false, false);
        }
    }

    private final Moteur moteur;
    private final Session session;

    Mesures(Moteur moteur, Session session) {
        this.moteur = moteur;
        this.session = session;
    }

    private record Selection(Entite entite, Requete requete, boolean entiere) {
    }

    @Override
    public List<?> lire(String ref, Object condition, Contexte contexte) {
        Selection selection = selection(ref, condition, contexte);
        return moteur.magasin.enregistrements(selection.requete()).stream().map(enr -> moteur.vue(selection.entite(), enr, Session.SYSTEME)).toList();
    }

    @Override
    public Long compter(String ref, Object condition, Contexte contexte) {
        Selection selection = selection(ref, condition, contexte);
        return selection.entiere() ? moteur.magasin.compter(selection.requete()) : null;
    }

    private Selection selection(String ref, Object condition, Contexte contexte) {
        Entite entite = moteur.modele.entites().get(ref);
        if (entite == null) {
            throw new IllegalArgumentException("entité inconnue : " + ref);
        }
        moteur.avantDeLire();
        Requete requete = new Requete(moteur.modele, entite);
        boolean entiere = true;
        for (Object partie : parties(condition)) {
            Filtre filtre = traduisible(entite, partie, contexte);
            if (filtre == null) {
                entiere = false;
            } else {
                requete.si(moteur.traducteur(session).traduire(filtre, requete.jointures(), contexte));
            }
        }
        return new Selection(entite, requete, entiere);
    }

    /** Conditions que réunit un « et », de proche en proche ; la condition elle-même sinon. */
    private static List<Object> parties(Object condition) {
        if (Valeurs.estOperation(condition) && Valeurs.operateur(condition).equals("and") && Valeurs.brut(condition) instanceof List<?> termes && !termes.isEmpty()) {
            List<Object> parties = new ArrayList<>();
            termes.forEach(terme -> parties.addAll(parties(terme)));
            return parties;
        }
        List<Object> seule = new ArrayList<>(1);
        seule.add(condition);
        return seule;
    }

    /** La partie de condition en filtre, « self » remplacé ; {@code null} si la base ne sait pas la juger. */
    private Filtre traduisible(Entite entite, Object partie, Contexte contexte) {
        try {
            Object arbre = sansSoi(partie, contexte.soi().donnees());
            if (!SousEnsembleTraduisible.operateursNonTraduisibles(arbre).isEmpty()) {
                return null;
            }
            Filtre filtre = Filtre.de(Expression.de(arbre), contexte.params());
            // Traduit d'abord à part : une traduction refusée en chemin ne laisse rien dans la requête.
            moteur.traducteur(session).traduire(filtre, new Requete(moteur.modele, entite).jointures(), contexte);
            return filtre;
        } catch (SansTraduction | ErreurFiltre refus) {
            return null;
        }
    }

    private static Object sansSoi(Object expr, Object soi) {
        if (expr instanceof List<?> liste) {
            List<Object> sortie = new ArrayList<>(liste.size());
            liste.forEach(element -> sortie.add(sansSoi(element, soi)));
            return sortie;
        }
        if (!(expr instanceof Map<?, ?> objet)) {
            return expr;
        }
        if (Valeurs.estOperation(expr) && Valeurs.operateur(expr).equals(Operateurs.SOI)) {
            Object valeur = soi;
            for (String segment : String.valueOf(Operateurs.arguments(Valeurs.brut(expr)).get(0)).split("\\.", -1)) {
                valeur = Valeurs.membre(valeur, segment);
                if (valeur == null) {
                    return null;
                }
            }
            if (valeur instanceof Map) {
                valeur = Valeurs.identifiant(valeur);
            }
            if (valeur == null || valeur instanceof List) {
                throw new SansTraduction();
            }
            return valeur;
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        objet.forEach((cle, valeur) -> sortie.put((String) cle, sansSoi(valeur, soi)));
        return sortie;
    }
}
