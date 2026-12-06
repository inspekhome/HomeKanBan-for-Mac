'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const previousBaseline=require('./fixtures/system-template-v0.18.99.json'),baseline=require('../app/data/system-template.json');
const {seed}=require('../app/seed'),{migrateState}=require('../app/migrate'),{migrateSystemTemplate}=require('../app/system-template-upgrade'),{createApp,validateState}=require('../app/server');
function oldTemplate(){
 const template=structuredClone(previousBaseline);template.id=randomUUID();template.isSystem=true;
 for(const section of template.sections){section.id=randomUUID();for(const item of section.items)Object.assign(item,{id:randomUUID(),selected:[],rating:'',note:'',limitation:''});}
 return template;
}
function content(template){
 const value=structuredClone(template);delete value.id;delete value.isSystem;
 for(const section of value.sections){delete section.id;for(const item of section.items){delete item.id;delete item.selected;delete item.rating;delete item.note;delete item.limitation;}}
 return value;
}
function fixture(){
 const state=seed(),template=oldTemplate();state.templates=[template];state.profile.name='Synthetic inspector';state.noteLibrary=[];
 state.reports=[{id:'existing-report',client:'Synthetic client',address:'Synthetic property',email:'',phone:'',date:'2026-10-28',time:'',weather:'',notes:'Keep field notes',notice:template.notice,scope:template.scope,scopeRuns:structuredClone(template.scopeRuns),status:'draft',inspector:structuredClone(state.profile),sections:structuredClone(template.sections),findings:[]}];
 const section=state.reports[0].sections[0],item=section.items[0];item.rating='D';item.selected=[item.options[0]];
 state.reports[0].findings.push({id:'existing-finding',sectionId:section.id,itemId:item.id,category:'Defect/Action Needed',location:'Synthetic location',text:'Retain the original observation.',photos:[]});
 return state;
}
test('the pristine former default upgrades while preserving IDs, reports, profile and an empty note library',()=>{
 const state=fixture(),before=structuredClone(state),old=before.templates[0];
 assert.equal(migrateState(state),true);const next=state.templates[0];assert.deepEqual(content(next),baseline);assert.equal(next.id,old.id);assert.equal(next.isSystem,true);
 for(const section of next.sections){
  const previous=old.sections.find(s=>s.name===section.name);if(previous)assert.equal(section.id,previous.id);
  for(const item of section.items){
   const previousName=section.name==='Exterior'&&item.name==='Gas Meter'?'New component':section.name==='Plumbing'&&item.name==='Drain Pipes'?'Drain material':item.name;
   const previousItem=previous?.items.find(i=>i.name===previousName);if(previousItem)assert.equal(item.id,previousItem.id);
   assert.deepEqual(item.selected,[]);assert.equal(item.rating,'');assert.equal(item.note,'');assert.equal(item.limitation,'');
  }
 }
 assert.deepEqual(state.reports,before.reports);assert.deepEqual(state.profile,before.profile);assert.deepEqual(state.noteLibrary,[]);assert.doesNotThrow(()=>validateState(state));
 const upgraded=structuredClone(state);assert.equal(migrateState(state),false);assert.deepEqual(state,upgraded);
});
test('legacy default identification and JSON key order do not lose a pristine baseline upgrade',()=>{
 const reorder=value=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reorder(item)])):value;
 const state=fixture();delete state.templates[0].isSystem;state.templates[0]=reorder(state.templates[0]);
 assert.equal(migrateSystemTemplate(state),true);assert.deepEqual(content(state.templates[0]),baseline);assert.equal(state.templates[0].isSystem,true);
});
test('any customized content, empty replacement, inspection evidence or extra field prevents the default upgrade',()=>{
 const changes=[
  t=>{t.name='My template';},t=>{t.isSystem=false;},t=>{delete t.isSystem;t.name+=' · Copy';},
  t=>{t.notice='';},t=>{t.scope='';},t=>{t.scopeRuns=[];},t=>{t.scopeRuns[0].bold=!t.scopeRuns[0].bold;},
  t=>{t.sections.reverse();},t=>{t.sections[0].name='My section';},t=>{t.sections[0].disclaimer='Keep this limitation.';},
  t=>{t.sections[0].items[0].name='My component';},t=>{t.sections[0].items[0].options=[];},
  t=>{t.sections[0].items[0].selected=[t.sections[0].items[0].options[0]];},t=>{t.sections[0].items[0].rating='I';},
  t=>{t.sections[0].items[0].note='Keep this note.';},t=>{t.sections[0].items[0].limitation='Access blocked.';},
  t=>{t.sections[0].items[0].legacyRating={code:'RR',label:'Repair or Replace'};},
  t=>{t.custom='';},t=>{t.sections[0].custom='';},t=>{t.sections[0].items[0].custom='';},t=>{t.custom=undefined;},
  t=>{delete t.sections[0].items[0].selected;},t=>{t.sections[0].items[0].rating=null;}
 ];
 for(const change of changes){const state=fixture();change(state.templates[0]);const before=structuredClone(state);assert.equal(migrateSystemTemplate(state),false,change.toString());assert.deepEqual(state,before);}
});
test('upgrading a pristine default leaves other customized templates byte-for-byte unchanged',()=>{
 const state=fixture(),custom=oldTemplate();custom.name='Everyday template';delete custom.isSystem;custom.notice='';custom.sections[0].items[0].note='Custom instruction';state.templates.push(custom);
 const before=JSON.stringify(custom);assert.equal(migrateSystemTemplate(state),true);assert.equal(JSON.stringify(state.templates[1]),before);
});
test('startup saves the upgraded default once and retains a recovery snapshot of the complete former workspace',async()=>{
 const root=path.resolve('work/tests');fs.mkdirSync(root,{recursive:true});const dir=fs.mkdtempSync(path.join(root,'system-template-upgrade-'));let app=createApp({dataDir:dir,port:0});
 const original=fixture();
 try{
  await app.start();app.db.prepare('UPDATE documents SET revision=7,json=? WHERE id=1').run(JSON.stringify(original));await app.close();
  app=createApp({dataDir:dir,port:0});await app.start();const upgraded=app.read();assert.equal(upgraded.revision,8);assert.deepEqual(content(upgraded.state.templates[0]),baseline);assert.deepEqual(upgraded.state.reports,original.reports);assert.deepEqual(upgraded.state.profile,original.profile);assert.deepEqual(upgraded.state.noteLibrary,original.noteLibrary);
  const backupDir=path.join(dir,'backups'),files=fs.readdirSync(backupDir);assert.equal(files.length,1);const backup=JSON.parse(fs.readFileSync(path.join(backupDir,files[0]),'utf8'));assert.equal(backup.revision,7);assert.deepEqual(backup.state,original);
  await app.close();app=createApp({dataDir:dir,port:0});await app.start();assert.deepEqual(app.read(),upgraded);assert.deepEqual(fs.readdirSync(backupDir),files);
 }finally{await app.close();}
});
