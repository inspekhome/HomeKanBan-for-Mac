'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {browserCandidates,openAppBrowser,probeHomeKanban}=require('../app/platform');

test('macOS finds system and user Chrome/Edge while preserving explicit override priority',()=>{
 const names=['/custom/Chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Users/Test Inspector/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Users/Test Inspector/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
 assert.deepEqual(browserCandidates({platform:'darwin',env:{HOMEKANBAN_BROWSER:names[0],SOLOINSPECT_BROWSER:names[0]},home:'/Users/Test Inspector',exists:p=>names.includes(p)}),names);
});
test('browser detection excludes missing paths and keeps Windows Edge/Chrome ordering',()=>{
 const candidates=browserCandidates({platform:'win32',env:{HOMEKANBAN_BROWSER:'missing',PROGRAMFILES:'D:\\Programs','PROGRAMFILES(X86)':'D:\\Programs x86'},exists:p=>p!=='missing'});
 assert.deepEqual(candidates,['D:\\Programs x86\\Microsoft\\Edge\\Application\\msedge.exe','D:\\Programs\\Microsoft\\Edge\\Application\\msedge.exe','D:\\Programs\\Google\\Chrome\\Application\\chrome.exe']);
});
test('PDF and desktop launch share the same browser discovery implementation',()=>{
 assert.equal(require('../app/pdf-export').browserCandidates,browserCandidates);
});
function recorder(){const calls=[];return {calls,launch(command,args,options){const child=new EventEmitter();child.unref=()=>{child.unreferenced=true;};calls.push({command,args,options,child});return child;}};}
test('Mac Chrome launch keeps spaces in a single executable path and does not use a shell',()=>{
 const r=recorder(),browser='/Users/Test Inspector/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',url='http://127.0.0.1:38473';
 openAppBrowser(url,{platform:'darwin',env:{HOMEKANBAN_BROWSER:browser},exists:p=>p===browser,launch:r.launch});
 assert.equal(r.calls.length,1);assert.equal(r.calls[0].command,browser);assert.deepEqual(r.calls[0].args,['--app='+url]);assert.equal(r.calls[0].options.shell,undefined);assert.equal(r.calls[0].child.unreferenced,true);
});
test('Mac without Chrome or Edge opens its default browser',()=>{
 const r=recorder();openAppBrowser('http://127.0.0.1:38473',{platform:'darwin',env:{},exists:()=>false,launch:r.launch});
 assert.equal(r.calls[0].command,'/usr/bin/open');assert.deepEqual(r.calls[0].args,['http://127.0.0.1:38473']);
});
test('an installed but unlaunchable Mac browser falls back without an unhandled process error',()=>{
 const r=recorder();let errors=0;openAppBrowser('http://127.0.0.1:38473',{platform:'darwin',env:{HOMEKANBAN_BROWSER:'/broken'},exists:p=>p==='/broken',launch:r.launch,onError:()=>errors++});
 r.calls[0].child.emit('error',new Error('EACCES'));assert.equal(r.calls[1].command,'/usr/bin/open');
 r.calls[1].child.emit('error',new Error('ENOENT'));assert.equal(errors,1);
});
test('Windows fallback retains cmd start argument separation',()=>{
 const r=recorder();openAppBrowser('http://127.0.0.1:38473',{platform:'win32',env:{},exists:()=>false,launch:r.launch});
 assert.equal(r.calls[0].command,'cmd.exe');assert.deepEqual(r.calls[0].args,['/c','start','','http://127.0.0.1:38473']);
});

test('a browser process that exits unsuccessfully falls back once, while a successful handoff does not',()=>{
 const options={platform:'darwin',env:{HOMEKANBAN_BROWSER:'/broken'},exists:p=>p==='/broken'};
 const r=recorder();openAppBrowser('http://127.0.0.1:38473',{...options,launch:r.launch});
 r.calls[0].child.emit('error',new Error('EACCES'));r.calls[0].child.emit('exit',1);assert.equal(r.calls.length,2);
 const s=recorder();openAppBrowser('http://127.0.0.1:38473',{...options,launch:s.launch});
 s.calls[0].child.emit('exit',1);assert.equal(s.calls[1].command,'/usr/bin/open');
 const t=recorder();openAppBrowser('http://127.0.0.1:38473',{...options,launch:t.launch});
 t.calls[0].child.emit('exit',0);assert.equal(t.calls.length,1);
});

async function withServer(handler,callback){
 const server=require('node:http').createServer(handler);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{await callback(server.address().port);}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
test('desktop probe identifies HomeKanban and recognizes the previous portable preview',async()=>{
 await withServer((req,res)=>{res.writeHead(200,{'X-HomeKanban-App':'HomeKanban'});res.end('ready');},async port=>{
  assert.equal(await probeHomeKanban(port),'homekanban');
 });
 await withServer((req,res)=>res.end('<title>HomeKanban · Home Inspection Reports</title><meta name="solo-token" content="'+'a'.repeat(64)+'">'),async port=>{
  assert.equal(await probeHomeKanban(port),'homekanban');
 });
});
test('desktop probe rejects an unrelated listener and a nonresponsive service',async()=>{
 await withServer((req,res)=>res.end('<title>Some other service</title>'),async port=>assert.equal(await probeHomeKanban(port),'occupied'));
 await withServer(()=>{},async port=>assert.equal(await probeHomeKanban(port,{timeout:50}),'occupied'));
});
test('desktop startup reports a port conflict without creating a workspace',async()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'homekanban-startup-')),data=path.join(root,'not-created');
 try{
  await withServer((req,res)=>res.end('Unrelated application'),async port=>{
   const child=spawn(process.execPath,[require.resolve('../app/server'),'--no-open'],{env:{...process.env,HOMEKANBAN_DATA:data,HOMEKANBAN_PORT:String(port)},stdio:['ignore','pipe','pipe']});
   let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
   const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
   assert.equal(code,1,output);assert.match(output,/occupied by another application/);assert.equal(fs.existsSync(data),false);
  });
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
