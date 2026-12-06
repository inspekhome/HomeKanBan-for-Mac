'use strict';
const {spawnSync}=require('node:child_process');
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const SERVICE='com.inspekhome.HomeKanban.local-secrets',ACCOUNT='encryption-key-v1';
const PREFIX='homekanban-keychain-v1:';
const AAD=Buffer.from('HomeKanban local secrets v1','utf8');
function fail(message){throw Object.assign(new Error(message),{status:400});}

function createSecretProtector({platform=process.platform,run=spawnSync,random=randomBytes}={}){
 function keychain(args,input){
  try{return run('/usr/bin/security',args,{input,encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000,maxBuffer:16384,windowsHide:true});}
  catch{fail('macOS Keychain could not be accessed. Your saved settings were not changed.');}
 }
 function readMaster(){
  const result=keychain(['find-generic-password','-s',SERVICE,'-a',ACCOUNT,'-w']);
  if(result.error||result.signal)fail('macOS Keychain access did not complete. Unlock your login keychain and try again.');
  if(result.status===44)return null; // errSecItemNotFound (-25300), as a process exit status.
  if(result.status!==0)fail('macOS Keychain access was denied or unavailable. Unlock your login keychain and try again.');
  const hex=String(result.stdout||'').trim();
  if(!/^[a-f0-9]{64}$/.test(hex))fail('The HomeKanban keychain entry is invalid. Your saved settings were not changed.');
  return Buffer.from(hex,'hex');
 }
 function master(create){
  const existing=readMaster();if(existing)return existing;
  if(!create)fail('The HomeKanban keychain entry is missing on this Mac. Re-enter your API or publishing key.');
  const key=random(32),hex=key.toString('hex');
  // security -i consumes commands from stdin, without a shell or a command-line secret.
  // Every token is constant or generated hexadecimal; no user text is interpreted.
  // Do not use -U: an existing master key must never be overwritten, including a race.
  let result;
  try{result=keychain(['-i','-q'],`add-generic-password -s ${SERVICE} -a ${ACCOUNT} -l HomeKanban-local-encryption-key -w ${hex}\n`);}
  finally{key.fill(0);}
  if(result.error||result.signal||![0,45].includes(result.status))fail('HomeKanban could not save its encryption key in macOS Keychain. Your saved settings were not changed.');
  // Read back the persisted value (or the winner of a simultaneous first launch).
  const saved=readMaster();if(!saved)fail('HomeKanban could not verify its macOS Keychain entry. Your saved settings were not changed.');
  return saved;
 }
 return function protectSecret(value,decrypt=false){
  if(typeof value!=='string')fail('Invalid secret value.');
  if(platform==='win32'){
   const script=`$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $v=[Console]::In.ReadToEnd(); ${decrypt?"$b=[Convert]::FromBase64String($v); $o=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Text.Encoding]::UTF8.GetString($o))":"$b=[Text.Encoding]::UTF8.GetBytes($v); $o=[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($o))"}`;
   let result;try{result=run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{input:value,encoding:'utf8',windowsHide:true,timeout:15000});}catch{fail('Windows key encryption or decryption failed. The key was not saved.');}
   if(result.error||result.signal||result.status!==0)fail('Windows key encryption or decryption failed. The key was not saved.');return result.stdout.trim();
  }
  if(platform!=='darwin')fail('Secure key storage requires Windows or macOS. The app can be used without an API key.');
  if(decrypt&&!value.startsWith(PREFIX))fail('This saved key belongs to a different system. Re-enter your API or publishing key on this Mac.');
  let parts;
  if(decrypt){
   parts=value.slice(PREFIX.length).split(':');
   if(parts.length!==3||!/^[a-f0-9]{24}$/.test(parts[0])||!/^[a-f0-9]{32}$/.test(parts[1])||!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(parts[2]))fail('This saved key is invalid. Re-enter your API or publishing key.');
  }
  const key=master(!decrypt);
  try{
   if(decrypt){
    const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(parts[0],'hex'));decipher.setAAD(AAD);decipher.setAuthTag(Buffer.from(parts[1],'hex'));
    return Buffer.concat([decipher.update(Buffer.from(parts[2],'base64')),decipher.final()]).toString('utf8');
   }
   const iv=random(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(AAD);
   const encrypted=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
   return PREFIX+iv.toString('hex')+':'+cipher.getAuthTag().toString('hex')+':'+encrypted.toString('base64');
  }catch{fail('This saved key could not be decrypted on this Mac. Re-enter your API or publishing key.');}
  finally{key.fill(0);}
 };
}
module.exports={createSecretProtector,protectSecret:createSecretProtector()};
