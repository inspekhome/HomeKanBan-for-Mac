'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {createApp}=require('../app/server');
const token='da'.repeat(32),headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function within(promise,ms=2000){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Native quit test timed out')),ms))]);}finally{clearTimeout(timer);}}
async function fixture(t,timeout=180){
 fs.mkdirSync(path.resolve('work'),{recursive:true});
 const dataDir=fs.mkdtempSync(path.resolve('work/native-quit-')),app=createApp({dataDir,port:0,sessionToken:token,nativeQuitTimeoutMs:timeout}),url=await app.start();
 t.after(()=>app.close());
 const request=async(route,body={},extra={})=>{const response=await fetch(url+route,{method:'POST',headers,body:JSON.stringify(body),...extra});return {status:response.status,data:await response.json()};};
 const client=(clientId,action='register',requestId)=>request('/api/native-client',{clientId,action,...(requestId?{requestId}:{})});
 return {app,url,request,client,dataDir};
}
async function requestId(client,id){
 for(let i=0;i<100;i++){const result=await client(id,'poll');assert.equal(result.status,200);if(result.data.requestId)return result.data.requestId;await pause(5);}
 throw Error('Native quit did not request browser acknowledgement');
}
async function closed(app){for(let i=0;i<100;i++){try{app.db.prepare('SELECT 1');}catch(error){assert.match(error.message,/not open|closed/i);assert.equal(app.server.listening,false);return;}await pause(5);}assert.fail('Native quit left SQLite open');}

test('native quit without browser clients closes gracefully and retains saved state',async t=>{
 const f=await fixture(t),saved=f.app.read();saved.state.profile.name='Synthetic native quit save';
 const response=await fetch(f.url+'/api/state',{method:'PUT',headers,body:JSON.stringify(saved)});assert.equal(response.status,200);
 assert.equal((await f.request('/api/native-quit')).status,200);await closed(f.app);
 const reopened=createApp({dataDir:f.dataDir,port:0});try{assert.equal(reopened.read().state.profile.name,'Synthetic native quit save');}finally{await reopened.close();}
});
test('native quit waits for a registered clean browser to acknowledge the current request',async t=>{
 const f=await fixture(t,500);assert.equal((await f.client('window-one')).status,200);
 assert.equal((await f.request('/api/quit')).status,409,'legacy quit cannot bypass a registered browser');assert.equal(f.app.server.listening,true);
 let finished=false;const pending=f.request('/api/native-quit').then(value=>{finished=true;return value;});
 const id=await requestId(f.client,'window-one');assert.equal((await f.request('/api/native-quit')).status,409);await pause(20);assert.equal(finished,false);assert.equal(f.app.server.listening,true);
 assert.equal((await f.client('window-one','ready',id)).status,200);assert.equal((await within(pending)).status,200);await closed(f.app);
});
test('a blocked draft refuses native quit without losing data and can acknowledge a later request',async t=>{
 const f=await fixture(t,500),before=f.app.read();await f.client('dirty-window');
 const pending=f.request('/api/native-quit'),id=await requestId(f.client,'dirty-window');
 assert.equal((await f.client('dirty-window','blocked',id)).status,200);assert.equal((await within(pending)).status,409);
 assert.equal(f.app.server.listening,true);assert.deepEqual(f.app.read(),before);
 const retry=f.request('/api/native-quit'),next=await requestId(f.client,'dirty-window');assert.notEqual(next,id);
 assert.equal((await f.client('dirty-window','ready',id)).status,409,'an old acknowledgement must not approve a new quit');
 assert.equal((await f.client('dirty-window','ready',next)).status,200);assert.equal((await within(retry)).status,200);await closed(f.app);
});
test('an unresponsive browser is never inferred safe merely because its heartbeat is old',async t=>{
 const f=await fixture(t,80),before=f.app.read();await f.client('unresponsive-window');
 assert.equal((await within(f.request('/api/native-quit'))).status,409);
 assert.equal(f.app.server.listening,true);assert.deepEqual(f.app.read(),before);
 assert.equal((await f.client('unresponsive-window','poll')).status,200,'timed out clients stay registered');
});
test('every browser must acknowledge, including a new browser arriving during the quit request',async t=>{
 const f=await fixture(t,500);await f.client('first-window');
 let finished=false;const pending=f.request('/api/native-quit').then(result=>{finished=true;return result;});
 const id=await requestId(f.client,'first-window');assert.equal((await f.client('late-window')).status,200);
 assert.equal((await f.client('first-window','ready',id)).status,200);await pause(20);assert.equal(finished,false);
 const lateId=await requestId(f.client,'late-window');assert.equal(lateId,id);
 assert.equal((await f.client('late-window','ready',id)).status,200);assert.equal((await within(pending)).status,200);await closed(f.app);
});
test('a browser that explicitly unregisters can release its own pending quit requirement',async t=>{
 const f=await fixture(t,500);await f.client('closed-window');
 const pending=f.request('/api/native-quit');await requestId(f.client,'closed-window');
 assert.equal((await f.client('closed-window','unregister')).status,200);assert.equal((await within(pending)).status,200);await closed(f.app);
});
test('native control rejects old HomeKanBan credentials, foreign origins and malformed client identities',async t=>{
 const f=await fixture(t),before=f.app.read();
 assert.equal((await f.request('/api/native-quit',{}, {headers:{'X-Solo-Token':token,'Content-Type':'application/json'}})).status,401);
 assert.equal((await f.request('/api/native-client',{clientId:'foreign',action:'register'},{headers:{...headers,Origin:'https://foreign.invalid'}})).status,403);
 for(const body of [{clientId:'space not allowed',action:'register'},{clientId:'x'.repeat(101),action:'register'},{clientId:'ok',action:'unknown'},{clientId:42,action:'register'}])assert.equal((await f.request('/api/native-client',body)).status,400);
 assert.equal((await f.client('unknown-window','poll')).status,404);assert.deepEqual(f.app.read(),before);
});
test('an accepted incomplete save drains before native quit closes SQLite',async t=>{
 const f=await fixture(t,500),saved=f.app.read();saved.state.profile.name='Synthetic accepted before native quit';const body=JSON.stringify(saved);
 const socket=net.createConnection({host:'127.0.0.1',port:Number(new URL(f.url).port)});socket.setEncoding('utf8');t.after(()=>socket.destroy());
 try{
 await within(new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('error',reject);}));
 let response='';socket.on('data',chunk=>response+=chunk);
 const accepted=new Promise(resolve=>f.app.server.once('request',resolve));
 socket.write('PUT /api/state HTTP/1.1\r\nHost: '+new URL(f.url).host+'\r\nX-AI-Anode-Token: '+token+'\r\nContent-Type: application/json\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nConnection: keep-alive\r\n\r\n'+body.slice(0,20));
 await within(accepted);const quit=f.request('/api/native-quit');await pause(30);
 assert.doesNotThrow(()=>f.app.db.prepare('SELECT 1').get());
 const ended=new Promise((resolve,reject)=>{socket.once('end',resolve);socket.once('error',reject);});socket.write(body.slice(20));
 assert.equal((await within(quit)).status,200);await within(ended);await closed(f.app);assert.match(response,/HTTP\/1\.1 200/);
 const reopened=createApp({dataDir:f.dataDir,port:0});try{assert.equal(reopened.read().state.profile.name,'Synthetic accepted before native quit');}finally{await reopened.close();}
 }finally{socket.destroy();}
});
