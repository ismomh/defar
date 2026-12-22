import json,re
CSS='''body{margin:0}
.at{--bg:#fff;--side:#f6f6f8;--detail:#fbfbfd;--muted:#f7f7f9;--ctl:#ebebef;--act:#e3e3e8;--ink:#1d1d1f;--ink2:#6e6e73;--ink3:#3a3a3c;--faint:#aeaeb2;--line:#e5e5ea;--soft:#f0f0f2;--cb:#d2d2d7;--fb:#86868b;--acc:#0071e3;--acci:#0058b0;--accs:#eaf2fd;--pri:#1d1d1f;--onpri:#fff;--link:#0066cc;--add:#1e7a3a;--adds:#f1f8f3;--chg:#9a5200;--chgs:#fff6e8;--chgi:#5c3a00;--rem:#b3261e;color-scheme:light;background:var(--bg);color:var(--ink);font:13px/19px -apple-system,"SF Pro Text",Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.at.sombre{--bg:#1c1c1e;--side:#232326;--detail:#18181a;--muted:#2a2a2d;--ctl:#323235;--act:#3a3a3d;--ink:#f5f5f7;--ink2:#a1a1a6;--ink3:#d1d1d6;--faint:#636366;--line:#38383a;--soft:#2c2c2e;--cb:#48484a;--fb:#7c7c80;--acc:#0a6fd8;--acci:#64a8ff;--accs:#1b2a3d;--pri:#f5f5f7;--onpri:#1d1d1f;--link:#64a8ff;--add:#4cc774;--adds:#17281c;--chg:#f0a64a;--chgs:#33240f;--chgi:#ffd59a;--rem:#ff6b61;color-scheme:dark}
.at *{box-sizing:border-box;min-width:0}.at h1,.at h2,.at h3,.at p,.at ul,.at ol{margin:0;padding:0}.at li{list-style:none}
.at a{color:var(--link);text-decoration:none}.at a:hover{text-decoration:underline}
.at button,.at select,.at input{font:inherit;color:inherit}.at :focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.at .b{min-height:32px;padding:5px 14px;border-radius:7px;border:1px solid var(--cb);background:var(--bg);font-weight:500;cursor:pointer}
.at .b.acc{background:var(--acc);border-color:var(--acc);color:#fff}.at .b.pri{background:var(--pri);border-color:var(--pri);color:var(--onpri)}.at .b.rem{color:var(--rem);background:var(--bg)}
.at .b:disabled{background:var(--ctl);border-color:var(--ctl);color:var(--ink2);cursor:not-allowed}
.at .lien{border:0;background:none;padding:0;color:var(--link);cursor:pointer;text-align:start}.at .lien:hover{text-decoration:underline}
.at .seg{display:inline-flex;padding:2px;background:var(--ctl);border-radius:8px}.at .seg button{height:28px;padding:0 14px;border:0;border-radius:6px;background:none;color:var(--ink3);cursor:pointer;white-space:nowrap}
.at .seg button[aria-selected=true]{background:var(--bg);color:var(--ink);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.at .f{height:32px;padding:0 10px;border:1px solid var(--fb);border-radius:7px;background:var(--bg);width:100%;max-width:320px}
.at .carte{background:var(--bg);border:1px solid var(--line);border-radius:12px}.at .s{color:var(--ink2)}.at .m{font-weight:500}.at .t{font-weight:600}.at .c{font-size:12px;line-height:17px}.at .g{font-size:11px;line-height:14px;font-weight:600;color:var(--ink2)}
.at .e{font-size:11px;line-height:14px;font-weight:600;white-space:nowrap}.at .dec{color:var(--chg)}.at .aut{color:var(--add)}.at .per{color:var(--rem)}.at .rien{color:var(--ink2)}
.at .opt{display:flex;gap:10px;align-items:flex-start;padding:11px 14px;border:1px solid var(--cb);border-radius:9px;cursor:pointer;background:var(--bg)}.at .opt:has(input:checked){border-color:var(--acc);box-shadow:0 0 0 1px var(--acc)}.at .opt input[type=radio]{margin:2px 0 0;width:16px;height:16px;flex:none;accent-color:var(--acc)}
.at .alerte{background:var(--chgs);border:1px solid var(--rem);border-radius:9px;color:var(--chgi);padding:14px 16px}
.at .pas{padding:5px 11px;border:1px solid var(--cb);border-radius:9px;white-space:nowrap;background:var(--bg)}.at .pas.n{border-color:var(--acc);color:var(--acci);font-weight:600}.at .fl{color:var(--ink2)}
.at .nav{height:32px;padding:0 10px;display:flex;align-items:center;gap:10px;border-radius:7px;color:var(--ink);background:none;border:0;width:100%;text-align:start;cursor:pointer}.at .nav:hover{background:var(--ctl)}.at .nav[aria-current=page]{background:var(--act);font-weight:500}
.at .lg{display:flex;gap:12px;align-items:baseline;padding:9px 12px;border-radius:9px;color:var(--ink)}.at a.lg:hover{background:var(--muted);text-decoration:none}
.at select:disabled,.at input:disabled{opacity:.7}'''
FONT='<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">'
def page(nom,titre,corps,js,props,w,h):
    props=dict(props); props['$preview']={"width":w,"height":h}
    p=json.dumps(props,ensure_ascii=False).replace("&","&amp;").replace("'","&#39;")
    s=f'''<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>{titre}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONT}
<style>
{CSS}
</style>
</helmet>
{corps}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{p}'>
{js}
</script>
</body>
</html>
'''
    import re as _r
    s=s.replace('« ','«\u00a0').replace(' »','\u00a0»')
    s=_r.sub(r'(?<=[\w»’)]) (?=[?:;!](?:[ <’\'"]|$))','\u00a0',s) if False else s
    open(f'project/{nom}.dc.html','w').write(s)
def si(c,x,p='true'): return f'<sc-if value="{{{{ {c} }}}}" hint-placeholder-val="{{{{ {p} }}}}">{x}</sc-if>'
def ico(d,t=18,c='currentColor'): return f'<svg width="{t}" height="{t}" viewBox="0 0 24 24" fill="none" stroke="{c}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none"><path d="{d}"></path></svg>'
CHECK='M5 12.5l4.5 4.5L19 7.5'
def circuit(pas): 
    o=[]
    for i,(n,neuf) in enumerate(pas):
        if i:o.append('<span class="fl" aria-hidden="true">→</span>')
        o.append(f'<span class="pas{" n" if neuf else ""}">{"+ " if neuf else ""}{n}</span>')
    return '<div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap">'+''.join(o)+'</div>'
CIRCUITS='<div style="display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 10px 12px; align-items: center; background: var(--muted); border-radius: 9px; padding: 12px 14px"><span class="c s">Version 0.1.0</span>'+circuit([('Chef de service',0),('Gestionnaire des salles',0),('Directeur',0)])+'<span class="c s">Version 0.2.0</span>'+circuit([('Chef de service',0),('Sécurité',1),('Gestionnaire des salles',0),('Directeur',0)])+'</div>'

NAV=[('Projet',[('Vue d’ensemble','M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z','',''),('Besoin','M10 6h10M10 12h10M10 18h10M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17','',''),('Anomalies','M12 4l9 16H3zM12 10v4M12 17h.01','0','')]),
('Modèle',[('Objets gérés','M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9','3',''),('Cycles de vie','M4 5h6v5H4zM14 14h6v5h-6zM7 10v3a3 3 0 0 0 3 3h4','1',''),('Écrans','M3 5h18v12H3zM8 21h8M12 17v4','7',''),('Droits','M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z','3','')]),
('Travail',[('Assistant','M4 5h16v11H9l-5 4z','',''),('Propositions','M4 13l2.5-8h11l2.5 8v6H4zM4 13h5l1 2h4l1-2h5','',''),('Brouillon','M6 4v16M18 8v3a4 4 0 0 1-4 4H6M18 4v.01','','allerRevue'),('Versions','M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5','','allerVersion')])]
def nav():
    o='<nav aria-label="Studio" style="{{ navStyle }}">'
    for t,its in NAV:
        o+=f'<div style="display: flex; flex-direction: column; gap: 1px">'+si('large',f'<div class="g" style="padding: 0 10px 6px">{t}</div>')
        for l,d,b,act in its:
            cur={'allerRevue':'navRevue','allerVersion':'navVersion'}.get(act)
            a=(f' onClick="{{{{ {act} }}}}" aria-current="{{{{ {cur} }}}}"' if act else '')
            o+=f'<button type="button" class="nav" aria-label="{l}" title="{l}"{a}>{ico(d)}'+si('large',f'<span style="flex: 1; white-space: nowrap">{l}</span><span class="c s">{b}</span>')+'</button>'
        o+='</div>'
    return o+'</nav>'
HEAD='''<header style="min-height: 52px; display: flex; align-items: center; gap: 16px; padding: 10px 20px; border-bottom: 1px solid var(--line); flex-wrap: wrap">
<div style="display: flex; align-items: center; gap: 8px; flex: 1 1 auto"><span class="t">Gestion des salles</span><span style="color: var(--faint)" aria-hidden="true">/</span><span class="s">{{ fil }}</span></div>
<span class="c s">En service : version 0.1.0</span>
<span style="display: inline-flex; align-items: center; gap: 6px; color: var(--ink3)"><span style="width: 7px; height: 7px; border-radius: 50%; background: #34a853"></span>Modèle valide</span>
<span class="s">{{ personne }}</span>
</header>'''
DECISION='''<sc-for list="{{ decisions }}" as="d" hint-placeholder-count="4">
<article id="{{ d.id }}" class="carte" style="padding: 18px 20px; display: flex; flex-direction: column; gap: 14px">
<div style="display: flex; gap: 16px; align-items: flex-start"><h3 style="flex: 1; font-size: 15px; line-height: 21px; font-weight: 600">{{ d.q }}</h3><span class="e {{ d.classe }}" style="padding-top: 4px">{{ d.mot }}</span></div>
<p class="s">{{ d.nb }}</p>
<sc-if value="{{ d.circuit }}" hint-placeholder-val="{{ false }}">'''+CIRCUITS+'''</sc-if>
<sc-if value="{{ d.fait }}" hint-placeholder-val="{{ false }}">
<div style="display: flex; gap: 10px; align-items: flex-start; background: var(--muted); border-radius: 9px; padding: 12px 14px"><span style="color: {{ d.trait }}; display: flex">'''+ico(CHECK,16)+'''</span><div style="flex: 1"><p class="m">{{ d.resultat }}</p><p class="c s">Décidé par Awa Exemple, le 14 janvier 2027</p></div><sc-if value="{{ peutDecider }}" hint-placeholder-val="{{ true }}"><button type="button" class="lien" onClick="{{ d.modifier }}">Modifier</button></sc-if></div>
</sc-if>
<sc-if value="{{ d.ouverte }}" hint-placeholder-val="{{ true }}">
<sc-if value="{{ d.etats }}" hint-placeholder-val="{{ false }}"><label style="display: flex; flex-direction: column; gap: 6px"><span class="m">Déplacer les réservations vers l’état</span><select class="f" id="etat-{{ d.id }}" value="{{ d.etat }}" onChange="{{ d.changerEtat }}" disabled="{{ lecteur }}"><option value="">Choisir un état</option><option>Brouillon</option><option>Soumise</option><option>Validée</option><option>Rejetée</option><option>Annulée</option></select><span class="c s">Aucun choix n’est proposé : seul le métier peut répondre. Personne ne sera notifié, et l’historique de chaque réservation gardera la trace « Mise à jour 0.2.0 ».</span></label></sc-if>
<sc-if value="{{ d.choix }}" hint-placeholder-val="{{ true }}"><div role="radiogroup" aria-label="{{ d.q }}" style="display: flex; flex-direction: column; gap: 8px">
<sc-for list="{{ d.options }}" as="o" hint-placeholder-count="2"><label class="opt"><input type="radio" name="{{ o.groupe }}" checked="{{ o.on }}" onChange="{{ o.prendre }}" disabled="{{ lecteur }}"><span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span class="m">{{ o.t }}</span><span class="s">{{ o.d }}</span></span><span class="e {{ o.cl }}" style="padding-top: 3px">{{ o.mot }}</span></label></sc-for>
</div></sc-if>
<sc-if value="{{ d.valeur }}" hint-placeholder-val="{{ false }}"><label style="display: flex; flex-direction: column; gap: 6px"><span class="m">Valeur donnée aux 214 réservations</span><input class="f" id="valeur-motif" type="text" value="{{ motif }}" onChange="{{ changerMotif }}"></label></sc-if>
<sc-if value="{{ d.source }}" hint-placeholder-val="{{ false }}"><label style="display: flex; flex-direction: column; gap: 6px"><span class="m">Champ à recopier</span><select class="f" id="source-motif"><option>Objet</option><option>Commentaire</option></select></label></sc-if>
<sc-if value="{{ d.perte }}" hint-placeholder-val="{{ false }}"><div class="alerte" role="alertdialog" aria-label="Supprimer les localisations ?" style="display: flex; flex-direction: column; gap: 10px"><p class="t">Supprimer les localisations des salles ?</p><p>{{ textePerte }} Après la mise en service, seule la sauvegarde faite juste avant permettrait de les retrouver.</p><div style="display: flex; gap: 8px; flex-wrap: wrap"><button type="button" class="b rem" onClick="{{ d.confirmer }}">Supprimer les valeurs</button><button type="button" class="b" onClick="{{ d.renoncer }}">Annuler</button></div></div></sc-if>
<sc-if value="{{ d.bouton }}" hint-placeholder-val="{{ true }}"><div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap"><button type="button" class="b" disabled="{{ d.bloque }}" onClick="{{ d.decider }}">{{ d.verbe }}</button></div></sc-if>
</sc-if>
</article></sc-for>'''
def autre(effet,cl,q,d): return f'<div style="display: flex; gap: 16px; align-items: baseline; padding: 12px 18px; border-top: 1px solid var(--soft)"><div style="flex: 1"><p class="m">{q}</p><p class="s">{d}</p></div><span class="e {cl}">{effet}</span></div>'
AUTO='<div class="carte" style="overflow: hidden; margin-top: 2px">'+autre('Automatique','aut','« Capacité » de « Salle » devient « Places »','Même champ, nouveau nom : ses valeurs suivent.')+autre('Automatique','aut','« Téléphone du demandeur » s’ajoute à « Réservation »','Vide pour les réservations existantes.')+'</div>'
REVUE='''<section aria-label="Brouillon" style="flex: 0 0 {{ colonne }}; border-right: 1px solid var(--line)">
<div style="position: sticky; top: 0">
<div style="padding: 22px 24px 18px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid var(--soft)"><p class="c s">Brouillon · 3 étapes · Awa Exemple</p><h1 style="font-size: 19px; line-height: 25px; font-weight: 600; letter-spacing: -0.015em">Relecture du brouillon</h1><p class="s">7 changements par rapport au projet.</p></div>
<div style="padding: 14px 12px; display: flex; flex-direction: column; gap: 2px">
<sc-for list="{{ lignes }}" as="l" hint-placeholder-count="7"><a class="lg" href="{{ l.href }}"><span style="flex: 1"><span class="m" style="display: block">{{ l.t }}</span><span class="s">{{ l.o }}</span></span><span class="e {{ l.classe }}">{{ l.mot }}</span></a></sc-for>
</div>
<div style="border-top: 1px solid var(--line); padding: 14px 24px; display: flex; flex-direction: column; gap: 10px"><p class="s">{{ piedRevue }}</p><sc-if value="{{ peutDecider }}" hint-placeholder-val="{{ true }}"><div><button type="button" class="b acc" onClick="{{ allerVersion }}">Publier le brouillon</button></div></sc-if></div>
</div></section>
<main style="flex: 1 1 0; background: var(--detail); padding: 24px {{ marge }} 40px; display: flex; flex-direction: column; gap: 20px">
<div class="seg" role="tablist" aria-label="Vue" style="align-self: flex-start"><button type="button" role="tab" aria-selected="{{ ongletUtil }}" onClick="{{ voirUtil }}">Ce que verra l’utilisateur</button><button type="button" role="tab" aria-selected="{{ ongletModele }}" onClick="{{ voirModele }}">Modèle</button><button type="button" role="tab" aria-selected="{{ ongletEffet }}" onClick="{{ voirEffet }}">Effet sur les données{{ pastille }}</button></div>
<sc-if value="{{ autreOnglet }}" hint-placeholder-val="{{ false }}"><p class="s">Cet onglet ne change pas : voir le studio actuel.</p></sc-if>
<sc-if value="{{ ongletEffet }}" hint-placeholder-val="{{ true }}">
<div style="display: flex; flex-direction: column; gap: 6px; max-width: 860px"><h2 style="font-size: 19px; line-height: 25px; font-weight: 600; letter-spacing: -0.015em">{{ resume }}</h2><p class="s">{{ sourceNombres }}</p></div>
<div style="display: flex; flex-direction: column; gap: 12px; max-width: 860px"><p class="g">Décisions</p>'''+DECISION+'''</div>
<div style="display: flex; flex-direction: column; gap: 8px; max-width: 860px"><p class="g">Automatique</p>'''+AUTO+'''</div>
<details style="max-width: 860px"><summary style="cursor: pointer; color: var(--ink3)">Sans effet sur les données : 1 changement</summary><p class="s" style="padding: 8px 0 0 16px">L’écran « Réserver une salle » change de présentation.</p></details>
</sc-if>
</main>'''
def etape(n,titre,corps,ok): return f'<li style="display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 14px"><span style="width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 600; {{{{ {ok} }}}}">{n}</span><div style="padding: 3px 0 28px; display: flex; flex-direction: column; gap: 10px"><h2 style="font-size: 15px; line-height: 22px; font-weight: 600">{titre}</h2>{corps}</div></li>'
VERSION='''<main style="flex: 1 1 0; padding: 32px {{ marge }} 48px; display: flex; flex-direction: column; gap: 28px"><div style="display: flex; flex-direction: column; gap: 6px; max-width: 860px"><h1 style="font-size: 26px; line-height: 32px; font-weight: 600; letter-spacing: -0.02em">Version 0.2.0</h1><p class="s">{{ etatVersion }}</p></div><ol style="max-width: 860px; display: flex; flex-direction: column">'''+etape(1,'Ce qui change depuis la version 0.1.0','<p>{{ resume }}. <span class="s">Tiré de 2 brouillons publiés.</span></p><div><button type="button" class="lien" onClick="{{ allerRevue }}">Voir l’effet sur les données</button></div>','rond1')+etape(2,'Décisions','<div class="carte" style="overflow: hidden"><sc-for list="{{ decisions }}" as="d" hint-placeholder-count="4"><div style="display: flex; gap: 16px; align-items: baseline; padding: 11px 16px; border-bottom: 1px solid var(--soft)"><div style="flex: 1"><p class="m">{{ d.court }}</p><p class="s">{{ d.reponse }}</p></div><sc-if value="{{ d.fait }}" hint-placeholder-val="{{ false }}"><span class="e {{ d.classe }}">{{ d.mot }}</span></sc-if><sc-if value="{{ d.ouverte }}" hint-placeholder-val="{{ true }}"><button type="button" class="lien" onClick="{{ allerRevue }}">Décider</button></sc-if></div></sc-for></div>','rond2')+etape(3,'Préparer la version','<p class="s">Préparer fige le contenu de la version. Rien n’est mis en service : les utilisateurs continuent en 0.1.0.</p><sc-if value="{{ nonPreparee }}" hint-placeholder-val="{{ true }}"><div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap"><button type="button" class="b acc" disabled="{{ versionBloquee }}" onClick="{{ preparer }}">Préparer la version 0.2.0</button><span class="{{ classeRaison }}">{{ raison }}</span></div></sc-if><sc-if value="{{ preparee }}" hint-placeholder-val="{{ false }}"><div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap"><span class="m aut">Préparée le 14 janvier 2027 par Awa Exemple</span><button type="button" class="lien" onClick="{{ rouvrir }}">Rouvrir la préparation</button></div></sc-if>','rond3')+etape(4,'Essai sur une copie des données','<p class="s">{{ essai }}</p><sc-if value="{{ preparee }}" hint-placeholder-val="{{ false }}"><div><button type="button" class="b">Déposer le compte rendu…</button></div><p class="c s">Le compte rendu ne contient que des nombres et des durées, jamais une donnée réelle.</p></sc-if>','rond4')+etape(5,'Mise en service','<p class="s">Faite par l’exploitant, hors du studio. La date sera notée ici, et la version ne pourra plus changer.</p>','rond5')+'''</ol></main>'''
CORPS='<div class="{{ racine }}" style="min-height: 900px; display: flex; flex-direction: column">'+HEAD+'<div style="flex: 1; display: flex">'+nav()+si('estRevue',REVUE)+si('estVersion',VERSION,'false')+'</div></div>'
JS=r'''class Component extends DCLogic {
  constructor(props) {
    super(props);
    const e = props.etat || 'parcours';
    const tout = { etat: 'Annulée', circuit: 0, motif: 0, lieu: 0 };
    const S = {
      parcours: { vue: 'revue', fait: {} },
      partiel: { vue: 'revue', fait: { etat: 'Annulée' } },
      perte: { vue: 'revue', fait: { etat: 'Annulée', circuit: 0, motif: 0 }, choix: { lieu: 1 }, alerte: true },
      bloquee: { vue: 'version', fait: { etat: 'Annulée', motif: 0, lieu: 0 } },
      preparee: { vue: 'version', fait: tout, preparee: true },
      lecteur: { vue: 'revue', fait: { etat: 'Annulée' } },
      sansessai: { vue: 'revue', fait: {} }
    }[e] || {};
    this.state = { vue: 'revue', onglet: 'effet', choix: {}, alerte: false, preparee: false, motif: '', ...S };
  }
  renderVals() {
    const s = this.state, e = this.props.etat || 'parcours';
    const etroit = this.props.largeur === 'etroit', lecteur = e === 'lecteur', connu = e !== 'sansessai';
    const nb = (n, mot) => connu ? n + ' ' + mot : 'Nombre inconnu : aucun essai sur une copie';
    const D = [
      { id: 'etat', court: 'État « Suspendue » retiré', q: 'L’état « Suspendue » est retiré : où vont les réservations qui l’ont ?', nb: nb(37, 'réservations sont à cet état'), etats: true },
      { id: 'circuit', court: 'Visa « Sécurité » ajouté au circuit', q: 'Un visa « Sécurité » s’ajoute : que deviennent les demandes déjà en cours ?', nb: nb(12, 'demandes attendent un visa en ce moment'), circuit: true, options: [
        ['Finir comme prévu', (connu ? 'Ces 12 demandes' : 'Les demandes en cours') + ' gardent leurs trois visas. Les suivantes en auront quatre.', true, 'Les demandes en cours finissent comme prévu'],
        ['Recommencer', 'Elles repartent du premier visa. Les visas déjà donnés restent à l’historique mais ne comptent plus' + (connu ? ' : 3 personnes devront viser de nouveau.' : '.'), false, 'Les demandes en cours recommencent leur circuit']] },
      { id: 'motif', court: 'Champ obligatoire « Motif » ajouté', q: 'Le champ obligatoire « Motif » s’ajoute : que mettre dans les réservations existantes ?', nb: nb(214, 'réservations n’ont pas de motif'), options: [
        ['Laisser vide', 'Le motif sera exigé à la prochaine modification de chaque réservation.', true, 'Laissé vide, exigé à la prochaine modification'],
        ['Une même valeur pour toutes', 'Vous l’écrivez ici.', false, 'Une même valeur pour toutes'],
        ['Recopier un autre champ', 'Par exemple l’objet de la réservation.', false, 'Recopié depuis un autre champ']] },
      { id: 'lieu', court: 'Champ « Localisation » retiré', q: 'Le champ « Localisation » des salles est retiré : que deviennent ses valeurs ?', nb: nb(9, 'salles ont une localisation'), options: [
        ['Garder les valeurs, sans les montrer', 'Elles restent enregistrées. Remettre le champ les fera réapparaître.', true, 'Valeurs gardées, sans être montrées'],
        ['Supprimer les valeurs', 'Définitif. Une confirmation vous sera demandée.', false, 'Valeurs supprimées']] }
    ];
    const maj = (k, v) => this.setState((p) => ({ [k]: { ...p[k], ...v }, preparee: false }));
    const decisions = D.map((d) => {
      const f = s.fait[d.id], fait = f !== undefined, c = s.choix[d.id];
      const perte = fait && d.id === 'lieu' && f === 1;
      const alerte = d.id === 'lieu' && c === 1 && s.alerte && !fait;
      const res = !fait ? '' : d.etats ? 'Déplacées vers « ' + f + ' »' : d.id === 'motif' && f === 1 ? 'Toutes reçoivent « ' + s.motif + ' »' : d.options[f][3];
      return { ...d, circuit: !!d.circuit, etats: !!d.etats, choix: !!d.options, fait, ouverte: !fait,
        classe: perte ? 'per' : fait ? 'aut' : 'dec', mot: perte ? 'Perte' : fait ? 'Décidé' : 'À décider', trait: perte ? 'var(--rem)' : 'var(--add)',
        resultat: res, reponse: fait ? res : 'Pas encore de réponse', etat: c || '',
        changerEtat: (ev) => maj('choix', { [d.id]: ev.target.value }),
        options: (d.options || []).map((o, i) => ({ t: o[0], d: o[1], mot: o[2] ? 'Proposé' : i === 1 && d.id === 'lieu' ? 'Perte' : '', cl: o[2] ? 'rien' : 'per', groupe: (this.props.etat || 'p') + (this.props.theme || '') + (this.props.largeur || '') + d.id, on: c === i, prendre: () => { maj('choix', { [d.id]: i }); this.setState({ alerte: false }); } })),
        valeur: d.id === 'motif' && c === 1, source: d.id === 'motif' && c === 2, perte: alerte, bouton: !alerte && !lecteur,
        bloque: c === undefined || c === '' || (d.id === 'motif' && c === 1 && !s.motif.trim()),
        verbe: d.id === 'lieu' && c === 1 ? 'Supprimer les valeurs…' : 'Confirmer ce choix',
        decider: () => d.id === 'lieu' && c === 1 ? this.setState({ alerte: true }) : maj('fait', { [d.id]: c }),
        confirmer: () => { maj('fait', { lieu: 1 }); this.setState({ alerte: false }); },
        renoncer: () => { maj('choix', { lieu: undefined }); this.setState({ alerte: false }); },
        modifier: () => this.setState((p) => { const fait2 = { ...p.fait }; delete fait2[d.id]; return { fait: fait2, choix: { ...p.choix, [d.id]: f }, preparee: false, alerte: false }; }) };
    });
    const reste = decisions.filter((d) => d.ouverte).length, pertes = decisions.some((d) => d.fait && d.classe === 'per');
    const pl = (n) => n + (n > 1 ? ' décisions' : ' décision') + ' à prendre';
    const rond = (ok) => ok ? 'background: var(--adds); color: var(--add)' : 'background: var(--ctl); color: var(--ink3)';
    const ligne = (i, t, o) => ({ t, o, href: '#' + D[i].id, classe: decisions[i].classe, mot: decisions[i].mot });
    const fixe = (t, o, classe, mot) => ({ t, o, href: '#circuit', classe, mot });
    const vue = s.vue, onglet = s.onglet;
    return {
      racine: 'at' + (this.props.theme === 'sombre' ? ' sombre' : ''), large: !etroit,
      navStyle: 'flex: 0 0 ' + (etroit ? '60px' : '216px') + '; background: var(--side); border-right: 1px solid var(--line); padding: 14px ' + (etroit ? '8px' : '10px') + '; display: flex; flex-direction: column; gap: 18px',
      colonne: etroit ? '300px' : '380px', marge: etroit ? '24px' : '40px',
      personne: lecteur ? 'Fatou Exemple, lecture seule' : 'Awa Exemple', lecteur, peutDecider: !lecteur,
      fil: vue === 'revue' ? 'Brouillon' : 'Versions', estRevue: vue === 'revue', estVersion: vue === 'version',
      navRevue: vue === 'revue' ? 'page' : undefined, navVersion: vue === 'version' ? 'page' : undefined,
      allerRevue: () => this.setState({ vue: 'revue', onglet: 'effet' }), allerVersion: () => this.setState({ vue: 'version' }),
      ongletUtil: onglet === 'util', ongletModele: onglet === 'modele', ongletEffet: onglet === 'effet', autreOnglet: onglet !== 'effet',
      voirUtil: () => this.setState({ onglet: 'util' }), voirModele: () => this.setState({ onglet: 'modele' }), voirEffet: () => this.setState({ onglet: 'effet' }),
      pastille: reste ? ' (' + reste + ')' : '',
      decisions, motif: s.motif, changerMotif: (ev) => this.setState({ motif: ev.target.value }),
      textePerte: connu ? '9 salles perdront leur localisation.' : 'Toutes les salles perdront leur localisation.',
      resume: (reste ? pl(reste) : 'Tout est décidé') + ', 2 changements automatiques, ' + (pertes ? '1 perte de données' : 'aucune perte'),
      sourceNombres: connu ? 'Nombres relevés le 12 janvier 2027, lors d’un essai sur une copie des données.' : 'Aucun essai n’a encore été fait sur une copie des données : le studio ne peut donc pas dire combien d’enregistrements sont touchés. Vous pouvez décider quand même.',
      lignes: [ligne(0, 'État « Suspendue » retiré', 'Réservation'), ligne(1, 'Visa « Sécurité » ajouté', 'Validation d’une réservation'), ligne(2, 'Champ obligatoire « Motif » ajouté', 'Réservation'), ligne(3, 'Champ « Localisation » retiré', 'Salle'), fixe('« Capacité » devient « Places »', 'Salle', 'aut', 'Automatique'), fixe('Champ « Téléphone du demandeur » ajouté', 'Réservation', 'aut', 'Automatique'), fixe('Présentation modifiée', 'Écran « Réserver une salle »', 'rien', 'Sans effet')],
      piedRevue: lecteur ? 'Vous consultez ce brouillon. Seul l’analyste peut décider et publier.' : reste ? pl(reste) + '. Vous pouvez publier maintenant et décider plus tard : seule la version attendra.' : 'Tout est décidé.',
      etatVersion: s.preparee ? 'Préparée, pas encore en service. Les utilisateurs travaillent toujours en 0.1.0.' : 'En préparation. En service : version 0.1.0, depuis le 4 janvier 2027.',
      nonPreparee: !s.preparee, preparee: s.preparee, versionBloquee: reste > 0, raison: reste ? 'Il reste ' + pl(reste) : '', classeRaison: 'dec',
      preparer: () => this.setState({ preparee: true }), rouvrir: () => this.setState({ preparee: false }),
      essai: s.preparee ? 'À refaire. L’essai du 12 janvier portait sur une préparation antérieure. Oumar Exemple, l’exploitant, essaie la mise à jour sur une copie et vous rend un compte rendu.' : 'Se fait une fois la version préparée.',
      rond1: rond(true), rond2: rond(!reste), rond3: rond(s.preparee), rond4: rond(false), rond5: rond(false)
    };
  }
}'''
page('Main','Effet sur les données',CORPS,JS,{"etat":{"editor":"enum","options":["parcours","partiel","perte","bloquee","preparee","lecteur","sansessai"],"default":"parcours"},"theme":{"editor":"enum","options":["clair","sombre"],"default":"clair"},"largeur":{"editor":"enum","options":["large","etroit"],"default":"large"}},1440,1890)
VIDE='class Component extends DCLogic {\n  renderVals() { return {}; }\n}'
V=[('Sombre','Thème sombre','etat="partiel" theme="sombre"',1440,1770),('Bloquee','Version : une décision manque','etat="bloquee"',1440,940),('Preparee','Version préparée','etat="preparee"',1440,1010),('Perte','Confirmer une perte','etat="perte"',1440,1560),('Etroit','À 1024 px','etat="partiel" largeur="etroit"',1024,1900),('SansEssai','Aucun essai connu','etat="sansessai"',1440,1900),('Lecteur','Vu par un lecteur','etat="lecteur"',1440,1680)]
for n,t,a,w,h in V: page(n,t,f'<dc-import name="Main" {a} hint-size="100%,{h}px"></dc-import>',VIDE,{},w,h)
def bloc(titre,corps): return f'<section style="display: flex; flex-direction: column; gap: 10px"><p class="g">{titre}</p>{corps}</section>'
def carte(q,nb,corps,mot='À décider',cl='dec'): return f'<article class="carte" style="padding: 18px 20px; display: flex; flex-direction: column; gap: 14px"><div style="display: flex; gap: 16px; align-items: flex-start"><h3 style="flex: 1; font-size: 15px; line-height: 21px; font-weight: 600">{q}</h3><span class="e {cl}" style="padding-top: 4px">{mot}</span></div><p class="s">{nb}</p>{corps}</article>'
def opt(g,t,d,mot='',dis=False): return f'<label class="opt"><input type="radio" name="{g}"{" disabled" if dis else ""}><span style="flex: 1; display: flex; flex-direction: column; gap: 2px"><span class="m">{t}</span><span class="s">{d}</span></span><span class="e rien" style="padding-top: 3px">{mot}</span></label>'
pile=lambda *x:'<div style="display: flex; flex-direction: column; gap: 8px">'+''.join(x)+'</div>'
fond=lambda t,x,cols:f'<div class="at" style="background: var(--detail); padding: 32px 40px 40px; display: flex; flex-direction: column; gap: 24px"><h1 style="font-size: 26px; line-height: 32px; font-weight: 600; letter-spacing: -0.02em">{t}</h1><div style="display: grid; grid-template-columns: repeat({cols}, minmax(0, 1fr)); gap: 28px 24px; align-items: start">{x}</div></div>'
B='<div><button type="button" class="b">{}</button></div>'
BD=B.replace('class="b"','class="b" disabled')
CAS=bloc('Un nom : l’outil ne devine jamais',carte('« Places » remplace-t-il « Capacité » ?','« Capacité » a disparu de « Salle » et « Places » est apparu, du même type.',pile(opt('nom','Oui, c’est le même champ','Les valeurs de « Capacité » passent dans « Places ».'),opt('nom','Non, ce sont deux champs','« Places » commence vide ; il faudra décider des valeurs de « Capacité ».'))+BD.format('Confirmer')))
CAS+=bloc('À corriger avant la mise à jour',carte('Le nom d’une salle doit devenir unique, mais deux salles s’appellent « Baobab »','Relevé le 12 janvier 2027 : 2 salles concernées.','<p>Aucun choix ici. Une personne corrige les noms dans l’application en service, puis l’exploitant refait un essai.</p>','À corriger','per'))
CAS+=bloc('« Finir comme prévu » n’est plus possible',carte('Le circuit change : que deviennent les demandes déjà en cours ?','12 demandes attendent un visa en ce moment.',pile(opt('fin','Finir comme prévu','Impossible : l’ancien circuit passe par le rôle « Directeur », que cette version retire.','Indisponible',True),opt('fin','Recommencer','Elles repartent du premier visa ; 3 personnes devront viser de nouveau.'))+BD.format('Confirmer ce choix')))
CAS+=bloc('Un changement que l’outil ne sait pas juger',carte('Le module partagé « rh-socle » passe de 1.6.0 à 1.7.0 : un changement est à examiner','Le studio ne sait pas dire s’il touche les données de l’application. Il préfère le demander.','<div style="display: flex; gap: 8px; flex-wrap: wrap"><button type="button" class="b">Voir ce qui change</button><button type="button" class="b">Demander à un développeur</button></div>','À examiner','dec'))
page('Cas','Cas particuliers',fond('Cas particuliers d’une décision',CAS,2),VIDE,{},1440,800)
def essai(t,mot,cl,l,a=''): return bloc(t,f'<div class="carte" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px"><p class="m {cl}">{mot}</p>{l}{a}</div>')
L=lambda *x:'<ul style="display: flex; flex-direction: column; gap: 6px">'+''.join(f'<li style="display: flex; justify-content: space-between; gap: 12px"><span>{a}</span><span class="{c}" style="white-space: nowrap">{b}</span></li>' for a,b,c in x)+'</ul>'
E=essai('Jamais fait','Aucun essai','rien','<p class="s">L’exploitant essaie la mise à jour sur une copie des données, puis vous rend un compte rendu.</p>',B.format('Déposer le compte rendu…'))
E+=essai('Conforme','Tout est conforme','aut',L(('Réservations avant et après','214 et 214','s'),('Demandes en cours retrouvées','12 sur 12','s'),('Durée de l’arrêt','4 minutes','s')),'<p class="c s">Essai du 12 janvier 2027 par Oumar Exemple</p>')
E+=essai('Avec un écart','1 écart à comprendre','per',L(('Réservations avant et après','214 et 214','s'),('Demandes en cours retrouvées','11 sur 12','per'),('Durée de l’arrêt','4 minutes','s')),'<p>Une demande en cours ne retrouve pas son circuit. La version ne doit pas être mise en service en l’état.</p>')
E+=essai('Périmé','À refaire','dec','<p>Le modèle ou une décision a changé depuis l’essai du 12 janvier 2027. Ses nombres restent affichés, avec leur date.</p>',B.format('Déposer le nouveau compte rendu…'))
page('Essais','Essai sur une copie des données',fond('L’essai sur une copie des données',E,4),VIDE,{},1440,350)
def etat(t,h,d,x=''): return bloc(t,f'<div class="carte" style="padding: 22px 20px; display: flex; flex-direction: column; gap: 6px"><p style="font-size: 19px; line-height: 25px; font-weight: 600; letter-spacing: -0.015em">{h}</p><p class="s">{d}</p>{x}</div>')
T=etat('Tout est automatique','Rien à décider, 3 changements automatiques, aucune perte','Les données suivent d’elles-mêmes. La version peut être préparée.')
T+=etat('Aucun effet','Aucun effet sur les données','Seuls des écrans et des libellés changent.')
T+=etat('Calcul en cours','Calcul de l’effet sur les données…','Vous pouvez continuer à relire les autres onglets.','<progress aria-label="Calcul en cours" style="width: 100%; accent-color: var(--acc)"></progress>')
T+=bloc('Aucune application en service','<div class="carte" style="padding: 22px 20px; display: flex; flex-direction: column; gap: 12px"><div class="seg" style="align-self: flex-start"><button type="button" aria-selected="true">Ce que verra l’utilisateur</button><button type="button">Modèle</button></div><p class="s">L’onglet « Effet sur les données » n’apparaît pas. Une phrase le dit sous la relecture : « Aucune version en service : aucune donnée à protéger. »</p></div>')
page('Etats','Autres états',fond('Autres états de l’onglet',T,4),VIDE,{},1440,330)
# plan
b={};x=0
def pose(n,x,y,w,h,t,**k): b[n+'.dc.html']=dict(x=x,y=y,w=w,h=h,title=t,**k)
pose('Main',0,0,1440,1890,'Parcours complet (à essayer)',expand='fill',is_interactive=True)
notes={'t1':dict(x=0,y=-260,text='Parcours : relire, décider, préparer',kind='title1',maxW=4400)}
pose('Bloquee',1520,0,1440,940,'Version : une décision manque',expand='fill',is_interactive=True)
pose('Preparee',3040,0,1440,1010,'Version préparée',expand='fill',is_interactive=True)
y=2360;notes['t2']=dict(x=0,y=y-260,text='Perte, décisions particulières et essais',kind='title1',maxW=4400)
pose('Perte',0,y,1440,1560,'Confirmer une perte',expand='fill',is_interactive=True)
pose('Cas',1520,y,1440,800,'Cas particuliers d’une décision',expand='fill')
pose('Essais',3040,y,1440,350,'Essai sur une copie',expand='fill')
pose('Etats',3040,y+520,1440,330,'Autres états',expand='fill')
y=4280;notes['t3']=dict(x=0,y=y-260,text='Sans essai, lecteur, thème sombre, écran étroit',kind='title1',maxW=5500)
pose('SansEssai',0,y,1440,1900,'Aucun essai connu',expand='fill');pose('Lecteur',1520,y,1440,1680,'Vu par un lecteur',expand='fill');pose('Sombre',3040,y,1440,1760,'Thème sombre',expand='fill',is_interactive=True);pose('Etroit',4560,y,1024,1900,'À 1024 px',expand='fill',is_interactive=True)
json.dump(dict(v=3,createdOnFiles=dict(v=1,at='2026-12-22T15:55:00Z'),title='UX-D Effet sur les données',launch=dict(view='canvas'),pages=[],boards=b,order=list(b),notes=notes,designSystems=[dict(title='defar Atelier',namespace='defar-atelier',artifact='https://claude.ai/artifact/Ey9kyvygnhvuV35GQzNsZY',version=None,copiedAt='2026-12-22T15:55:00Z')]),open('project/canvas.json','w'),ensure_ascii=False,indent=1)
