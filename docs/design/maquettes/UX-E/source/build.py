import json,re,os
R=os.path.dirname(os.path.abspath(__file__)); O=R+'/../planches/'
rd=lambda f:open(f'{R}/{f}').read().replace('« ','«\u00a0').replace(' »','\u00a0»')
css=rd('atelier.css'); FONT='<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap">'
def page(f,titre,corps,js,props,w,h):
  props['$preview']={'width':w,'height':h}
  open(O+f,'w').write(f'''<!doctype html>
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
{css}</style>
</helmet>
{corps.strip()}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{json.dumps(props,ensure_ascii=False).replace("&","&amp;").replace("'","&#39;")}'>
{js}</script>
</body>
</html>
''')
en=lambda d,o:{'editor':'enum','default':d,'options':o}
nul={'editor':None}
th=en('clair',['clair','sombre']); pe=en('awa',['awa','moussa','fatou'])
C=rd('compte.html').strip(); J=rd('commun.js'); H=rd('entete.html').strip()
def comp(f,titre,props,w=1440,h=900):
  page(f+'.dc.html',titre,rd(f+'.html').replace('@@ENTETE@@',H).replace('@@COMPTE@@',C),J+rd(f+'.js'),props,w,h)
fn=lambda *n:{k:nul for k in n}
toutes=en('awa',['awa','moussa','fatou','oumar'])
comp('Accueil','Mes projets',{'theme':th,'personne':toutes,'monde':nul,'jeu':{'editor':'int','default':3,'min':0,'max':40},**fn('onOuvrir','onTheme','onNouveau','onAdmin','onSortir')})
comp('Projet','Projet ouvert',{'theme':th,'personne':pe,'projet':en('conges',['conges','formulaires','salles','achats','nouveau']),'situation':en('mienne',['mienne','autre','libre','confirmation','reprise','repriseEnregistree','remettre','calme','demandee','tiers','sansAssistant','apres','publiee','repartie','neufVide','neufModele','neufSansAssistant']),'page':en('objets',['accueil','objets','brouillon','publier','versions','membres']),**fn('monde','onMonde','onAccueil','onProjet','onTheme','onPage','onImporter','onEssayer','onAdmin','onSortir')})
comp('Entree','Entrée',{'theme':th,'etat':en('connexion',['connexion','refuse','expiree']),**fn('onEntrer')})
comp('Etat','États du studio',{'theme':th,'etat':en('introuvable',['chargement','ouverture','introuvable','indisponible','limite']),**fn('onAccueil','onTheme','onAdmin','onSortir')})
comp('Creation','Nouveau projet et import',{'theme':th,'depart':en('vide',['vide','modele','importe']),'etape':en('depot',['depot','controle','accepte','taille','code','module','format']),**fn('monde','cible','onCreer','onImporte','onQuitter','onAccueil','onTheme','onAdmin','onSortir')})
comp('Publication','Publier',{'personne':en('moussa',['moussa','awa','fatou']),**fn('monde','onMonde','onAller')},1000,900)
comp('Versions','Versions',{'personne':en('moussa',['moussa','awa','fatou']),**fn('monde','onMonde','onAller','onImporter')},1120,700)
comp('Membres','Membres',{'personne':en('moussa',['moussa','awa','fatou']),**fn('monde','onMonde')},1120,900)
comp('Admin','Administration',{'theme':th,'onglet':en('personnes',['personnes','projets','limites','assistant','journal']),**fn('monde','onMonde','onAccueil','onTheme','onSortir')})
comp('Essai','Essayer',{'theme':th,**fn('monde','onQuitter')})
page('Main.dc.html','Prototype UX-E',rd('Main.html'),J+rd('Main.js'),{'theme':th},1440,900)
page('Composants.dc.html','Composants nouveaux',rd('Composants.html'),rd('Composants.js'),{},1440,1960)
boards={'Main.dc.html':dict(x=0,y=0,w=1440,h=900,title='Prototype : de la connexion aux versions',page='proto',expand='fill',is_interactive=True)}
notes={}
def b(pg,f,comp,titre,x,y,w,h,**a):
  if f!=comp or a:
    attrs=' '.join(f'{k}="{{{{ {v} }}}}"' if isinstance(v,int) else f'{k}="{v}"' for k,v in a.items())
    page(f+'.dc.html',titre,f'<dc-import name="{comp}" {attrs} largeur="{{{{ {w} }}}}" hint-size="100%,{h}px"></dc-import>','class Component extends DCLogic { renderVals() { return {}; } }\n',{},w,h)
  boards[f+'.dc.html']=dict(x=x,y=y,w=w,h=h,title=titre,page=pg,expand='fill',is_interactive=True)
b('accueil','Accueil','Accueil','Awa, trois projets actifs',0,0,1440,900)
b('accueil','AccueilSombre','Accueil','Thème sombre',1520,0,1440,900,theme='sombre')
b('accueil','AccueilUn','Accueil','Un seul projet (Fatou, lectrice)',0,1020,1440,620,personne='fatou')
b('accueil','AccueilVide','Accueil','Aucun projet',1520,1020,1440,620,jeu=0)
b('accueil','AccueilQuarante','Accueil','Quarante projets (noms de remplissage)',0,1760,1440,2020,jeu=40)
b('accueil','AccueilTablette','Accueil','1024 px',1520,1760,1024,800)
b('accueil','AccueilTelephone','Accueil','390 px',2624,1760,390,844)
b('accueil','AccueilTelephoneSombre','Accueil','390 px, sombre',2624,2724,390,844,theme='sombre')
b('barre','BarreContexte','Projet','Témoin de contexte ouvert',0,0,1440,680,page='accueil',ouvert='contexte')
b('barre','BarreProjets','Projet','Passer à un autre projet',1520,0,1440,680,page='accueil',ouvert='projets')
b('barre','BarreErreur','Projet','Jamais publié, une erreur du modèle',0,800,1440,680,projet='formulaires',page='accueil')
b('barre','BarreVersion','Projet','Version, sans brouillon, Awa lectrice',1520,800,1440,680,projet='salles',page='accueil',ouvert='contexte')
b('barre','BarreTablette','Projet','1024 px, menu replié',0,1600,1024,680,page='accueil',ouvert='contexte')
b('barre','BarreSombre','Projet','Thème sombre',1520,1600,1440,680,page='accueil',theme='sombre',ouvert='contexte')
b('main','Projet','Projet','1. J\'ai la main (Awa)',0,0,1440,900)
b('main','MainAutre','Projet','2a. Awa modifie, vu par Moussa, responsable',1520,0,1440,900,personne='moussa',situation='autre')
b('main','MainLecteur','Projet','2b. Awa modifie, vu par Fatou, lectrice',3040,0,1440,900,personne='fatou',situation='autre')
b('main','MainLibre','Projet','3. La main s\'est libérée (Moussa)',0,1020,1440,900,personne='moussa',situation='libre')
b('main','MainConfirmation','Projet','4. Reprendre la main (Moussa, responsable)',1520,1020,1440,900,personne='moussa',situation='confirmation')
b('main','MainReprise','Projet','5a. Ma main a été reprise, saisie en cours gardée (Awa)',3040,1020,1440,900,situation='reprise')
b('main','MainRepriseEnregistree','Projet','5b. Ma main a été reprise, tout est enregistré (Awa)',0,2040,1440,900,situation='repriseEnregistree')
b('main','MainRemettre','Projet','6. La main est libre, remettre ma saisie (Awa)',1520,2040,1440,900,situation='remettre')
b('main','MainRepriseSombre','Projet','5a en sombre',3040,2040,1440,900,situation='reprise',theme='sombre')
b('main','MainRepriseTablette','Projet','5a à 1024 px',0,3060,1024,900,situation='reprise')
b('main','MainConfirmationTablette','Projet','4 à 1024 px',1104,3060,1024,900,personne='moussa',situation='confirmation')
W=1520
b('entree','Entree','Entree','Connexion',0,0,1440,820)
b('entree','EntreeRefus','Entree','Compte non admis',W,0,1440,820,etat='refuse')
b('entree','EntreeSeance','Projet','Session expirée pendant un travail (Awa)',0,940,1440,900,seance=1)
b('entree','EntreeExpiree','Entree','Session expirée, page rouverte plus tard',W,940,1440,820,etat='expiree')
b('entree','EntreeSombre','Entree','Connexion, thème sombre',0,1960,1440,820,theme='sombre')
b('entree','EntreeTelephone','Entree','390 px',W,1960,390,844)
b('nouveau','Creation','Creation','Nouveau projet',0,0,1440,820)
b('nouveau','NouveauModele','Creation','À partir d\'un modèle de départ',W,0,1440,900,depart='modele',nom='Demandes de matériel')
b('nouveau','NouveauManque','Creation','Nom oublié',0,1020,1440,820,manque=1)
b('nouveau','NouveauArrivee','Projet','Arrivée dans un projet vide',W,1020,1440,820,projet='nouveau',situation='neufVide',page='accueil')
b('nouveau','NouveauArriveeModele','Projet','Arrivée après un modèle de départ',0,1960,1440,820,projet='nouveau',situation='neufModele',page='accueil')
b('nouveau','NouveauTablette','Creation','1024 px, sombre',W,1960,1024,900,depart='modele',nom='Demandes de matériel',theme='sombre')
b('import','ImportDepot','Creation','Fichier à déposer',0,0,1440,820,depart='importe')
b('import','ImportControle','Creation','Contrôle en cours',W,0,1440,820,depart='importe',etape='controle')
b('import','ImportAccepte','Creation','Ce qu\'il contient',0,940,1440,960,depart='importe',etape='accepte',nom='Réservation de véhicules')
b('import','ImportTaille','Creation','Refusé : trop gros',W,940,1440,980,depart='importe',etape='taille')
b('import','ImportCode','Creation','Refusé : contient du code',0,2040,1440,1040,depart='importe',etape='code')
b('import','ImportModule','Creation','Refusé : module absent du studio',W,2040,1440,1000,depart='importe',etape='module')
b('import','ImportExistant','Creation','Vers un projet existant : les différences (Moussa)',0,3200,1440,820,cible='salles',etape='accepte',personne='moussa')
b('import','ImportOccupe','Creation','Vers un projet qui a déjà un brouillon (Moussa)',W,3200,1440,820,cible='conges',personne='moussa')
b('import','ImportFormat','Creation','Refusé : pas un projet exporté, 1024 px',0,4140,1024,960,depart='importe',etape='format')
P=dict(page='publier')
b('publier','PublierPret','Projet','Prêt à publier, un scénario en échec (Moussa)',0,0,1440,1000,personne='moussa',situation='demandee',**P)
b('publier','PublierConfirmation','Projet','Confirmation',W,0,1440,1100,personne='moussa',situation='demandee',confirme=1,phrase='Demande un justificatif',**P)
b('publier','PublierFait','Projet','Version publiée',0,1220,1440,820,personne='moussa',situation='publiee',page='versions')
b('publier','PublierManque','Projet','Phrase oubliée',W,1220,1440,1000,personne='moussa',situation='calme',manque=1,**P)
b('publier','PublierErreur','Projet','Une erreur du modèle empêche de publier (Moussa)',0,2340,1440,820,personne='moussa',projet='formulaires',**P)
b('publier','PublierOccupe','Projet','Awa modifie encore (Moussa)',W,2340,1440,900,personne='moussa',**P)
b('publier','PublierDemander','Projet','Demander la publication (Awa, conceptrice)',0,3360,1440,1000,**P)
b('publier','PublierDemandee','Projet','Publication demandée (Awa)',W,3360,1440,1000,situation='demandee',**P)
b('publier','PublierTiers','Projet','Le projet exige une autre personne (Moussa a modifié)',0,4480,1440,1000,personne='moussa',situation='tiers',**P)
b('publier','PublierBrouillon','Projet','Entrée depuis la page Brouillon (Moussa)',W,4480,1440,820,personne='moussa',situation='demandee',page='brouillon')
b('publier','PublierSombre','Projet','1024 px, sombre',0,5600,1024,1000,personne='moussa',situation='demandee',theme='sombre',**P)
V=dict(page='versions')
b('versions','VersionsListe','Projet','Versions et différences (Moussa)',0,0,1440,820,personne='moussa',situation='apres',**V)
b('versions','VersionsRepartir','Projet','Repartir d\'une version',W,0,1440,820,personne='moussa',situation='apres',choix='c2',confirme=1,**V)
b('versions','VersionsRepartie','Projet','Le brouillon ouvert à partir de cette version',0,940,1440,820,personne='moussa',situation='repartie',page='brouillon')
b('versions','VersionsBrouillon','Projet','Un brouillon est en cours (Moussa)',W,940,1440,820,personne='moussa',**V)
b('versions','VersionsLecteur','Projet','Vu par Fatou, lectrice',0,1880,1440,820,personne='fatou',**V)
b('versions','VersionsAucune','Projet','Jamais publié',W,1880,1440,680,projet='formulaires',**V)
b('versions','VersionsTablette','Projet','1024 px',0,2820,1024,900,personne='moussa',situation='apres',**V)
b('versions','VersionsSombre','Projet','Thème sombre',W,2820,1440,820,personne='moussa',situation='apres',theme='sombre',**V)
E=dict(page='membres')
b('membres','MembresGerer','Projet','Gérer les membres (Moussa)',0,0,1440,1080,personne='moussa',**E)
b('membres','MembresRetrait','Projet','Retirer une personne qui a la main',W,0,1440,1240,personne='moussa',retrait='awa',**E)
b('membres','MembresLecture','Projet','Vu par Awa, conceptrice',0,1360,1440,680,**E)
b('membres','MembresSans','Projet','Assistant non autorisé dans le studio : pas de colonne',W,1360,1440,1080,personne='moussa',situation='sansAssistant',**E)
b('membres','MembresTablette','Projet','1024 px, sombre',0,2560,1024,1080,personne='moussa',theme='sombre',**E)
b('admin','Admin','Admin','Personnes',0,0,1440,820)
b('admin','AdminRetrait','Admin','Retirer un accès : le seul responsable',W,0,1440,900,conf='acces:moussa')
b('admin','AdminProjets','Admin','Projets, sans leur contenu',0,1020,1440,820,onglet='projets')
b('admin','AdminLimites','Admin','Limites',W,1020,1440,820,onglet='limites')
b('admin','AdminAssistant','Admin','Assistant autorisé',0,1960,1440,900,onglet='assistant')
b('admin','AdminJournal','Admin','Journal des actes',W,1960,1440,820,onglet='journal')
b('admin','AdminTablette','Admin','1024 px, sombre',0,2980,1024,820,onglet='projets',theme='sombre')
b('sans','SansObjets','Projet','Concevoir sans assistant (Awa)',0,0,1440,900,situation='sansAssistant')
b('sans','SansArrivee','Projet','Commencer sans assistant (Awa)',W,0,1440,820,projet='nouveau',situation='neufSansAssistant',page='accueil')
b('sans','SansEnsemble','Projet','Vue d\'ensemble sans assistant (Awa)',0,1020,1440,820,situation='sansAssistant',page='accueil')
b('sans','SansTablette','Projet','1024 px, sombre',W,1020,1024,820,situation='sansAssistant',theme='sombre')
b('etats','EtatChargement','Etat','Chargement de l\'accueil',0,0,1440,680,etat='chargement')
b('etats','EtatOuverture','Etat','Projet qui s\'ouvre',W,0,1440,680,etat='ouverture')
b('etats','EtatArchive','Projet','Projet archivé (Awa)',0,800,1440,680,projet='achats',page='versions')
b('etats','Etat','Etat','Introuvable ou non autorisé, même message',W,800,1440,680)
b('etats','EtatPanne','Projet','Service indisponible pendant un travail',0,1600,1440,900,panne='service')
b('etats','EtatIndisponible','Etat','Service indisponible à l\'arrivée',W,1600,1440,680,etat='indisponible')
b('etats','EtatTaille','Projet','Limite atteinte : taille du projet',0,2620,1440,900,panne='taille')
b('etats','EtatLimite','Etat','Limite atteinte : projets ouverts',W,2620,1440,680,etat='limite')
b('etats','EtatSombre','Projet','Service indisponible, 1024 px, sombre',0,3640,1024,900,panne='service',theme='sombre')
b('essai','Essai','Essai','Essayer',0,0,1440,820)
b('essai','EssaiTelephone','Essai','390 px',W,0,390,844)
b('essai','EssaiTelephoneSombre','Essai','390 px, sombre',W+470,0,390,844,theme='sombre')
b('essai','EssaiVide','Essai','Projet sans écran, 390 px',W+940,0,390,844,projet='formulaires')
b('composants','Publication','Publication','Panneau de publication, seul',0,2120,1000,900)
b('composants','Versions','Versions','Liste des versions, seule',1080,2120,1120,900)
b('composants','Membres','Membres','Membres, seuls',0,3160,1120,960)
boards['Composants.dc.html']=dict(x=0,y=0,w=1440,h=1960,title='Composants nouveaux',page='composants',expand='fill')
json.dump({'v':3,'createdOnFiles':{'v':1,'at':'2026-12-22T15:10:00Z'},'title':'UX-E · Accueil, projets, membres et versions','launch':{'view':'canvas','page':'proto'},
'pages':[{'id':'proto','name':'Prototype'},{'id':'entree','name':'1. Entrée'},{'id':'accueil','name':'2. Accueil'},{'id':'nouveau','name':'3. Nouveau projet'},{'id':'import','name':'4. Import'},{'id':'barre','name':'5. Barre de contexte'},{'id':'main','name':'6. Qui a la main'},{'id':'publier','name':'7. Publier'},{'id':'versions','name':'8. Versions'},{'id':'membres','name':'9. Membres'},{'id':'admin','name':'10. Administration'},{'id':'sans','name':'11. Sans assistant'},{'id':'etats','name':'12. États'},{'id':'essai','name':'Essayer'},{'id':'composants','name':'Composants'}],
'boards':boards,'order':list(boards),'notes':notes,'designSystems':[{'title':'defar Atelier','namespace':'defar-atelier','artifact':'https://claude.ai/artifact/Ey9kyvygnhvuV35GQzNsZY','version':'1796997507-e369','copiedAt':'2026-12-22T15:10:00Z'}]},open(O+'canvas.json','w'),ensure_ascii=False,indent=1)
# contrôle des trous
for f in ['Accueil','Projet','Main','Entree','Etat','Creation','Publication','Versions','Membres','Admin','Essai']:
  h=open(O+f+'.dc.html').read(); t,j=h.split('<script type="text/x-dc"'); 
  loc=set(re.findall(r'as="(\w+)"',t))
  for k in sorted({x.split('.')[0] for x in re.findall(r'\{\{ ([\w.]+) \}\}',t)}-loc-{'true','false'}):
    if not re.search(r'\b'+k+r'\b',j): print('MANQUE',f,k)
print(len(boards), {f:os.path.getsize(O+f) for f in ['Accueil.dc.html','Projet.dc.html']})
