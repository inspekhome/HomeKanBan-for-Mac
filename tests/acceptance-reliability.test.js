'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{Worker}=require('node:worker_threads');
const {createApp,validateState}=require('../app/server');
const {DatabaseSync}=require('node:sqlite');
const {spawn}=require('node:child_process');
const root=()=>fs.mkdtempSync(path.resolve('work/acceptance-data-'));
const token='ae'.repeat(32),headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'};
const put=(url,data)=>fetch(url+'/api/state',{method:'PUT',headers,body:JSON.stringify(data)});
test('untrusted origins, missing sessions, invalid JSON and invalid restores cannot change saved data',async()=>{
 const app=createApp({dataDir:root(),port:0,sessionToken:token}),url=await app.start(),before=app.read();
 try{
  assert.equal((await fetch(url+'/api/state')).status,401);
  assert.equal((await fetch(url+'/api/state',{method:'PUT',headers:{...headers,Origin:'https://untrusted.invalid'},body:JSON.stringify(before)})).status,403);
  assert.equal((await fetch(url+'/api/state',{method:'PUT',headers:{...headers,'Sec-Fetch-Site':'cross-site'},body:JSON.stringify(before)})).status,403);
  assert.equal((await fetch(url+'/api/state',{method:'PUT',headers,body:'{broken'})).status,400);
  assert.equal((await fetch(url+'/api/restore',{method:'POST',headers,body:JSON.stringify({revision:before.revision,backup:{format:'bad',state:before.state}})})).status,400);
  const host=await new Promise((resolve,reject)=>{const req=http.get(url+'/api/state',{headers:{...headers,Host:'untrusted.invalid'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});req.on('error',reject);});assert.equal(host,403);
  assert.deepEqual(app.read(),before);
 }finally{await app.close();}
});
test('an unwritable backup destination fails safely and saving recovers after repair',async()=>{
 const dataDir=root(),app=createApp({dataDir,port:0,sessionToken:token}),url=await app.start(),before=app.read();
 try{
  fs.writeFileSync(path.join(dataDir,'backups'),'Synthetic blocked directory');const edited=structuredClone(before);edited.state.profile.name='Must not be lost';
  const response=await put(url,edited);assert.equal(response.status,500);assert.deepEqual(app.read(),before);
  fs.renameSync(path.join(dataDir,'backups'),path.join(dataDir,'blocked-marker.txt'));assert.equal((await put(url,edited)).status,200);assert.equal(app.read().state.profile.name,'Must not be lost');
  const snapshots=fs.readdirSync(path.join(dataDir,'backups'));assert.equal(snapshots.length,1);assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir,'backups',snapshots[0]))).state,before.state);
 }finally{await app.close();}
});
test('a committed save survives abrupt worker termination and SQLite reopens cleanly',async()=>{
 const dataDir=root(),worker=new Worker(`const {parentPort,workerData}=require('node:worker_threads');const app=require(workerData.server).createApp({dataDir:workerData.dataDir,port:0,sessionToken:workerData.token});app.start().then(url=>parentPort.postMessage(url));`,{eval:true,workerData:{dataDir,token,server:require.resolve('../app/server')}});
 try{
  const url=await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});const data=await(await fetch(url+'/api/state',{headers})).json();data.state.profile.name='Saved before forced shutdown';
  assert.equal((await put(url,{state:data.state,revision:data.revision})).status,200);await worker.terminate();
  const app=createApp({dataDir,port:0});await app.start();try{assert.equal(app.read().state.profile.name,'Saved before forced shutdown');assert.equal(app.read().revision,1);assert.equal(app.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{await app.close();}
 }finally{await worker.terminate();}
});

test('an existing empty, damaged or missing-document workspace cannot silently become a blank workspace',()=>{
 for(const kind of ['empty','not-sqlite','missing-table','missing-row','invalid-json','invalid-schema']){
  const dataDir=root(),file=path.join(dataDir,'ai-anode.sqlite');
  if(kind==='empty'||kind==='not-sqlite')fs.writeFileSync(file,kind==='empty'?'':'Synthetic damaged database');
  else{
   const db=new DatabaseSync(file);db.exec('CREATE TABLE settings(id INTEGER PRIMARY KEY,json TEXT NOT NULL)');db.prepare('INSERT INTO settings VALUES(1,?)').run('{"sentinel":"keep"}');
   if(kind!=='missing-table')db.exec('CREATE TABLE documents(id INTEGER PRIMARY KEY,revision INTEGER NOT NULL,json TEXT NOT NULL)');
   if(kind==='invalid-json'||kind==='invalid-schema')db.prepare('INSERT INTO documents VALUES(1,4,?)').run(kind==='invalid-json'?'{broken':JSON.stringify({schema:99,profile:{},templates:[{}],reports:[]}));
   db.close();
  }
  const before=fs.readFileSync(file);
  assert.throws(()=>createApp({dataDir,port:0}),/No empty workspace was created/,kind);
  assert.deepEqual(fs.readFileSync(file),before,kind+' database bytes preserved');
  assert.deepEqual(fs.readdirSync(dataDir),['ai-anode.sqlite'],kind+' does not create replacement files');
 }
});

test('a missing database with recovery snapshots stops startup and keeps every recovery file',()=>{
 const dataDir=root(),backups=path.join(dataDir,'backups');fs.mkdirSync(backups);
 const file=path.join(backups,'backup-synthetic.json'),contents='Synthetic recovery evidence';fs.writeFileSync(file,contents);
 assert.throws(()=>createApp({dataDir,port:0}),/workspace is missing.*No empty workspace was created/);
 assert.equal(fs.existsSync(path.join(dataDir,'ai-anode.sqlite')),false);assert.equal(fs.readFileSync(file,'utf8'),contents);
});

test('invalid session handoff stops before creating or opening a workspace',()=>{
 const dataDir=root();assert.throws(()=>createApp({dataDir,port:0,sessionToken:'invalid'}),/Invalid session handoff/);assert.deepEqual(fs.readdirSync(dataDir),[]);
});

test('a saved workspace survives termination of the whole server process and opens from its remaining WAL',async()=>{
 const dataDir=root(),child=spawn(process.execPath,['-e',`const app=require(process.argv[1]).createApp({dataDir:process.argv[2],port:0,sessionToken:process.argv[3]});app.start().then(url=>console.log(url));`,require.resolve('../app/server'),dataDir,token],{windowsHide:true,stdio:['ignore','pipe','pipe']});
 let output='',errors='';child.stderr.on('data',chunk=>errors+=chunk);
 const exited=new Promise(resolve=>child.once('exit',resolve));
 try{
  const url=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',code=>reject(Error('Child exited '+code+': '+errors)));child.stdout.on('data',chunk=>{output+=chunk;const found=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(found)resolve(found[0]);});});
  const data=await(await fetch(url+'/api/state',{headers})).json();data.state.profile.name='Saved in terminated process';assert.equal((await put(url,data)).status,200);
  assert.ok(fs.existsSync(path.join(dataDir,'ai-anode.sqlite-wal')));child.kill();await exited;
  const reopened=createApp({dataDir,port:0});try{assert.equal(reopened.read().state.profile.name,'Saved in terminated process');assert.equal(reopened.read().revision,1);assert.equal(reopened.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{await reopened.close();}
 }finally{if(child.exitCode===null&&child.signalCode===null)child.kill();await exited;}
});

test('interrupted due recovery snapshot writes never publish a truncated JSON backup or overwrite saved data',async()=>{
 let clock=Date.UTC(2026,11,9);
 const dataDir=root(),app=createApp({dataDir,port:0,sessionToken:token,now:()=>clock}),url=await app.start(),write=fs.writeFileSync;
 try{
  let data=app.read();data.state.profile.name='First accepted save';assert.equal((await put(url,data)).status,200);
  const before=app.read(),dir=path.join(dataDir,'backups'),prior=fs.readdirSync(dir);assert.equal(prior.length,1);
  clock+=10*60*1000; // Exercise a due snapshot without defeating ordinary-save coalescing.
  data=structuredClone(before);data.state.profile.name='Retry after failed snapshot';
  fs.writeFileSync=function(file,...args){
   if(String(file).startsWith(dir+path.sep)&&String(file).includes('backup-')){write.call(this,file,'{"partial":');const error=Error('Synthetic disk write failure');error.code='ENOSPC';throw error;}
   return write.call(this,file,...args);
  };
  const failed=await put(url,data);assert.equal(failed.status,500);fs.writeFileSync=write;
  assert.deepEqual(app.read(),before);assert.deepEqual(fs.readdirSync(dir),prior,'no truncated backup or abandoned temporary file');
  assert.equal((await put(url,data)).status,200);const files=fs.readdirSync(dir);assert.equal(files.length,2);
  for(const name of files){assert.match(name,/\.json$/);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,name),'utf8')).format,'soloinspect-backup');}
  assert.equal(app.read().state.profile.name,'Retry after failed snapshot');
 }finally{fs.writeFileSync=write;await app.close();}
});

test('full backup and restore retain reports, photos, Undo, templates and preferences without exporting or replacing settings',async()=>{
 const dataDir=root();let app=createApp({dataDir,port:0,sessionToken:token}),url=await app.start();
 const request=(route,method='GET',body)=>fetch(url+route,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 try{
  const initial=app.read(),s=initial.state,t=s.templates[0],source='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6c8AAAAASUVORK5CYII=';
  s.profile.name='Synthetic delivery inspector';s.profile.logo=source;s.preferences={theme:'black-gray'};
  s.templates.push({...structuredClone(t),id:'delivery-template',name:'Custom delivery template',scope:'Custom template scope',scopeRuns:[{text:'Custom template scope'}]});
  s.noteLibrary.push({id:'delivery-fast-note',title:'Delivery note',text:'保留中文和 English wording.',category:'Notes'});
  const manual={type:'rect',x1:1,y1:2,x2:40,y2:30,color:'#245c99'},arrow={type:'arrow',x1:10,y1:10,x2:50,y2:50,color:'#e02020',aiRunId:'delivery-ai'};
  const photo={src:source,caption:'Synthetic bilingual photo 照片',originalSrc:source,editModel:{src:source,width:100,height:100,turns:1,shapes:[manual,arrow]},editHistory:[{turns:0,shapes:[]},{turns:1,shapes:[manual]}]};
  s.reports.push({id:'delivery-report',client:'Synthetic client',address:'Synthetic property',email:'client@example.invalid',phone:'555-0100',date:'2026-11-27',time:'10:00',weather:'Test',notes:'中文现场记录',scope:'Report scope snapshot',notice:t.notice,status:'draft',paymentStatus:'paid',inspector:structuredClone(s.profile),sections:structuredClone(t.sections),findings:[{id:'delivery-finding',location:'Synthetic component',origin:'summary',category:'Notes',text:'Synthetic observed concern.',photos:[photo],aiAnnotation:{version:1,completed:true,runId:'delivery-ai',photoCount:1}}]});
  const settings={endpoint:'https://synthetic.invalid/v1/chat/completions',model:'synthetic-model',encryptedKey:'ARTIFICIAL_KEY_SENTINEL',encryptedVoiceKey:'ARTIFICIAL_VOICE_SENTINEL',instructions:'Synthetic private configuration'};
  app.db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?)').run(JSON.stringify(settings));
  assert.doesNotThrow(()=>validateState(s));assert.equal((await put(url,initial)).status,200);const expected=structuredClone(app.read().state),backup=await(await request('/api/backup')).json();
  assert.deepEqual(backup.state,expected);assert.ok(!JSON.stringify(backup).includes('ARTIFICIAL_'));assert.ok(!JSON.stringify(backup).includes('synthetic.invalid'));
  const changed=app.read();changed.state.profile.name='State before restoration';changed.state.reports=[];assert.equal((await put(url,changed)).status,200);
  assert.equal((await request('/api/restore','POST',{backup,revision:2})).status,200);assert.deepEqual(app.read().state,expected);
  assert.deepEqual(JSON.parse(app.db.prepare('SELECT json FROM settings WHERE id=1').get().json),settings);
  const snapshots=fs.readdirSync(path.join(dataDir,'backups')).map(name=>JSON.parse(fs.readFileSync(path.join(dataDir,'backups',name),'utf8')));
  assert.ok(snapshots.some(row=>row.state.profile.name==='State before restoration'&&row.state.reports.length===0),'pre-restore state is recoverable');
  await app.close();app=createApp({dataDir,port:0,sessionToken:token});url=await app.start();assert.deepEqual(app.read().state,expected);assert.equal(app.read().revision,3);assert.equal(app.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(JSON.parse(app.db.prepare('SELECT json FROM settings WHERE id=1').get().json),settings);
 }finally{await app.close();}
});
