'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process');
const {defaultDataDirectory,databasePath,assertAIAnodeDataDirectory,DATABASE_NAME}=require('../app/storage'),{createApp}=require('../app/server');
fs.mkdirSync(path.resolve('work'),{recursive:true});
function temp(){return fs.mkdtempSync(path.resolve('work/lab-identity-'));}
function fixture(){const base=temp(),profile=path.join(base,'user');fs.mkdirSync(profile);return {base,profile,env:{LOCALAPPDATA:base,USERPROFILE:profile}};}
function launch(env){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.resolve('app/server.js'),'--no-open'],{env:{...process.env,...env},windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);child.once('error',reject);child.once('exit',code=>resolve({code,output}));});}
test('AI anode ignores original environment variables and pins without moving original folders',()=>{
 const f=fixture(),stable=path.join(f.base,'HomeKanban'),legacy=path.join(f.base,'SoloInspect'),pinned=path.join(f.base,'recovered-stable');
 for(const dir of [stable,legacy,pinned]){fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,dir===legacy?'soloinspect.sqlite':'homekanban.sqlite'),'original sentinel');}
 fs.writeFileSync(path.join(f.profile,'.homekanban-workspace.json'),JSON.stringify({format:'homekanban-workspace-location',dataDirectory:pinned}));
 const selected=defaultDataDirectory({...f.env,HOMEKANBAN_DATA:stable,SOLOINSPECT_DATA:legacy});
 assert.equal(selected,path.join(f.base,'AIanode'));assert.equal(fs.existsSync(selected),false);
 for(const dir of [stable,legacy,pinned])assert.equal(fs.readFileSync(path.join(dir,dir===legacy?'soloinspect.sqlite':'homekanban.sqlite'),'utf8'),'original sentinel');
});
test('AI anode rejects known original directories, nested paths, pins and inherited custom data locations',()=>{
 const f=fixture(),custom=path.join(f.base,'custom-stable'),pinned=path.join(f.base,'pinned-stable');
 fs.writeFileSync(path.join(f.profile,'.homekanban-workspace.json'),JSON.stringify({format:'homekanban-workspace-location',dataDirectory:pinned}));
 const env={...f.env,HOMEKANBAN_DATA:custom};
 for(const directory of [path.join(f.base,'HomeKanban'),path.join(f.base,'SoloInspect'),path.join(f.base,'HomeKanban','lab'),custom,path.join(custom,'lab'),pinned])assert.throws(()=>defaultDataDirectory({...env,AI_ANODE_DATA:directory}),/cannot use the original/);
 assert.equal(fs.existsSync(custom),false);assert.equal(fs.existsSync(pinned),false);
});
test('direct data directories containing original database files fail before any changes',()=>{
 for(const name of ['homekanban.sqlite','soloinspect.sqlite']){const directory=temp(),file=path.join(directory,name);fs.writeFileSync(file,'original sentinel');assert.throws(()=>databasePath(directory),/contains an original/);assert.deepEqual(fs.readdirSync(directory),[name]);assert.equal(fs.readFileSync(file,'utf8'),'original sentinel');}
});
test('symbolic links cannot route AI anode into a protected original workspace',t=>{
 const f=fixture(),stable=path.join(f.base,'HomeKanban'),alias=path.join(f.base,'alias');fs.mkdirSync(stable);
 try{fs.symlinkSync(stable,alias,process.platform==='win32'?'junction':'dir');}catch(error){if(['EPERM','EACCES','ENOSYS'].includes(error.code)){t.skip('OS does not allow symbolic-link creation');return;}throw error;}
 assert.throws(()=>assertAIAnodeDataDirectory(alias,f.env),/cannot use the original/);assert.deepEqual(fs.readdirSync(stable),[]);
});
test('AI anode stores data only in its independent database and can reopen saved data',async()=>{
 const directory=temp();let app=createApp({dataDir:directory,port:0});
 try{assert.ok(fs.existsSync(path.join(directory,DATABASE_NAME)));assert.equal(fs.existsSync(path.join(directory,'homekanban.sqlite')),false);assert.equal(app.read().state.reports.length,0);}finally{await app.close();}
 app=createApp({dataDir:directory,port:0});try{assert.equal(app.read().revision,0);}finally{await app.close();}
});
test('AI anode identity, cookie and header cannot be confused with original sessions',async()=>{
 const token='b'.repeat(64),app=createApp({dataDir:temp(),port:0,sessionToken:token});
 try{const url=await app.start(),response=await fetch(url),home=await response.text();assert.match(home,/<title>AI Anode for Mac/);assert.match(home,/name="ai-anode-token"/);assert.match(response.headers.get('set-cookie'),/^ai_anode_session=/);assert.deepEqual(await(await fetch(url+'/app-identity')).json(),{appId:'ai-anode',processId:process.pid});
  assert.equal((await fetch(url+'/api/state',{headers:{'X-Solo-Token':token,Cookie:'solo_session='+token}})).status,401);
  assert.equal((await fetch(url+'/api/state',{headers:{Cookie:'ai_anode_session='+token}})).status,200);
  const headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'},backupResponse=await fetch(url+'/api/backup',{headers}),backup=await backupResponse.json();assert.match(backupResponse.headers.get('content-disposition'),/AIanode-backup.json/);assert.equal(backup.format,'soloinspect-backup');
  assert.equal((await fetch(url+'/api/restore',{method:'POST',headers,body:JSON.stringify({backup,revision:0})})).status,200);
 }finally{await app.close();}
});
test('a repeated CLI launch opens only a verified AI anode instance and does not create data',async()=>{
 const f=fixture(),data=path.join(f.base,'must-not-be-created'),app=createApp({dataDir:temp(),port:0});
 try{await app.start();const result=await launch({...f.env,AI_ANODE_DATA:data,AI_ANODE_PORT:String(app.server.address().port)});assert.equal(result.code,0,result.output);assert.match(result.output,/already running/);assert.equal(fs.existsSync(data),false);}finally{await app.close();}
});
test('a different local service on the AI anode port is rejected without creating a database',async()=>{
 const f=fixture(),directory=path.join(f.base,'must-not-be-created'),server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({appId:'homekanban'}));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{const result=await launch({...f.env,AI_ANODE_DATA:directory,AI_ANODE_PORT:String(server.address().port)});assert.notEqual(result.code,0,result.output);assert.equal(fs.existsSync(directory),false);}finally{await new Promise(resolve=>server.close(resolve));}
});


test('Mac path comparison preserves distinct letter case instead of applying Windows normalization',()=>{
 const f=fixture(),protectedPath=path.join(f.base,'DistinctWorkspace'),candidate=path.join(f.base,'distinctworkspace');
 const env={...f.env,HOMEKANBAN_DATA:protectedPath};
 if(process.platform==='win32')assert.throws(()=>assertAIAnodeDataDirectory(candidate,env),/cannot use the original/);
 else assert.doesNotThrow(()=>assertAIAnodeDataDirectory(candidate,env));
 assert.equal(fs.existsSync(protectedPath),false);assert.equal(fs.existsSync(candidate),false);
});
test('a symbolic-link parent cannot hide a new child inside an original workspace',()=>{
 const f=fixture(),original=path.join(f.base,'HomeKanban'),alias=path.join(f.base,'alias-parent');fs.mkdirSync(original);
 fs.symlinkSync(original,alias,process.platform==='win32'?'junction':'dir');
 assert.throws(()=>assertAIAnodeDataDirectory(path.join(alias,'uncreated-child'),f.env),/cannot use the original/);
 assert.deepEqual(fs.readdirSync(original),[]);
});

for(const kind of ['symlink','hardlink','dangling-symlink'])test(`a ${kind} cannot alias the independent database to an original file`,()=>{
 const directory=temp(),originalDirectory=temp(),original=path.join(originalDirectory,'homekanban.sqlite'),alias=path.join(directory,DATABASE_NAME),sentinel='Synthetic original database bytes';
 if(kind!=='dangling-symlink')fs.writeFileSync(original,sentinel);
 if(kind==='hardlink')fs.linkSync(original,alias);else fs.symlinkSync(original,alias);
 assert.throws(()=>databasePath(directory),/linked|symbolic|hard link/i);
 assert.throws(()=>createApp({dataDir:directory,port:0}),/linked|symbolic|hard link/i);
 if(kind==='dangling-symlink')assert.equal(fs.existsSync(original),false);else assert.equal(fs.readFileSync(original,'utf8'),sentinel);
 assert.deepEqual(fs.readdirSync(directory),[DATABASE_NAME]);
});
