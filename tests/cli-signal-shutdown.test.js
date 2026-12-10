'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process');
const {createApp}=require('../app/server');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,message){for(let i=0;i<150&&!check();i++)await pause(20);assert.ok(check(),message);}
test('CLI SIGTERM drains an accepted partial save before exiting and preserves its revision',async t=>{
 fs.mkdirSync(path.resolve('work'),{recursive:true});
 const dataDir=fs.mkdtempSync(path.resolve('work/cli-signal-')),token='fa'.repeat(32);
 const reservation=net.createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const child=spawn(process.execPath,[path.resolve('app/server.js'),'--no-open'],{env:{...process.env,AI_ANODE_DATA:dataDir,AI_ANODE_PORT:String(port),AI_ANODE_SESSION_TOKEN:token},stdio:['ignore','pipe','pipe']});
 let output='',socket,exited=false,exitCode;child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk);child.once('exit',code=>{exited=true;exitCode=code;});
 t.after(()=>{socket?.destroy();if(!exited)child.kill('SIGKILL');});
 await until(()=>/AI Anode: (http:\/\/127\.0\.0\.1:\d+)/.test(output)||exited,'CLI started');assert.equal(exited,false,output);
 const url=output.match(/AI Anode: (http:\/\/127\.0\.0\.1:\d+)/)[1],saved=await(await fetch(url+'/api/state',{headers:{'X-AI-Anode-Token':token}})).json();
 saved.state.profile.name='Synthetic CLI accepted save';const body=JSON.stringify({state:saved.state,revision:saved.revision});
 socket=net.createConnection({host:'127.0.0.1',port:Number(new URL(url).port)});socket.setEncoding('utf8');let response='';socket.on('data',chunk=>response+=chunk);socket.on('error',()=>{});
 await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('error',reject);});
 socket.write('PUT /api/state HTTP/1.1\r\nHost: '+new URL(url).host+'\r\nX-AI-Anode-Token: '+token+'\r\nContent-Type: application/json\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nExpect: 100-continue\r\nConnection: keep-alive\r\n\r\n'+body.slice(0,20));
 await until(()=>response.includes('100 Continue'),'HTTP handler accepted the partial body');
 assert.equal(child.kill('SIGTERM'),true);await pause(100);assert.equal(exited,false,'SIGTERM must wait for an accepted save');
 socket.write(body.slice(20));await until(()=>exited,'CLI exited after draining save');assert.equal(exitCode,0,output);assert.match(response,/HTTP\/1\.1 200/);assert.match(response,/"revision":1/);
 const reopened=createApp({dataDir,port:0});try{assert.equal(reopened.read().revision,1);assert.equal(reopened.read().state.profile.name,'Synthetic CLI accepted save');}finally{await reopened.close();}
});
