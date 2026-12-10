'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomBytes}=require('node:crypto');
const {createSecretProtector}=require('../app/secure-storage');

// This is a command-boundary mock, not an assertion that macOS Keychain ran here.
function keychainFixture({initial=null,deny=false,race=false}={}){
 const calls=[];let master=initial;
 function run(command,args,options){
  calls.push({command,args:[...args],input:options.input});assert.equal(command,'/usr/bin/security');
  assert.equal(options.shell,undefined);assert.equal(options.encoding,'utf8');
  if(deny)return {status:128,stderr:'diagnostic containing a secret that must never reach the UI'};
  if(args[0]==='find-generic-password')return master?{status:0,stdout:master+'\n'}:{status:44,stdout:'',stderr:'item not found'};
  assert.deepEqual(args,['-i','-q']);
  assert.equal(options.input.charCodeAt(options.input.length-1),10);assert.equal(options.input.split('\n').length,2);assert.ok(!options.input.includes('\\n'));
  assert.match(options.input,/^add-generic-password -s com\.inspekhome\.AIAnode\.local-secrets -a encryption-key-v1 -l AIAnode-local-encryption-key -w [a-f0-9]{64}\n$/);
  assert.ok(!options.input.includes('-U'));assert.ok(!options.input.includes('-A'));assert.ok(options.input.length<4096);
  if(race){master=randomBytes(32).toString('hex');return {status:45};}
  master=options.input.match(/-w ([a-f0-9]{64})/)[1];return {status:0};
 }
 return {calls,run,get master(){return master;},set master(value){master=value;}};
}
test('Mac encrypted API key roundtrips across process instances without writing the API key to a command',()=>{
 const f=keychainFixture(),secret='artificial-only-key-with-"quotes"\\and\ncommands; $(echo nope)';
 const protect=createSecretProtector({platform:'darwin',run:f.run});const encrypted=protect(secret);
 assert.ok(encrypted.startsWith('ai-anode-keychain-v1:'));assert.ok(!encrypted.includes(secret));
 assert.equal(createSecretProtector({platform:'darwin',run:f.run})(encrypted,true),secret);
 assert.equal(f.calls.filter(c=>c.args[0]==='-i').length,1);
 for(const call of f.calls){assert.ok(!JSON.stringify(call.args).includes(secret));assert.ok(!String(call.input).includes(secret));}
 assert.ok(f.calls.every(c=>!c.args.includes(f.master)));
});
test('AI, voice and hosting keys remain separate ciphertexts under a persistent Keychain master',()=>{
 const f=keychainFixture(),protect=createSecretProtector({platform:'darwin',run:f.run});
 const secrets=['synthetic-ai-key','synthetic-voice-key','b'.repeat(64)],encrypted=secrets.map(s=>protect(s));
 assert.equal(new Set(encrypted).size,3);assert.deepEqual(encrypted.map(e=>protect(e,true)),secrets);
 assert.equal(f.calls.filter(c=>c.args[0]==='-i').length,1);
 assert.notEqual(protect(secrets[0]),encrypted[0]);
});
test('an existing Mac master is used without an update command',()=>{
 const f=keychainFixture({initial:'01'.repeat(32)}),protect=createSecretProtector({platform:'darwin',run:f.run});
 assert.equal(protect(protect('synthetic-key'),true),'synthetic-key');assert.ok(f.calls.every(c=>c.args[0]==='find-generic-password'));
});
test('simultaneous first use adopts the persisted winning master instead of overwriting it',()=>{
 const f=keychainFixture({race:true}),protect=createSecretProtector({platform:'darwin',run:f.run});
 const encrypted=protect('synthetic-racing-key');assert.equal(protect(encrypted,true),'synthetic-racing-key');
});
test('Keychain denial exposes no child-process output and never creates another key',()=>{
 const f=keychainFixture({deny:true}),protect=createSecretProtector({platform:'darwin',run:f.run});
 assert.throws(()=>protect('synthetic-key'),error=>error.status===400&&/access was denied/.test(error.message)&&!error.message.includes('diagnostic'));
 assert.equal(f.calls.length,1);
});
test('Keychain execution failures and timeouts expose only fixed errors',()=>{
 const thrown=createSecretProtector({platform:'darwin',run:()=>{throw new Error('sensitive child process diagnostic');}});
 assert.throws(()=>thrown('synthetic-key'),error=>error.status===400&&!error.message.includes('sensitive'));
 const timed=createSecretProtector({platform:'darwin',run:()=>({status:null,signal:'SIGTERM',error:new Error('sensitive timeout diagnostic')})});
 assert.throws(()=>timed('synthetic-key'),error=>error.status===400&&/did not complete/.test(error.message)&&!error.message.includes('sensitive'));
});
test('failed Keychain write does not return ciphertext or expose stderr',()=>{
 let count=0;const protect=createSecretProtector({platform:'darwin',run:()=>++count===1?{status:44}:{status:1,stderr:'secret output'}});
 assert.throws(()=>protect('synthetic-key'),error=>/could not save/.test(error.message)&&!error.message.includes('secret output'));assert.equal(count,2);
});
test('Keychain writes must be read back before ciphertext can be stored',()=>{
 let count=0;const protect=createSecretProtector({platform:'darwin',run:()=>({status:++count===2?0:44})});
 assert.throws(()=>protect('synthetic-key'),/could not verify/);assert.equal(count,3);
});
test('missing Keychain entry during decryption never creates a replacement',()=>{
 const f=keychainFixture(),protect=createSecretProtector({platform:'darwin',run:f.run}),encrypted=protect('synthetic-key');f.master=null;f.calls.length=0;
 assert.throws(()=>protect(encrypted,true),/entry is missing/);assert.equal(f.calls.length,1);assert.equal(f.calls[0].args[0],'find-generic-password');
});
test('modified ciphertext and a different valid master are rejected by authentication',()=>{
 const f=keychainFixture(),protect=createSecretProtector({platform:'darwin',run:f.run}),encrypted=protect('synthetic-sensitive-key');
 const parts=encrypted.split(':');parts[2]=(parts[2][0]==='0'?'1':'0')+parts[2].slice(1);
 assert.throws(()=>protect(parts.join(':'),true),/could not be decrypted/);
 f.master=randomBytes(32).toString('hex');assert.throws(()=>protect(encrypted,true),/could not be decrypted/);
});
test('foreign or malformed stored keys are rejected before consulting Keychain',()=>{
 const f=keychainFixture(),protect=createSecretProtector({platform:'darwin',run:f.run});
 assert.throws(()=>protect('old-windows-dpapi-value',true),/different system/);
 assert.throws(()=>protect('ai-anode-keychain-v1:bad',true),/invalid/);assert.equal(f.calls.length,0);
});
test('Windows protector retains DPAPI, uses stdin and does not invoke Keychain',()=>{
 const calls=[],protect=createSecretProtector({platform:'win32',run:(command,args,options)=>{calls.push({command,args,options});return {status:0,stdout:args[3].includes('Unprotect')?'synthetic-windows-key':'opaque-dpapi-bytes'};}});
 assert.equal(protect('synthetic-windows-key'),'opaque-dpapi-bytes');assert.equal(protect('opaque-dpapi-bytes',true),'synthetic-windows-key');
 assert.ok(calls.every(c=>c.command==='powershell.exe'));assert.equal(calls[0].options.input,'synthetic-windows-key');assert.ok(!calls[0].args.join(' ').includes('synthetic-windows-key'));
});
test('unsupported systems fail closed without storing the secret',()=>{
 const protect=createSecretProtector({platform:'linux',run:()=>assert.fail('No OS credential process should run')});assert.throws(()=>protect('synthetic-key'),/requires Windows or macOS/);
});


test('AI Anode never reuses HomeKanBan encrypted credentials or queries its Keychain service',()=>{
 const f=keychainFixture(),protect=createSecretProtector({platform:'darwin',run:f.run});
 assert.throws(()=>protect('homekanban-keychain-v1:synthetic-old-envelope',true),/different system/);
 assert.equal(f.calls.length,0);
});
