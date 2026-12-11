'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'public-files.json')));
const expectedVersion=process.argv[3]||manifest.macRelease||manifest.macVersion||manifest.version+'-mac.1';
const packageRoot=path.resolve(process.argv[2]||'dist/AIAnode-Mac-AppleSilicon-v'+expectedVersion+'-Preview');
const isBundle=fs.existsSync(path.join(packageRoot,'Contents','Info.plist'));
const resourceRoot=isBundle?path.join(packageRoot,'Contents','Resources'):packageRoot;
const appRoot=path.join(resourceRoot,'app');
const runtimePath=isBundle?path.join(packageRoot,'Contents','MacOS','node'):path.join(packageRoot,'runtime','node');
const {createApp}=require(path.join(appRoot,'server.js'));
const {browserCandidates}=require(path.join(appRoot,'platform.js'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

// Build synthetic photographs with the packaged photo editor in a real, isolated
// headless browser. This exercises rendering and rotation without calling AI or
// opening any existing report, browser profile, or user workspace.
function annotatedPhotos(dataDir){
 const browser=browserCandidates()[0];assert.ok(browser,'Chrome or Edge is required for the packaged photo/PDF smoke test.');
 const fixture=path.join(dataDir,'photo-render-fixture.html');
 const editorURL=pathToFileURL(path.join(appRoot,'public','photo-editor.js')).href;
 const html=`<!doctype html><meta charset="utf-8"><title>Synthetic package photo fixture</title><pre id="result"></pre><script src="${editorURL}"></script><script>
 (async()=>{try{
  const c=document.createElement('canvas');c.width=640;c.height=400;const x=c.getContext('2d');
  x.fillStyle='#f6f0df';x.fillRect(0,0,640,400);x.fillStyle='#c8d5db';x.fillRect(40,85,560,270);
  x.fillStyle='#174560';x.font='bold 25px Arial';x.fillText('SYNTHETIC PHOTO — NOT A PROPERTY',40,48);
  x.strokeStyle='#353535';x.lineWidth=7;x.beginPath();x.moveTo(468,175);x.lineTo(452,216);x.lineTo(480,260);x.lineTo(468,314);x.stroke();
  const original=c.toDataURL('image/png');
  const marked=await PhotoEditor.annotate(original,[{x1:.2,y1:.35,x2:.75,y2:.65,label:'Component reference: synthetic panel; condition not visually verified.'}],null,[],'package-smoke-ai');
  const rotated=await PhotoEditor.turn(marked.src,1,marked.model,marked.history);
  x.fillStyle='#dbecf4';x.fillRect(0,0,640,400);x.fillStyle='#174560';x.font='bold 25px Arial';x.fillText('SYNTHETIC UNMARKED CONTEXT VIEW',35,80);x.fillRect(80,130,480,180);
  const plain=c.toDataURL('image/png');
  const result={photos:[{src:rotated.src,originalSrc:original,editModel:rotated.model,editHistory:rotated.history,caption:'Synthetic rotated photo with editable arrow — package test only.',aiAnnotation:{version:1,runId:'package-smoke-ai',status:'located',reason:'The arrow identifies a synthetic component only. No property condition was visually verified.'}},{src:plain,caption:'Synthetic unmarked context photo — no location claimed.',aiAnnotation:{version:1,runId:'package-smoke-ai',status:'unlocated',reason:'No target was located in this synthetic context view.'}}]};
  document.getElementById('result').textContent=btoa(unescape(encodeURIComponent(JSON.stringify(result))));
 }catch(error){document.getElementById('result').textContent=btoa(JSON.stringify({error:error.message}));}})();
 </script>`;
 fs.writeFileSync(fixture,html);
 const result=spawnSync(browser,['--headless','--disable-gpu','--no-first-run','--no-default-browser-check','--disable-background-networking','--allow-file-access-from-files','--user-data-dir='+path.join(dataDir,'photo-browser-profile'),'--virtual-time-budget=5000','--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:30000,maxBuffer:16*1024*1024});
 assert.equal(result.status,0,result.error?.message||result.stderr);
 const encoded=result.stdout.match(/<pre id="result">([A-Za-z0-9+/=]+)<\/pre>/)?.[1];
 assert.ok(encoded,'The packaged photo editor did not complete its synthetic rendering.');
 const parsed=JSON.parse(Buffer.from(encoded,'base64').toString('utf8'));assert.equal(parsed.error,undefined);
 const photos=parsed.photos;assert.equal(photos.length,2);assert.equal(photos[0].editModel.turns,1);
 assert.equal(photos[0].editModel.shapes[0].aiRunId,'package-smoke-ai');assert.equal(photos[0].editHistory.length,2);
 assert.notEqual(photos[0].src,photos[0].originalSrc);
 for(const [name,src] of [['synthetic-original.png',photos[0].originalSrc],['synthetic-annotated-rotated.jpg',photos[0].src],['synthetic-context.png',photos[1].src]])fs.writeFileSync(path.join(dataDir,name),Buffer.from(src.split(',')[1],'base64'));
 fs.writeFileSync(path.join(dataDir,'photo-fixture.json'),JSON.stringify(parsed,null,2));
 return photos;
}

async function main(){
 fs.mkdirSync(path.resolve('work'),{recursive:true});
 const dataDir=fs.mkdtempSync(path.resolve('work/package-smoke-'));
 const app=createApp({dataDir,port:0});
 try{
  const url=await app.start();
  const home=await (await fetch(url)).text();
  assert.ok(home.includes('v'+expectedVersion));
  assert.ok(home.includes('<title>AI Anode for Mac'));
  for(const [asset,type] of [['/branding/ai-anode-logo.svg','image/svg+xml'],['/branding/ai-anode.png','image/png'],['/favicon.ico','image/x-icon']]){const response=await fetch(url+asset);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),type);assert.ok((await response.arrayBuffer()).byteLength>1000);}
  assert.ok(!home.includes('SoloInspect'));
  assert.ok(fs.existsSync(path.join(dataDir,'ai-anode.sqlite')));
  const token=home.match(/name="ai-anode-token" content="([a-f0-9]+)"/)[1],headers={'X-AI-Anode-Token':token};
  const response=await fetch(url+'/api/state',{headers});assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.state.schema,2);
  assert.equal(data.state.templates.length,1);assert.equal(data.state.templates[0].name,'System Template');assert.equal(data.state.templates[0].sections.length,18);assert.equal(data.state.templates[0].sections.flatMap(s=>s.items).length,79);assert.ok(Object.values(data.state.profile).every(v=>v===''));assert.deepEqual(data.state.reports,[]);assert.deepEqual(data.state.templates[0].sections.map(s=>s.name),require(path.join(appRoot,'data/system-template.json')).sections.map(s=>s.name));
  assert.deepEqual(Object.keys(data.ratings),['I','NI','NP','D']);
  const script=await (await fetch(url+'/app.js')).text();assert.ok(script.includes('checklist-columns'));
  const notes=await (await fetch(url+'/notes.js')).text();assert.ok(script.includes('root.Wording=api'));
  assert.equal((notes.match(/function wordingMarkup\(/g)||[]).length,1);
  assert.ok(!home.includes('src="/wording.js"'));assert.ok(!home.includes('src="/wording-editor.js"'));assert.ok(home.includes('note-dialog'));
  for(const asset of ['/bank.js','/wording.js','/wording-editor.js'])assert.equal((await fetch(url+asset)).status,200);
  assert.equal((await fetch(url+'/api/narratives',{headers})).status,404);
  assert.ok(!fs.existsSync(path.join(appRoot,'data/narratives.json')));
  assert.equal(data.state.noteLibrary.length,11);assert.deepEqual(data.state.noteLibrary.map(({id,...note})=>note),require(path.join(appRoot,'data/fast-notes.json')));
  assert.ok(!script.includes("rating==='NT'"));
  if(!isBundle)assert.ok(fs.statSync(path.join(packageRoot,'Start-AI-Anode.command')).size>0);
  const macRuntime=fs.readFileSync(runtimePath);assert.equal(macRuntime.readUInt32LE(0),0xfeedfacf);assert.equal(macRuntime.readUInt32LE(4),0x0100000c);
  const runtime=spawnSync(runtimePath,['--version'],{encoding:'utf8',timeout:10000});assert.equal(runtime.status,0);assert.equal(runtime.stdout.trim(),'v24.19.0');
  const photos=annotatedPhotos(dataDir),t=data.state.templates[0];
  const finding={id:'package-photo-fixture',category:'Defect/Action Needed',location:'Synthetic panel',text:'SOFTWARE ACCEPTANCE TEST ONLY. The red arrow identifies an artificial line in a generated image. No property was inspected and no AI provider was contacted.',photos,aiAnnotation:{version:1,completed:true,runId:'package-smoke-ai',photoCount:2}};
  const r={id:'package-smoke',client:'Test client',address:'PACKAGE ACCEPTANCE TEST ONLY',email:'',phone:'',date:'2026-12-09',time:'',weather:'',notes:'Synthetic software verification. No real inspection data.',scope:'Synthetic package test.',notice:t.notice,status:'draft',inspector:{...data.state.profile,name:'Test inspector'},sections:structuredClone(t.sections),findings:[finding]};
  data.state.reports.push(r);
  const save=await fetch(url+'/api/state',{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({state:data.state,revision:data.revision})});assert.equal(save.status,200,await save.text());
  const saved=await (await fetch(url+'/api/state',{headers})).json(),savedFinding=saved.state.reports[0].findings[0];assert.deepEqual(savedFinding,finding);
  const html=await (await fetch(url+'/api/reports/package-smoke/html',{headers})).text();assert.ok(html.includes(savedFinding.photos[0].src),'HTML must use saved rendered arrow photo.');assert.ok(html.includes(savedFinding.photos[1].src),'HTML must retain the unmarked context photo.');fs.writeFileSync(path.join(dataDir,'package-annotated-report.html'),html);
  for(const photo of savedFinding.photos)assert.ok(html.includes(photo.aiAnnotation.reason),'Export must retain each saved photo explanation, including unlocated results.');
  assert.ok(html.includes('Component reference: synthetic panel; condition not visually verified.'),'Export must retain the arrow label qualification.');
  const backup=await (await fetch(url+'/api/backup',{headers})).json();assert.deepEqual(backup.state.reports[0].findings[0],finding);fs.writeFileSync(path.join(dataDir,'package-backup.json'),JSON.stringify(backup));
  const pdf=await fetch(url+'/api/reports/package-smoke/pdf',{headers});assert.equal(pdf.status,200);const bytes=Buffer.from(await pdf.arrayBuffer());assert.equal(bytes.subarray(0,5).toString(),'%PDF-');assert.match(bytes.subarray(-1024).toString(),/%%EOF\s*$/);
  const pdfPath=path.join(dataDir,'package-annotated-report.pdf');fs.writeFileSync(pdfPath,bytes);
  const renderedJPEG=Buffer.from(photos[0].src.split(',')[1],'base64');
  assert.ok(bytes.includes(renderedJPEG),'PDF must embed the exact saved rendered JPEG, including the arrow and rotation.');
  const result={package:packageRoot,packageType:isBundle?'app-bundle':'portable',expectedVersion,testHostNode:process.version,testHostPlatform:process.platform,testHostArch:process.arch,packagedNode:runtime.stdout.trim(),macHardwareAcceptance:process.platform==='darwin'&&process.arch==='arm64'?'functional-smoke-only':'pending',status:'passed',pdfBytes:bytes.length,pdf:pdfPath,workspace:dataDir,annotatedPhoto:path.join(dataDir,'synthetic-annotated-rotated.jpg'),renderedPhotoSHA256:sha(renderedJPEG),pdfContainsExactRenderedPhoto:true,photos:2,editableArrowCount:photos[0].editModel.shapes.length,rotationTurns:photos[0].editModel.turns,undoSteps:photos[0].editHistory.length,annotationExplanationsInSavedStateBackupAndHTML:true,realAIRequests:0};
  fs.writeFileSync(path.join(dataDir,'PACKAGE-SMOKE-RESULT.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await app.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
