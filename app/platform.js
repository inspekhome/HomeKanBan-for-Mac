'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');

function browserCandidates({platform=process.platform,env=process.env,home=os.homedir(),exists=fs.existsSync}={}){
 const candidates=[env.AI_ANODE_BROWSER];
 if(platform==='win32')candidates.push(
  path.win32.join(env['PROGRAMFILES(X86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),
  path.win32.join(env.PROGRAMFILES||'C:/Program Files','Microsoft/Edge/Application/msedge.exe'),
  path.win32.join(env.PROGRAMFILES||'C:/Program Files','Google/Chrome/Application/chrome.exe'));
 if(platform==='darwin')for(const directory of ['/Applications',path.posix.join(home,'Applications')])candidates.push(
  path.posix.join(directory,'Google Chrome.app/Contents/MacOS/Google Chrome'),
  path.posix.join(directory,'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'));
 return [...new Set(candidates.filter(file=>file&&exists(file)))];
}

function openAppBrowser(url,{dataDir,platform=process.platform,env=process.env,home=os.homedir(),exists=fs.existsSync,launch=spawn,onError=error=>console.error(error.message)}={}){
 const browser=browserCandidates({platform,env,home,exists})[0];
 if(!browser){const error=new Error('Install Google Chrome or Microsoft Edge to open AI Anode in its separate browser profile.');onError(error);return null;}
 const directory=dataDir||env.AI_ANODE_DATA||path.join(env.LOCALAPPDATA||home,'AIanode');
 const profile=path.resolve(directory,'browser-profile');
 let handled=false;
 const failedOnce=()=>{if(!handled){handled=true;onError(new Error('The AI Anode browser could not open. Reopen the app or open '+url+' in its dedicated browser profile.'));}};
 try{
  const child=launch(browser,[`--user-data-dir=${profile}`,'--no-first-run',`--app=${url}`],{windowsHide:true,detached:true,stdio:'ignore'});
  child.once('error',failedOnce);child.once('exit',code=>{if(typeof code==='number'&&code!==0)failedOnce();});child.unref();
  return child;
 }catch{failedOnce();return null;}
}

// Inspect only a public, exact application identity before touching any workspace.
function probeAIAnode(port,{timeout=1500}={}){
 return new Promise(resolve=>{
  let request,timer,settled=false;
  const done=result=>{if(settled)return;settled=true;clearTimeout(timer);request?.destroy();resolve(result);};
  timer=setTimeout(()=>done('occupied'),timeout);
  request=require('node:http').get({hostname:'127.0.0.1',port,path:'/app-identity',agent:false},response=>{
   if(response.statusCode!==200){response.resume();done('occupied');return;}
   let bytes=0,body='';response.setEncoding('utf8');
   response.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>4096){done('occupied');return;}body+=chunk;});
   response.once('error',()=>done('occupied'));
   response.once('end',()=>{try{done(JSON.parse(body).appId==='ai-anode'?'ai-anode':'occupied');}catch{done('occupied');}});
  });
  request.once('error',error=>done(error.code==='ECONNREFUSED'?'available':'occupied'));
 });
}
module.exports={browserCandidates,openAppBrowser,probeAIAnode};
