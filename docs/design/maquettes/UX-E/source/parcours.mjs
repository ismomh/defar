import fs from 'fs'; import assert from 'assert';
const S=new URL('./',import.meta.url).pathname;
const ch=(f)=>new Function('DCLogic','window','document','navigator',fs.readFileSync(S+'commun.js','utf8')+fs.readFileSync(S+f,'utf8')+';return Component')(class{constructor(p){this.props=p}setState(x){Object.assign(this.state,typeof x==='function'?x(this.state):x)}},{},{},{});
const [En,A,P,M,C,Pu,V,Me,Ad,E]=['Entree','Accueil','Projet','Main','Creation','Publication','Versions','Membres','Admin','Etat'].map(x=>ch(x+'.js'));
const m=new M({}); const v=()=>m.renderVals(); let proj,enfants={};
const t={target:{}}, val=(x)=>({target:{value:x}}), pause=()=>new Promise(r=>setTimeout(r,950));
const maj=(K,cle,pr)=>{if(!enfants[cle])enfants[cle]=new K(pr);else{enfants[cle].props=pr}return enfants[cle].renderVals()};
const projet=()=>{const r=v();assert(r.surProjet,'pas dans un projet');const pr={personne:r.personne,projet:r.projet,page:r.page,monde:r.monde,onMonde:r.changerMonde,onProjet:r.ouvrir,onAccueil:r.accueil,onPage:r.retenirPage,onImporter:r.importer};if(!proj)proj=new P(pr);else{const av=proj.props;proj.props=pr;proj.componentDidUpdate(av)}return proj.renderVals()};
const sous=(K,cle)=>{const p=projet();return maj(K,cle,{monde:p.monde,projet:p.projetId,personne:p.personne,onMonde:p.changerMonde,onAller:p.allerPage,onImporter:p.importer})};
const quitter=()=>{proj=null;enfants={}};
const accueil=()=>new A({personne:v().personne,monde:v().monde,onOuvrir:v().ouvrir,onNouveau:v().nouveau}).renderVals();
const vu=n=>v().personnes.find(x=>x.nom.startsWith(n)).choisir(), ev=n=>v().evenements.find(x=>x.nom.startsWith(n)).jouer();
const menu=()=>projet().menu.flatMap(g=>g.entrees.map(e=>e.nom)), clic=n=>projet().menu.flatMap(g=>g.entrees).find(e=>e.nom===n).aller();
// connexion et mots de passe
{ const f=(o={})=>{const x=new En(o); return {r:()=>x.renderVals(), ecrire:(i,t)=>x.renderVals().champs[i].ecrire(val(t)), envoi:()=>x.renderVals().envoyer({preventDefault(){}}), x}}; let ok=0; const onEntrer=()=>ok++;
let g=f({onEntrer}); assert(!g.r().suite); g.envoi(); assert(g.r().erreur&&!ok); g.ecrire(0,'awa@exemple.test'); g.ecrire(1,'x'); assert(!g.r().erreur); g.envoi(); assert.equal(ok,1);
g=f({organisation:true,onEntrer}); g.r().suite.faire(); assert.equal(ok,2); g=f({etat:'attente',onEntrer}); g.envoi(); assert(g.r().bloque&&ok===2); g=f({etat:'incorrect'}); assert(g.r().champs[0].val&&!g.r().champs[1].val);
g=f({etat:'invitation',onEntrer}); g.ecrire(0,'court'); g.envoi(); assert(g.r().erreur.includes('12')); g.ecrire(0,'je suis Awa Exemple'); g.envoi(); assert(g.r().erreur.includes('nom')); g.ecrire(0,'quatre mots bien choisis'); g.envoi(); assert(g.r().erreur.includes('différentes')); g.ecrire(1,'quatre mots bien choisis'); g.envoi(); assert.equal(ok,3);
g=f({etat:'lienExpire'}); g.r().suite.faire(); assert.equal(g.r().titre,'Se connecter');
g=f({etat:'changer'}); g.envoi(); assert(g.r().erreur.includes('actuel')); g.ecrire(0,'z'); g.ecrire(1,'quatre mots bien choisis'); g.ecrire(2,'quatre mots bien choisis'); g.envoi(); assert(g.r().titre.includes('est changé'));
const e={preventDefault(){}}, a=new Ad({}); let r=a.renderVals(); const n=r.personnes.length; r.admettre(e); assert(a.renderVals().aideClasse==='faute'); a.renderVals().ecrireNom(val('Khady Exemple')); a.renderVals().ecrireAdresse(val('awa@exemple.test')); a.renderVals().admettre(e); assert(a.renderVals().aide.includes('déjà')); a.renderVals().ecrireAdresse(val('khady@exemple.test')); a.renderVals().admettre(e); r=a.renderVals(); assert(r.lien&&r.personnes.length===n+1); const u1=r.lien.url; r.copier(); assert.equal(a.renderVals().lien.copier,'Copié'); a.renderVals().terminer(); assert(!a.renderVals().lien); a.renderVals().personnes[0].lier(); r=a.renderVals(); assert(r.lien.titre.includes('Awa')&&r.lien.url!==u1); assert(!r.personnes.find(x=>x.nom.startsWith('Oumar')).retirer); assert(!JSON.stringify(r.journal).includes('jeton'));
const s=new P({seance:1}); s.renderVals().reconnecter(e); assert(s.renderVals().mdpFaux&&s.renderVals().seance); s.renderVals().ecrireMdp(val('x')); s.renderVals().reconnecter(e); assert(!s.renderVals().seance&&s.renderVals().texte.endsWith('trois jours.')); }
v().evenements.find(x=>x.nom==='Trop d\'essais').jouer(); assert.equal(v().etatEntree,'attente'); v().evenements.find(x=>x.nom==='Connexion').jouer(); v().entrer(); v().motDePasse(); assert.equal(v().etatEntree,'changer'); v().retour(); assert(v().surAccueil); v().sortir();
// connexion, création, publication, versions, repartir
assert(v().surEntree); v().entrer(); assert(v().surAccueil); accueil().nouveau();
let c=new C({personne:'awa',monde:v().monde,onCreer:v().creer}); c.renderVals().creer(); assert(c.renderVals().manque); c.renderVals().nommer(val('Demandes de matériel')); c.renderVals().departs[1].choisir(); assert(c.renderVals().surModele); c.renderVals().creer();
assert(v().surEtat&&v().etat==='ouverture'); await pause();
let p=projet(); assert.equal(p.nomProjet,'Demandes de matériel'); assert(p.demarrage&&p.jeModifie&&p.quoi==='Premier brouillon');
clic('Brouillon'); assert.equal(projet().publierB,'Publier…'); projet().versPublier(); let u=sous(Pu,'pu'); assert.equal(u.titre,'Publier une version'); u.demander(); assert(sous(Pu,'pu').manque); sous(Pu,'pu').ecrire(val('Première version')); sous(Pu,'pu').demander(); assert(sous(Pu,'pu').confirme); sous(Pu,'pu').publier();
assert(projet().pageVersions); let w=sous(V,'v'); assert(w.annonce&&w.versions.length===1&&!w.repartirInactif); assert.equal(projet().quoi,'Version du 22/12/2026');
ev('Ajouter un objet'); assert(sous(V,'v').repartirInactif); clic('Brouillon'); projet().versPublier(); enfants={}; sous(Pu,'pu').ecrire(val('Ajoute les sites')); sous(Pu,'pu').demander(); sous(Pu,'pu').publier(); w=sous(V,'v'); assert.equal(w.versions.length,2); assert.deepEqual(w.differences,['Ajout de l\'objet géré « Site ».']);
w.versions[1].choisir(); w=sous(V,'v'); assert.deepEqual(w.differences,['Suppression de l\'objet géré « Site ».']); w.demanderRepartir(); sous(V,'v').repartir(); p=projet(); assert(p.pageBrouillon&&p.jeModifie&&p.annonceB&&p.quoi.startsWith('Brouillon repris')); assert.deepEqual(p.etapesB[0].lignes,['Suppression de l\'objet géré « Site ».']); assert.equal(v().monde.versions.nouveau.length,2);
vu('Fatou'); assert(v().surEtat&&v().etat==='introuvable'); vu('Awa'); v().accueil(); quitter();
// lot 1 : la main
accueil().projets.find(x=>x.id==='conges').ouvrir(); await pause(); p=projet(); assert(p.jeModifie&&!p.inactif&&p.pageObjets);
p.saisir(val('Nouvelle description')); projet().enregistrer(); p=projet(); assert(p.enregistre.includes('Enregistré')&&p.texte==='Nouvelle description'&&p.quoi==='Brouillon, 4 étapes');
vu('Fatou'); p=projet(); assert(!p.boutonsSaisie&&!p.peutReprendre&&p.qui.startsWith('Awa')); assert(!menu().includes('Assistant'));
vu('Moussa'); p=projet(); assert(p.inactif&&p.boutonsSaisie&&p.peutReprendre); p.demanderReprise(); p=projet(); assert(p.enConfirmation); p.reprendre(); p=projet(); assert(p.jeModifie&&!p.contexteOuvert);
vu('Awa'); p=projet(); assert(p.avisReprise&&p.sansAttente&&p.inactif);
ev('Moussa rend'); vu('Awa'); p=projet(); assert(p.avisLibre); p.prendre(); ev('Moussa reprend'); p=projet(); assert(p.attente); ev('Moussa rend'); p=projet(); p.prendre(); p=projet(); assert(p.jeModifie&&!p.attente&&p.texte.endsWith('trois jours.'));
// demande puis publication par Moussa
assert(menu().includes('Assistant')); clic('Brouillon'); projet().versPublier(); enfants={}; u=sous(Pu,'x'); assert.equal(u.titre,'Demander la publication'); u.ecrire(val('Demande un justificatif')); sous(Pu,'x').demander(); u=sous(Pu,'x'); assert(u.demandee); assert(!projet().jeModifie);
vu('Moussa'); clic('Vue d\'ensemble'); assert(projet().aTraiter[0].nom.startsWith('Awa')); projet().aTraiter[0].aller(); enfants={}; u=sous(Pu,'y'); assert.equal(u.phrase,'Demande un justificatif'); u.demander(); assert(sous(Pu,'y').confirme); sous(Pu,'y').publier(); w=sous(V,'z'); assert.equal(w.versions.length,3); assert(w.versions[0].echec);
// membres
clic('Membres'); assert.equal(projet().monde.annonce,null); let e=sous(Me,'me'); assert(e.gere&&e.membres[0].dernier); e.membres.find(x=>x.nom.startsWith('Awa')).changer(val('Responsable')); assert(!sous(Me,'me').membres[0].dernier); sous(Me,'me').membres.find(x=>x.nom.startsWith('Fatou')).retirer(); sous(Me,'me').retrait.confirmer(); assert.equal(sous(Me,'me').membres.length,2); vu('Fatou'); assert(v().surEtat); assert(accueil().vide);
// saisie sans brouillon en ouvre un
vu('Awa'); clic('Objets gérés'); p=projet(); assert(p.sansBrouillon); p.saisir(val('abc')); projet().enregistrer(); assert.equal(projet().quoi,'Brouillon, 1 étape');
// import dans salles
vu('Moussa'); projet().autresProjets.find(x=>x.nom.startsWith('Réservation')).aller(); await pause(); clic('Versions'); enfants={}; sous(V,'s').importer(); assert(v().surCreation&&v().cible==='salles'); c=new C({personne:'moussa',monde:v().monde,cible:'salles',etape:'accepte',onImporte:v().importe}); c.renderVals().creer(); quitter(); p=projet(); assert(p.pageBrouillon&&p.quoi==='Brouillon, 2 étapes');
// administration : retirer l'assistant
vu('Oumar'); v().admin(); const ad=new Ad({monde:v().monde,onMonde:v().changerMonde}); ad.renderVals().basculerAssistant(); assert.equal(v().monde.assistant,false); ad.renderVals().projets[0].agir(); ad.renderVals().confirmation.faire(); assert.equal(ad.renderVals().projets[0].etat,'Archivé');
const q=new A({jeu:40}); q.renderVals().chercher(val('réserv')); assert.equal(q.renderVals().compte,'1 projet sur 40');
console.log('parcours : ok');
