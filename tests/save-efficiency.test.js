'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createApp}=require('../app/server'),{categories}=require('../app/seed');
const token='fe'.repeat(32),headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'};
const snapshots=dir=>fs.existsSync(path.join(dir,'backups'))?fs.readdirSync(path.join(dir,'backups')).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(fs.readFileSync(path.join(dir,'backups',n),'utf8'))).sort((a,b)=>a.revision-b.revision):[];
async function context(){
 const dir=fs.mkdtempSync(path.resolve('work/save-efficiency-'));let time=Date.UTC(2026,10,30);
 const app=createApp({dataDir:dir,port:0,sessionToken:token,now:()=>time}),url=await app.start();
 const put=(data,restore=false)=>fetch(url+(restore?'/api/restore':'/api/state'),{method:restore?'POST':'PUT',headers,body:JSON.stringify(restore?{revision:data.revision,backup:{format:'soloinspect-backup',state:data.state}}:data)});
 return {dir,app,url,put,advance:ms=>{time+=ms;}};
}
function addReport(state,id='efficiency-report'){
 const template=state.templates[0];
 const r={...structuredClone(template),id,address:'Synthetic property',client:'Synthetic client',date:'2026-11-30',time:'',weather:'',email:'',phone:'',notes:'',status:'draft',inspector:structuredClone(state.profile),findings:[{id:'efficiency-note',location:'',origin:'summary',category:categories[3],text:'Synthetic finding',photos:[{src:'data:image/jpeg;base64,dGVzdA==',caption:''}]}]};
 state.reports.push(r);return r;
}
test('rapid saves avoid repeated backups and old JSON reads, while the interval and restart retain recovery snapshots',async()=>{
 const c=await context();let app=c.app;
 try{
  const data=app.read(),original=structuredClone(data.state);data.state.profile.name='First save';
  assert.equal((await c.put(data)).status,200);data.revision=1;
  const prepare=app.db.prepare.bind(app.db),queries=[];app.db.prepare=sql=>{queries.push(sql);return prepare(sql);};
  for(let i=0;i<5;i++){data.state.profile.name='Rapid '+i;assert.equal((await c.put(data)).status,200);data.revision++;}
  assert.equal(snapshots(c.dir).length,1);assert.deepEqual(snapshots(c.dir)[0].state,original);
  assert.equal(queries.filter(sql=>/^SELECT/.test(sql)&&/json/i.test(sql)).length,0,'ordinary saves must not reread the photo JSON');
  assert.equal(queries.filter(sql=>/^UPDATE documents/.test(sql)).length,5,'every acknowledged change still writes SQLite');
  app.db.prepare=prepare;
  c.advance(10*60*1000-1);data.state.profile.name='Before interval';assert.equal((await c.put(data)).status,200);data.revision++;
  assert.equal(snapshots(c.dir).length,1);
  c.advance(1);data.state.profile.name='At interval';assert.equal((await c.put(data)).status,200);data.revision++;
  assert.equal(snapshots(c.dir).length,2);assert.equal(snapshots(c.dir).at(-1).state.profile.name,'Before interval');
  await app.close();app=createApp({dataDir:c.dir,port:0,sessionToken:token});const url=await app.start();
  assert.equal(app.read().state.profile.name,'At interval');data.state.profile.name='After restart';
  assert.equal((await fetch(url+'/api/state',{method:'PUT',headers,body:JSON.stringify(data)})).status,200);
  assert.equal(snapshots(c.dir).length,3);
 }finally{await app.close();}
});
test('deleting reports, templates, notes or photos and restoring force a pre-change recovery snapshot',async()=>{
 const c=await context();try{
  const data=c.app.read(),template=structuredClone(data.state.templates[0]);template.id='extra-template';data.state.templates.push(template);addReport(data.state);
  assert.equal((await c.put(data)).status,200);data.revision=1;
  const actions=[
   ()=>data.state.templates.pop(),
   ()=>data.state.reports[0].findings[0].photos.pop(),
   ()=>data.state.reports[0].findings.pop(),
   ()=>data.state.reports.pop(),
   ()=>data.state.noteLibrary.pop()
  ];
  for(const change of actions){const old=structuredClone(data.state);change();assert.equal((await c.put(data)).status,200);data.revision++;assert.deepEqual(snapshots(c.dir).at(-1).state,old);assert.equal(snapshots(c.dir).length,data.revision);}
  const beforeRestore=structuredClone(data.state);data.state.profile.name='Restored';assert.equal((await c.put(data,true)).status,200);data.revision++;
  assert.equal(snapshots(c.dir).length,data.revision);assert.deepEqual(snapshots(c.dir).at(-1).state,beforeRestore);
 }finally{await c.app.close();}
});
test('a due backup failure does not acknowledge or commit the save, and a stale save creates no backup',async()=>{
 const c=await context();try{
  const data=c.app.read();data.state.profile.name='Saved';assert.equal((await c.put(data)).status,200);data.revision=1;
  c.advance(10*60*1000);const dir=path.join(c.dir,'backups'),oldDir=path.join(c.dir,'retained-backups');
  fs.renameSync(dir,oldDir);fs.writeFileSync(dir,'Synthetic blocked destination');data.state.profile.name='Not yet saved';
  assert.equal((await c.put(data)).status,500);assert.equal(c.app.read().revision,1);assert.equal(c.app.read().state.profile.name,'Saved');
  fs.renameSync(dir,path.join(c.dir,'blocked-marker.txt'));fs.renameSync(oldDir,dir);
  assert.equal((await c.put(data)).status,200);assert.equal(c.app.read().revision,2);assert.equal(snapshots(c.dir).length,2);
  assert.equal((await c.put(data)).status,409);assert.equal(snapshots(c.dir).length,2);
 }finally{await c.app.close();}
});
