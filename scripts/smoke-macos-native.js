'use strict';
// Exercise the actual compiled launcher and bundled runtime using synthetic
// data and a dedicated port. Never open or change the user's real workspace.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const net=require('node:net'),{spawn}=require('node:child_process'),{randomBytes}=require('node:crypto');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function main(){
 const bundle=path.resolve(process.argv[2]||path.join(require('node:os').homedir(),'Applications','AI Anode for Mac.app'));
 const executable=path.join(bundle,'Contents/MacOS/AIAnode');
 assert.ok(fs.existsSync(executable),'Build AI Anode for Mac.app first');
 fs.mkdirSync('work',{recursive:true});
 const root=fs.mkdtempSync(path.resolve('work/native-app-smoke-'));
 const reservation=net.createServer();await new Promise((resolve,reject)=>{reservation.once('error',reject);reservation.listen(0,'127.0.0.1',resolve);});
 const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const token=randomBytes(32).toString('hex'),url=`http://127.0.0.1:${port}`;
 const headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'};
 const data=path.join(root,'workspace'),logs=path.join(root,'logs');
 const environment={...process.env,AI_ANODE_DATA:data,AI_ANODE_LOG_DIRECTORY:logs,AI_ANODE_PORT:String(port),AI_ANODE_SESSION_TOKEN:token};
 async function launch(extra={}){
  const child=spawn(executable,['--no-open'],{env:{...environment,...extra},stdio:['ignore','pipe','pipe']});
  let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
  assert.equal(code,0,output);
  for(let i=0;i<40;i++){
   try{const response=await fetch(url,{signal:AbortSignal.timeout(300)});if(response.ok&&response.headers.get('x-ai-anode-app')==='AIAnode')return;}catch{}
   await sleep(100);
  }
  throw Error('Native launcher did not start the application. Inspect '+logs);
 }
 async function quit(body={}){
  const response=await fetch(url+'/api/native-quit',{method:'POST',headers,body:JSON.stringify(body)});assert.equal(response.status,200);
  for(let i=0;i<40;i++){try{await fetch(url,{signal:AbortSignal.timeout(200)});}catch{return;}await sleep(100);}
  throw Error('Application did not stop after Exit');
 }
 let attempted=false;
 try{
  attempted=true;
  await launch();
  let response=await fetch(url+'/api/state',{headers});assert.equal(response.status,200);
  const initial=await response.json();assert.equal(initial.state.templates.length,1);assert.equal(initial.state.noteLibrary.length,11);
  initial.state.profile.name='Native Mac acceptance test';
  response=await fetch(url+'/api/state',{method:'PUT',headers,body:JSON.stringify({state:initial.state,revision:initial.revision})});assert.equal(response.status,200);
  // Native Quit must ask the browser before discarding an unsaved draft.
  const clientId='native-smoke-client';
  response=await fetch(url+'/api/native-client',{method:'POST',headers,body:JSON.stringify({clientId,action:'register'})});assert.equal(response.status,200);
  const pendingQuit=fetch(url+'/api/native-quit',{method:'POST',headers,body:'{}'});
  await sleep(80);
  const pending=await(await fetch(url+'/api/native-client',{method:'POST',headers,body:JSON.stringify({clientId,action:'poll'})})).json();assert.ok(pending.requestId);
  response=await fetch(url+'/api/native-client',{method:'POST',headers,body:JSON.stringify({clientId,action:'blocked',requestId:pending.requestId})});assert.equal(response.status,200);
  assert.equal((await pendingQuit).status,409);
  assert.equal((await fetch(url+'/api/state',{headers})).status,200,'blocked native quit must leave workspace available');
  response=await fetch(url+'/api/native-client',{method:'POST',headers,body:JSON.stringify({clientId,action:'unregister'})});assert.equal(response.status,200);
  const unused=path.join(root,'second-launch-must-not-create');
  await launch({AI_ANODE_DATA:unused});assert.equal(fs.existsSync(unused),false);
  await quit();
  await launch();
  const reopened=await(await fetch(url+'/api/state',{headers})).json();assert.equal(reopened.state.profile.name,'Native Mac acceptance test');
  const backup=await(await fetch(url+'/api/backup',{headers})).json();assert.equal(backup.format,'soloinspect-backup');assert.equal(backup.state.profile.name,'Native Mac acceptance test');
  // Simulate a crashed browser that never delivered its unregister request.
  response=await fetch(url+'/api/native-client',{method:'POST',headers,body:JSON.stringify({clientId:'synthetic-lost-window',action:'register'})});assert.equal(response.status,200);
  response=await fetch(url+'/api/native-quit',{method:'POST',headers,body:'{}'});assert.equal(response.status,409);
  const recovery=(await response.json()).recovery;assert.equal(recovery.windowCount,1);assert.ok(recovery.token);
  await quit({recoveryToken:recovery.token});
  await launch();
  const recovered=await(await fetch(url+'/api/state',{headers})).json();assert.equal(recovered.state.profile.name,'Native Mac acceptance test');
  await quit();
  assert.ok(fs.existsSync(path.join(logs,'launcher.log')));
  console.log(JSON.stringify({status:'passed',bundle,platform:process.platform,arch:process.arch,checks:['native startup','bundled runtime','clean defaults','save','native quit protects browser drafts','second launch','native quit without browser clients','restart persistence','backup','confirmed lost-window recovery preserves saved data'],artifacts:root}));
 }finally{
  // A failed readiness check can still leave the launched server alive. The
  // random token ensures this cleanup cannot stop an unrelated application.
  if(attempted)await fetch(url+'/api/quit',{method:'POST',headers,body:'{}',signal:AbortSignal.timeout(1000)}).catch(()=>{});
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
