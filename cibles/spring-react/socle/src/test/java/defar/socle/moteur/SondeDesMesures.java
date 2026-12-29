package defar.socle.moteur;

import defar.socle.expressions.Contexte;

/** Accès des tests au contexte d'évaluation du moteur et au compte fait par la base ({@link Mesures}). */
public final class SondeDesMesures {

    private SondeDesMesures() {
    }

    public static Contexte contexte(Moteur moteur, Object donnees) {
        return moteur.contexte(Session.SYSTEME, donnees, null);
    }

    /** Nombre compté par la base seule, ou {@code null} si elle ne sait pas juger toute la condition. */
    public static Long compter(Moteur moteur, String entite, Object condition, Object soi) {
        return new Mesures(moteur, Session.SYSTEME).compter(entite, condition, contexte(moteur, soi).pourLaMesureDe(soi));
    }
}
