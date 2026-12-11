'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const {seed,categories}=require('../app/seed');
function client({capability=true}={}){
 const nodes=new Map(),events=new Map(),timers=new Map(),requests=[],confirmations=[],flags={note:false,ai:false,requestId:null,registerFailure:false,disconnect:false};let timerId=0,releaseSave,releaseQuit,releasePoll;
 const node=key=>{if(!nodes.has(key))nodes.set(key,{content:'synthetic-token',inert:false,open:false,style:{},dataset:{},classList:{toggle(){},remove(){},add(){}},focus(){},addEventListener(){},close(){this.open=false;}});return nodes.get(key);};
 const context=vm.createContext({crypto,structuredClone,TypeError,AbortSignal,confirm(message){confirmations.push(message);return !!flags.confirmRecovery;},Wording:require('../app/public/wording'),noteEditor:null,noteChanged:()=>flags.note,ReportAI:{get anyPending(){return flags.ai;},get busy(){return flags.ai;}},setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},document:{readyState:'complete',body:{classList:{add(){}}},documentElement:{dataset:{}},querySelector:node,querySelectorAll:selector=>selector==='.sidebar,.shell,dialog'?[node('.sidebar'),node('.shell'),node('#dialog')]:[],addEventListener(){}},window:{close(){},addEventListener:(name,fn)=>events.set(name,fn)},fetch:async(url,options)=>{
  const body=options.body&&JSON.parse(options.body);requests.push({url,options,body});let result,status=200;
  if(url==='/api/native-client'){
   if(body.action==='register'&&flags.registerFailure)throw Error('Synthetic registration failed');
   if(body.action==='poll'&&flags.disconnect)throw new TypeError('Synthetic disconnected service');
   result={ok:true,requestId:flags.requestId};if(body.action==='poll'&&flags.revoked){status=404;result={error:'Window disconnected during recovery'};}if(body.action==='poll'&&flags.pausePoll)await new Promise(resolve=>releasePoll=resolve);
  }else if(url==='/api/state'&&options.method==='GET')result={state:seed(),revision:0,categories,ratings:[],...(capability?{nativeQuit:'client-v1'}:{})};
  else if(url==='/api/state'&&options.method==='PUT'){if(flags.pauseSave)await new Promise(resolve=>releaseSave=resolve);result={revision:1};}
  else if(url==='/api/native-quit'){if(flags.quitReplies?.length){const reply=flags.quitReplies.shift();status=reply.status;result=reply.body;}else{await new Promise(resolve=>releaseQuit=resolve);result={ok:true};}}
  else throw Error('Unexpected test request '+url);
  return {ok:status===200,status,headers:{get:()=> 'application/json'},json:async()=>result};
 }});
 const source=fs.readFileSync(require.resolve('../app/public/app.js'),'utf8');
 vm.runInContext(source.slice(0,source.lastIndexOf('\nboot().catch'))+';render=()=>{};globalThis.h={boot,quit:quitApp,save:saveNow,edit(){state.profile.name="Synthetic pending changes";changed();},get phase(){return appPhase;},get enabled(){return NativeQuitClient.enabled;}};',context);
 return {flags,requests,confirmations,node,events,h:context.h,get pollingTimers(){return [...timers.values()].filter(t=>t.ms===1000).length;},releasePoll:()=>releasePoll(),releaseSave:()=>releaseSave(),releaseQuit:()=>releaseQuit(),poll:async()=>{const pair=[...timers].find(([,timer])=>timer.ms===1000);assert.ok(pair,'native polling is scheduled');timers.delete(pair[0]);await pair[1].fn();}};
}
const actions=c=>c.requests.filter(r=>r.url==='/api/native-client').map(r=>r.body.action);
async function until(fn){for(let i=0;i<100&&!fn();i++)await new Promise(setImmediate);assert.ok(fn());}

test('servers without the native quit capability cause no client registration or polling',async()=>{
 const c=client({capability:false});await c.h.boot();assert.equal(c.h.enabled,false);assert.deepEqual(actions(c),[]);assert.equal(c.h.phase,'open');
});
test('failed native registration locks the workspace before editing is permitted',async()=>{
 const c=client();c.flags.registerFailure=true;await assert.rejects(c.h.boot(),/registration failed/);assert.equal(c.h.enabled,false);assert.equal(c.node('.shell').inert,true);assert.equal(c.node('.sidebar').inert,true);
});
test('an unsaved Note or pending AI result explicitly blocks native quit without a ready acknowledgement',async()=>{
 for(const flag of ['note','ai']){const c=client();await c.h.boot();c.flags[flag]=true;c.flags.requestId='quit-'+flag;await c.poll();assert.deepEqual(actions(c),['register','poll','blocked']);assert.equal(c.h.phase,'open');assert.equal(c.node('.shell').inert,false);assert.equal(c.requests.some(r=>r.url==='/api/state'&&r.options.method==='PUT'),false);}
});
test('native readiness waits for saving, freezes editing, and unlocks if another client cancels quit',async()=>{
 const c=client();await c.h.boot();c.h.edit();c.flags.pauseSave=true;c.flags.requestId='quit-save';const poll=c.poll();await until(()=>c.requests.some(r=>r.options.method==='PUT'));
 assert.equal(c.h.phase,'closing');assert.equal(c.node('.shell').inert,true);assert.equal(actions(c).includes('ready'),false);
 c.releaseSave();await poll;assert.equal(actions(c).at(-1),'ready');assert.equal(c.requests.at(-1).body.requestId,'quit-save');assert.equal(c.h.phase,'closing');
 c.flags.requestId=null;await c.poll();assert.equal(c.h.phase,'open');assert.equal(c.node('.shell').inert,false);
 c.flags.requestId='new-quit';await c.poll();assert.equal(c.requests.at(-1).body.requestId,'new-quit');assert.equal(actions(c).at(-1),'ready');
});
test('explicit Exit from a registered browser uses the shared native handshake',async()=>{
 const c=client();await c.h.boot();const exiting=c.h.quit();await until(()=>c.requests.some(r=>r.url==='/api/native-quit'));c.flags.requestId='explicit-exit';await c.poll();assert.equal(actions(c).at(-1),'ready');
 c.releaseQuit();await exiting;assert.equal(c.h.phase,'closed');assert.equal(c.requests.some(r=>r.url==='/api/quit'),false);assert.match(c.node('#main').innerHTML,/Safely closed/);
});
test('returning from browser cache re-registers and stays locked when reconnection fails',async()=>{
 const c=client();await c.h.boot();c.events.get('pagehide')();await new Promise(setImmediate);assert.equal(actions(c).at(-1),'unregister');assert.equal(c.requests.at(-1).options.keepalive,true);
 c.flags.registerFailure=true;await c.events.get('pageshow')({persisted:true});assert.equal(c.node('.shell').inert,true);assert.equal(c.node('.sidebar').inert,true);assert.match(c.node('#toast').textContent,/Reload this window/);
});
test('a prepared browser closes its stale workspace when the service stops',async()=>{
 const c=client();await c.h.boot();c.flags.requestId='native-stop';await c.poll();assert.equal(c.h.phase,'closing');c.flags.disconnect=true;await c.poll();assert.equal(c.h.phase,'closed');assert.match(c.node('#main').innerHTML,/Workspace disconnected/);
});

test('browser cache resume uses a new identity and discards a late poll from the previous page lifecycle',async()=>{
 const c=client();await c.h.boot();const first=c.requests.find(r=>r.body?.action==='register').body.clientId;
 c.flags.requestId='stale-old-request';c.flags.pausePoll=true;const oldPoll=c.poll();await until(()=>actions(c).includes('poll'));
 c.events.get('pagehide')();c.flags.pausePoll=false;c.flags.requestId=null;await c.events.get('pageshow')({persisted:true});
 const resumed=c.requests.filter(r=>r.body?.action==='register').at(-1).body.clientId;assert.notEqual(resumed,first);assert.equal(c.requests.find(r=>r.body?.action==='unregister').body.clientId,first);
 c.releasePoll();await oldPoll;assert.equal(actions(c).includes('ready'),false);assert.equal(actions(c).includes('blocked'),false);assert.equal(c.h.phase,'open');assert.equal(c.node('.shell').inert,false);assert.equal(c.pollingTimers,1);
});

test('canceling explicit lost-window recovery leaves the workspace open without a retry',async()=>{
 const c=client();await c.h.boot();c.flags.quitReplies=[{status:409,body:{error:'A window did not respond',recovery:{token:'recover-one',windowCount:1}}}];
 await c.h.quit();assert.equal(c.h.phase,'open');assert.equal(c.requests.filter(r=>r.url==='/api/native-quit').length,1);
 assert.equal(c.confirmations.length,1);assert.match(c.confirmations[0],/Unsaved edits.*may be lost/);assert.match(c.confirmations[0],/save or close its edits first/);
});
test('confirmed lost-window recovery sends its one-use token and closes only after success',async()=>{
 const c=client();await c.h.boot();c.flags.confirmRecovery=true;c.flags.quitReplies=[{status:409,body:{error:'A window did not respond',recovery:{token:'recover-two',windowCount:1}}},{status:200,body:{ok:true}}];
 await c.h.quit();const quits=c.requests.filter(r=>r.url==='/api/native-quit');assert.equal(quits.length,2);assert.equal(quits[1].body.recoveryToken,'recover-two');assert.equal(c.confirmations.length,1);assert.equal(c.h.phase,'closed');
});
test('active unsaved edits never produce a recovery prompt and rejected recovery keeps the app open',async()=>{
 const c=client();await c.h.boot();c.flags.quitReplies=[{status:409,body:{error:'An open workspace has unsaved edits'}}];
 await assert.rejects(c.h.quit(),/unsaved edits/);assert.equal(c.confirmations.length,0);assert.equal(c.h.phase,'open');
 c.flags.confirmRecovery=true;c.flags.quitReplies=[{status:409,body:{error:'A window did not respond',recovery:{token:'old-token',windowCount:1}}},{status:409,body:{error:'A workspace window reconnected'}}];
 await assert.rejects(c.h.quit(),/reconnected/);assert.equal(c.h.phase,'open');assert.equal(c.node('.shell').inert,false);
});
test('a forgotten window that later resumes is locked without silently discarding its contents',async()=>{
 const c=client();await c.h.boot();c.node('#main').innerHTML='Synthetic unsaved contents';c.h.edit();c.flags.revoked=true;await c.poll();
 assert.equal(c.h.phase,'recovery-blocked');assert.equal(c.h.enabled,false);assert.equal(c.node('.shell').inert,true);assert.equal(c.node('#main').innerHTML,'Synthetic unsaved contents');assert.match(c.node('#toast').textContent,/unsaved contents have not been saved/);assert.equal(c.pollingTimers,0);
 await assert.rejects(c.h.save(),/disconnected during quit recovery/);assert.equal(c.requests.some(r=>r.url==='/api/state'&&r.options.method==='PUT'),false);
});
