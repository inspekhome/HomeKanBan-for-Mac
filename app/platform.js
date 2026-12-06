'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');

function browserCandidates({platform=process.platform,env=process.env,home=os.homedir(),exists=fs.existsSync}={}){
 const candidates=[env.HOMEKANBAN_BROWSER,env.SOLOINSPECT_BROWSER];
 if(platform==='win32')candidates.push(
  path.win32.join(env['PROGRAMFILES(X86)']||'C:/Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),
  path.win32.join(env.PROGRAMFILES||'C:/Program Files','Microsoft/Edge/Application/msedge.exe'),
  path.win32.join(env.PROGRAMFILES||'C:/Program Files','Google/Chrome/Application/chrome.exe'));
 if(platform==='darwin')for(const directory of ['/Applications',path.posix.join(home,'Applications')])candidates.push(
  path.posix.join(directory,'Google Chrome.app/Contents/MacOS/Google Chrome'),
  path.posix.join(directory,'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'));
 return [...new Set(candidates.filter(file=>file&&exists(file)))];
}

function openAppBrowser(url,{platform=process.platform,env=process.env,home=os.homedir(),exists=fs.existsSync,launch=spawn,onError=()=>console.error('The browser could not open. Open '+url+' in your browser.')}={}){
 const fallback=()=>{
  const command=platform==='darwin'?'/usr/bin/open':platform==='win32'?'cmd.exe':null;
  if(!command){onError();return;}
  start(command,platform==='win32'?['/c','start','',url]:[url],onError);
 };
 function start(command,args,failed){
  let handled=false;const failedOnce=()=>{if(!handled){handled=true;failed();}};
  try{const child=launch(command,args,{windowsHide:true,detached:true,stdio:'ignore'});child.once('error',failedOnce);child.once('exit',code=>{if(typeof code==='number'&&code!==0)failedOnce();});child.unref();}
  catch{failedOnce();}
 }
 const browser=browserCandidates({platform,env,home,exists})[0];
 if(browser)start(browser,[`--app=${url}`],fallback);else fallback();
}

// A listener on the port may belong to another application. Inspect only the
// public landing page, without opening or migrating a workspace first.
function probeHomeKanban(port,{timeout=1500}={}){
 return new Promise(resolve=>{
  let request,timer,settled=false;
  const done=result=>{if(settled)return;settled=true;clearTimeout(timer);request?.destroy();resolve(result);};
  timer=setTimeout(()=>done('occupied'),timeout);
  request=require('node:http').get({hostname:'127.0.0.1',port,path:'/',agent:false},response=>{
   if(response.statusCode!==200){response.resume();done('occupied');return;}
   if(response.headers['x-homekanban-app']==='HomeKanban'){response.resume();done('homekanban');return;}
   let bytes=0,body='';response.setEncoding('utf8');
   response.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>32768){done('occupied');return;}body+=chunk;});
   response.once('error',()=>done('occupied'));
   response.once('end',()=>{
    // Compatibility with an already running v0.18.99 portable preview.
    const legacy=/<title>HomeKanban\s*·\s*Home Inspection Reports<\/title>/.test(body)&&/<meta name="solo-token" content="[a-f0-9]{64}">/.test(body);
    done(legacy?'homekanban':'occupied');
   });
  });
  request.once('error',error=>done(error.code==='ECONNREFUSED'?'available':'occupied'));
 });
}
module.exports={browserCandidates,openAppBrowser,probeHomeKanban};
