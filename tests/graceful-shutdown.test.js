'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),net=require('node:net'),http=require('node:http');
const {createApp}=require('../app/server'),hostingModule=require('../app/hosting/service');
const token='de'.repeat(32),headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const gate=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
async function within(promise,ms=1500){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Shutdown did not finish promptly')),ms))]);}finally{clearTimeout(timer);}}
async function fixture(){const dataDir=fs.mkdtempSync(path.resolve('work/graceful-shutdown-')),app=createApp({dataDir,port:0,sessionToken:token});return {dataDir,app,url:await app.start()};}
async function socketAt(url){const socket=net.createConnection({host:'127.0.0.1',port:Number(new URL(url).port)});await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('error',reject);});return socket;}

test('shutdown closes unused TCP and partial-header connections promptly and is idempotent',async()=>{
 const f=await fixture(),sockets=[];let reopened;
 try{
  const saved=f.app.read();saved.state.profile.name='Synthetic saved before shutdown';
  assert.equal((await fetch(f.url+'/api/state',{method:'PUT',headers,body:JSON.stringify(saved)})).status,200);
  sockets.push(await socketAt(f.url),await socketAt(f.url));sockets[1].write('GET / HTTP/1.1\r\nHost: '+new URL(f.url).host+'\r\n');await pause(30);
  const closing=f.app.close();assert.equal(f.app.close(),closing);await within(closing);
  assert.throws(()=>f.app.db.prepare('SELECT 1'),/not open|closed/i);
  reopened=createApp({dataDir:f.dataDir,port:0});assert.equal(reopened.read().state.profile.name,'Synthetic saved before shutdown');assert.equal(reopened.read().revision,1);
 }finally{for(const socket of sockets)socket.destroy();await f.app.close();await reopened?.close();}
});

test('an accepted incomplete save body finishes and its response drains before shutdown closes the database',async()=>{
 const f=await fixture();let socket,reopened;
 try{
  const data=f.app.read();data.state.profile.name='Synthetic accepted while open';const body=JSON.stringify(data);socket=await socketAt(f.url);
  const accepted=gate();f.app.server.once('request',accepted.resolve);let response='';socket.setEncoding('utf8');socket.on('data',chunk=>response+=chunk);
  socket.write('PUT /api/state HTTP/1.1\r\nHost: '+new URL(f.url).host+'\r\nX-AI-Anode-Token: '+token+'\r\nContent-Type: application/json\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nConnection: keep-alive\r\n\r\n'+body.slice(0,20));
  await within(accepted.promise);let done=false;const closing=f.app.close().then(()=>done=true);await pause(80);
  assert.equal(done,false,'An accepted body must not be destroyed');assert.equal(f.app.read().revision,0,'Database remains usable until accepted work finishes');
  const ended=new Promise((resolve,reject)=>{socket.once('end',resolve);socket.once('error',reject);});socket.write(body.slice(20));await within(Promise.all([closing,ended]));
  assert.match(response,/HTTP\/1\.1 200/);assert.match(response,/"revision":1/);
  reopened=createApp({dataDir:f.dataDir,port:0});assert.equal(reopened.read().state.profile.name,'Synthetic accepted while open');assert.equal(reopened.read().revision,1);
 }finally{socket?.destroy();await f.app.close();await reopened?.close();}
});

test('a disconnected async request retains database access until its handler finishes',async()=>{
 const started=gate(),release=gate(),written=gate(),original=hostingModule.createHosting;let app,request;
 const dataDir=fs.mkdtempSync(path.resolve('work/graceful-shutdown-'));
 try{
  // Model the existing hosting dependency's asynchronous journal update after
  // the client disconnects. No network provider or real credential is used.
  hostingModule.createHosting=({db})=>({busy:false,async handle(route,method,body,send){
   if(route!=='/api/hosting/shutdown-test')return false;started.resolve();await release.promise;
   db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?)').run('{"syntheticShutdownJournal":"completed"}');written.resolve();send(200,{ok:true});return true;
  }});
  app=createApp({dataDir,port:0,sessionToken:token});hostingModule.createHosting=original;const url=await app.start();
  request=http.request(url+'/api/hosting/shutdown-test',{method:'POST',headers});request.on('error',()=>{});request.end('{}');await within(started.promise);
  request.destroy();await pause(40);let closed=false;const closing=app.close().then(()=>closed=true);await pause(80);
  assert.equal(closed,false,'A disconnected socket does not release unfinished handler work');assert.doesNotThrow(()=>app.db.prepare('SELECT 1').get());
  release.resolve();await within(Promise.all([written.promise,closing]));
  const reopened=createApp({dataDir,port:0});try{assert.equal(JSON.parse(reopened.db.prepare('SELECT json FROM settings WHERE id=1').get().json).syntheticShutdownJournal,'completed');}finally{await reopened.close();}
 }finally{hostingModule.createHosting=original;request?.destroy();release.resolve();await app?.close();}
});

test('pipelined requests drain independently and closing rejects new requests without losing accepted work',async()=>{
 const started=gate(),release=gate(),original=hostingModule.createHosting;let app,socket;
 try{
  hostingModule.createHosting=()=>({busy:false,async handle(route,method,body,send){if(route!=='/api/hosting/shutdown-pipeline')return false;started.resolve();await release.promise;send(200,{accepted:'first'});return true;}});
  app=createApp({dataDir:fs.mkdtempSync(path.resolve('work/graceful-shutdown-')),port:0,sessionToken:token});hostingModule.createHosting=original;const url=await app.start();socket=await socketAt(url);
  let response='';socket.setEncoding('utf8');socket.on('data',chunk=>response+=chunk);const ended=new Promise((resolve,reject)=>{socket.once('end',resolve);socket.once('error',reject);});
  socket.write('POST /api/hosting/shutdown-pipeline HTTP/1.1\r\nHost: '+new URL(url).host+'\r\nX-AI-Anode-Token: '+token+'\r\nContent-Length: 2\r\n\r\n{}');await within(started.promise);
  let closed=false;const closing=app.close().then(()=>closed=true);
  socket.write('GET /app-identity HTTP/1.1\r\nHost: '+new URL(url).host+'\r\n\r\n');await pause(60);assert.equal(closed,false);
  release.resolve();await within(Promise.all([closing,ended]));assert.match(response,/HTTP\/1\.1 200/);assert.match(response,/"accepted":"first"/);assert.match(response,/HTTP\/1\.1 503/);
 }finally{hostingModule.createHosting=original;release.resolve();socket?.destroy();await app?.close();}
});
