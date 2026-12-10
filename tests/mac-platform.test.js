'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {browserCandidates,openAppBrowser,probeAIAnode}=require('../app/platform');
const url='http://127.0.0.1:38474',dataDir='/Users/Test Inspector/AIanode';

test('macOS finds system and user Chrome/Edge and honors only its independent browser override',()=>{
 const names=['/custom/Chrome','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Users/Test Inspector/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Users/Test Inspector/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'];
 assert.deepEqual(browserCandidates({platform:'darwin',env:{AI_ANODE_BROWSER:names[0],HOMEKANBAN_BROWSER:'/original/Chrome',SOLOINSPECT_BROWSER:'/legacy/Chrome'},home:'/Users/Test Inspector',exists:p=>names.includes(p)||p.includes('/original/')||p.includes('/legacy/')}),names);
});
test('browser detection excludes missing paths and retains Windows Edge/Chrome path handling',()=>{
 const candidates=browserCandidates({platform:'win32',env:{AI_ANODE_BROWSER:'missing',PROGRAMFILES:'D:\\Programs','PROGRAMFILES(X86)':'D:\\Programs x86'},exists:p=>p!=='missing'});
 assert.deepEqual(candidates,['D:\\Programs x86\\Microsoft\\Edge\\Application\\msedge.exe','D:\\Programs\\Microsoft\\Edge\\Application\\msedge.exe','D:\\Programs\\Google\\Chrome\\Application\\chrome.exe']);
});
test('PDF and desktop launch share browser discovery',()=>{
 assert.equal(require('../app/pdf-export').browserCandidates,browserCandidates);
});
function recorder(){const calls=[];return {calls,launch(command,args,options){const child=new EventEmitter();child.unref=()=>{child.unreferenced=true;};calls.push({command,args,options,child});return child;}};}
test('Mac Chrome launch uses independent profile and preserves spaces without a shell',()=>{
 const r=recorder(),browser='/Users/Test Inspector/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
 openAppBrowser(url,{dataDir,platform:'darwin',env:{AI_ANODE_BROWSER:browser},exists:p=>p===browser,launch:r.launch});
 assert.equal(r.calls.length,1);assert.equal(r.calls[0].command,browser);
 assert.deepEqual(r.calls[0].args,['--user-data-dir='+dataDir+'/browser-profile','--no-first-run','--app='+url]);
 assert.equal(r.calls[0].options.shell,undefined);assert.equal(r.calls[0].child.unreferenced,true);
});
test('missing browser fails clearly without launching a shared default-browser profile',()=>{
 const r=recorder();let errors=0;
 openAppBrowser(url,{dataDir,platform:'darwin',env:{},exists:()=>false,launch:r.launch,onError:()=>errors++});
 assert.equal(errors,1);assert.equal(r.calls.length,0);
});
test('an installed but unlaunchable browser reports one error instead of opening another app profile',()=>{
 const r=recorder();let errors=0;
 openAppBrowser(url,{dataDir,platform:'darwin',env:{AI_ANODE_BROWSER:'/broken'},exists:p=>p==='/broken',launch:r.launch,onError:()=>errors++});
 r.calls[0].child.emit('error',new Error('EACCES'));r.calls[0].child.emit('exit',1);
 assert.equal(errors,1);assert.equal(r.calls.length,1);
});
test('an unsuccessful browser exit reports one failure and a successful handoff remains quiet',()=>{
 const options={dataDir,platform:'darwin',env:{AI_ANODE_BROWSER:'/browser'},exists:p=>p==='/browser'};
 let errors=0;const r=recorder();openAppBrowser(url,{...options,launch:r.launch,onError:()=>errors++});r.calls[0].child.emit('exit',1);assert.equal(errors,1);
 const s=recorder();openAppBrowser(url,{...options,launch:s.launch,onError:()=>errors++});s.calls[0].child.emit('exit',0);assert.equal(errors,1);
});
async function withServer(handler,callback){
 const server=require('node:http').createServer(handler);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{await callback(server.address().port);}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
test('desktop probe accepts only AI Anode app-identity rather than HomeKanBan headers or title',async()=>{
 await withServer((req,res)=>{assert.equal(req.url,'/app-identity');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({appId:'ai-anode'}));},async port=>assert.equal(await probeAIAnode(port),'ai-anode'));
 await withServer((req,res)=>{res.writeHead(200,{'X-HomeKanban-App':'HomeKanban'});res.end('<title>HomeKanban · Home Inspection Reports</title><meta name="solo-token" content="'+'a'.repeat(64)+'">');},async port=>assert.equal(await probeAIAnode(port),'occupied'));
 await withServer((req,res)=>res.end(JSON.stringify({appId:'homekanban'})),async port=>assert.equal(await probeAIAnode(port),'occupied'));
});
test('desktop probe rejects unrelated or nonresponsive listeners',async()=>{
 await withServer((req,res)=>res.end('<title>Some other service</title>'),async port=>assert.equal(await probeAIAnode(port),'occupied'));
 await withServer(()=>{},async port=>assert.equal(await probeAIAnode(port,{timeout:50}),'occupied'));
});
test('desktop startup reports port conflict before creating an independent workspace',async()=>{
 const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
 const root=fs.mkdtempSync(path.resolve('work/ai-anode-startup-')),data=path.join(root,'not-created');
 try{
  await withServer((req,res)=>res.end('Unrelated application'),async port=>{
   const child=spawn(process.execPath,[require.resolve('../app/server'),'--no-open'],{env:{...process.env,AI_ANODE_DATA:data,AI_ANODE_PORT:String(port)},stdio:['ignore','pipe','pipe']});
   let output='',timedOut=false;child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
   const timer=setTimeout(()=>{timedOut=true;child.kill('SIGTERM');},7000);
   try{const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});assert.equal(timedOut,false,output);assert.equal(code,1,output);assert.match(output,/occupied by (?:another application|a different service)/);assert.equal(fs.existsSync(data),false);}finally{clearTimeout(timer);}
  });
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
