package defar.socle.moteur;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import defar.socle.donnees.Magasin;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Nombres;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.TypeAttribut;

/**
 * Mise en forme d'une valeur dans un texte : nombres, dates et heures dans la langue et le fuseau de l'application,
 * libellés d'énumération, désignation d'un enregistrement lié. Portage de {@code formater} de
 * {@code src/execution/evenements.js}, partagé par les notifications et les documents.
 */
public final class MiseEnForme {

    private final Modele modele;
    private final ZoneId fuseau;
    private final Locale langue;
    private final DateTimeFormatter formatDate;
    private final DateTimeFormatter formatDateHeure;

    public MiseEnForme(Modele modele) {
        this.modele = modele;
        this.fuseau = modele.app().fuseau();
        this.langue = Locale.forLanguageTag(modele.app().langue() == null ? "fr" : modele.app().langue());
        this.formatDate = DateTimeFormatter.ofLocalizedDate(FormatStyle.SHORT).withLocale(langue);
        this.formatDateHeure = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withLocale(langue).withZone(fuseau);
    }

    /** Écrit une valeur dans un message (notifications) : la valeur est reconnue à sa forme. */
    public String formater(Object v, Membre membre) {
        return formater(v, membre, false);
    }

    /**
     * Écrit une valeur. Avec {@code selonLeType} (valeurs canoniques d'un document, que toute cible reproduit), la mise
     * en forme suit le type du membre quand il est connu : un texte qui ressemble à une date reste tel quel ; une date
     * et heure n'est jamais lue comme une date seule ; sans membre, la valeur est reconnue à sa forme.
     */
    public String formater(Object v, Membre membre, boolean selonLeType) {
        if (v == null) {
            return "";
        }
        if (v instanceof List<?> liste) {
            List<String> morceaux = new ArrayList<>();
            liste.forEach(x -> morceaux.add(formater(x, membre, selonLeType)));
            return String.join(", ", morceaux);
        }
        if (v instanceof Boolean booleen) {
            return booleen ? "oui" : "non";
        }
        if (Valeurs.estNombre(v)) {
            // Comme Intl.NumberFormat : au plus trois décimales, arrondi au plus proche (moitié vers l'extérieur).
            NumberFormat format = NumberFormat.getNumberInstance(langue);
            format.setMaximumFractionDigits(3);
            format.setRoundingMode(RoundingMode.HALF_UP);
            BigDecimal nombre = Nombres.decimal(v);
            return format.format(nombre);
        }
        if (v instanceof Map<?, ?> objet) {
            Object designation = objet.get("_display") != null ? objet.get("_display") : objet.get("name") != null ? objet.get("name") : objet.get(Magasin.ID);
            return designation == null ? "" : String.valueOf(designation);
        }
        if (membre != null && membre.enumeration() != null) {
            Enumeration enumeration = modele.enumerations().get(membre.enumeration());
            if (enumeration != null) {
                for (Enumeration.Valeur valeur : enumeration.valeurs()) {
                    if (valeur.code().equals(v)) {
                        return valeur.libelle();
                    }
                }
            }
            return String.valueOf(v);
        }
        if (selonLeType && membre != null && membre.estAttribut() && membre.type() != TypeAttribut.DATE && membre.type() != TypeAttribut.DATETIME) {
            return String.valueOf(v);
        }
        LocalDate date = Temps.lireDate(v);
        if (date != null && !(selonLeType && membre != null && membre.type() == TypeAttribut.DATETIME)) {
            return formatDate.format(date);
        }
        Instant instant = Temps.lireInstant(v, fuseau);
        if (instant != null) {
            return formatDateHeure.format(instant);
        }
        return String.valueOf(v);
    }
}
