'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app/public/report-ai.js'),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
function fixture(){return {id:'report',status:'final',findings:[{id:'roof-note',text:'Roof gutter has visible debris.',photos:[{src:'roof-a',caption:'A'},{src:'roof-b',caption:'B'}]},{id:'chimney-note',text:'Chimney cap has visible rust.',photos:[{src:'chimney',caption:'C'}]}]};}
function setup({r=fixture(),handler}={}){
 const state={reports:[r]},calls=[],messages=[],host={innerHTML:'',hidden:true},live={textContent:''},main={inert:false},button={disabled:false,innerHTML:'idle-ai-icon',classList:{toggle(){}},attributes:{},setAttribute(k,v){this.attributes[k]=v;}},listeners={};let count=0,previews=0,saveError=null,saveCount=0,disk=copy(state);
 const context=vm.createContext({state,route:'editor',report:()=>r,noteEditor:null,AbortController,TextEncoder,structuredClone,clone:structuredClone,uid:()=>`run-${++count}`,e:s=>String(s),$:selector=>selector==='#report-ai-status'?host:selector==='#report-ai-progress'?live:selector==='#main'?main:selector==='[data-action="report-ai"]'?button:null,toast:message=>messages.push(message),document:{addEventListener:(name,fn)=>listeners[name]=fn},window:{addEventListener(){}},PhotoEditor:{...require('../app/public/photo-editor'),async annotate(src,arrows,previous,history,runId){const before=previous?copy(previous):{src,turns:0,shapes:[]},model=copy(before);for(const arrow of arrows)model.shapes.push({type:'arrow',...arrow,aiRunId:runId});return {src:'annotated:'+src,model,history:[...history,before]};}},api:async(url,method,body,options)=>{if(url==='/api/settings')return {hasKey:true,model:'synthetic-model',aiAnnotation:'note-guided-v1'};calls.push(copy(body));if(handler)return handler(body,options,calls.length);return located(body);},commitWorkspaceEdit:async apply=>{if(saveError)throw saveError;const next=structuredClone(state);apply(next);disk=copy(next);saveCount++;apply(state);}});
 vm.runInContext(fs.readFileSync(require.resolve('../app/public/notes.js'),'utf8').split('// A note is edited as a local draft')[0],context);vm.runInContext(source,context);const api=vm.runInContext('ReportAI',context);api.onPreview=()=>previews++;
 return {api,r,state,calls,context,host,live,main,button,listeners,messages,get previews(){return previews;},get saveCount(){return saveCount;},get disk(){return disk;},set saveError(error){saveError=error;}};
}
const located=body=>({photos:body.photos.map(p=>({id:p.id,status:'located',reason:'Located.',arrows:[{x1:.1,y1:.2,x2:.7,y2:.8,label:'Visible target'}]}))});
function gate(){let release;const promise=new Promise(resolve=>release=resolve);return {promise,release};}

test('batch annotations retain per-photo reason and labels in saved state and retryable backup',async()=>{
 const reason='The toilet is shown, but looseness is reported in the Note and is not visually verified.',label='Component reference: toilet; not visually verified.';
 const t=setup({handler:body=>({photos:body.photos.map((p,i)=>({id:p.id,status:i?'unlocated':'located',reason:i?'The target is not visible.':reason,arrows:i?[]:[{x1:.1,y1:.2,x2:.7,y2:.8,label}]}))})});
 t.saveError=Error('Synthetic unavailable disk');await t.api.start();
 const backup=t.api.backupState(),pending=backup.reports[0].findings[0];
 assert.equal(pending.photos[0].aiAnnotation.reason,reason);assert.equal(pending.photos[0].editModel.shapes[0].label,label);assert.equal(pending.photos[1].aiAnnotation.reason,'The target is not visible.');
 t.saveError=null;await t.api.save();assert.deepEqual(t.disk.reports[0].findings[0].photos,pending.photos);
 assert.equal(t.disk.reports[0].findings[0].text,'Roof gutter has visible debris.');assert.equal(t.disk.reports[0].findings[0].photos[0].caption,'A');
});
async function until(condition){for(let i=0;i<100&&!condition();i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(condition(),'Condition became true');}

test('one report click isolates per-Note evidence and automatically persists the complete batch once',async()=>{
 const wait=gate(),t=setup({handler:async(body,options,n)=>{if(n===2)await wait.promise;return located(body);}}),before=copy(t.state),task=t.api.start();
 await until(()=>t.calls.length===2);
 assert.deepEqual(t.state,before);assert.deepEqual(t.disk,before);assert.equal(t.api.pendingCount,1);assert.equal(t.saveCount,0);assert.equal(t.api.isBusy('report'),true);assert.equal(t.api.isBusy('other'),false);
 assert.equal(t.api.finding(t.r.findings[0]).photos[0].src,'annotated:roof-a');assert.equal(t.host.hidden,true);assert.match(t.live.textContent,/Note 2 of 2/);assert.equal(t.button.attributes['aria-busy'],'true');
 await t.api.start();assert.equal(t.calls.length,2,'busy pass cannot resend');wait.release();await task;
 assert.deepEqual(t.calls.map(c=>[c.text,c.photos.map(p=>p.src)]),[['Roof gutter has visible debris.',['roof-a','roof-b']],['Chimney cap has visible rust.',['chimney']]]);
 assert.equal(t.saveCount,1);assert.equal(t.api.pendingCount,0);assert.equal(t.api.anyPending,false);assert.equal(t.api.hasPending('report'),false);assert.equal(t.api.busy,false);assert.equal(t.api.isBusy('report'),false);
 assert.equal(t.r.findings[0].photos[0].originalSrc,'roof-a');assert.equal(t.r.findings[1].photos[0].src,'annotated:chimney');assert.equal(t.r.status,'draft');assert.deepEqual(t.disk,t.state);assert.equal(t.host.hidden,true);assert.match(t.live.textContent,/2 notes saved/);
 await t.api.start();assert.equal(t.calls.length,2,'saved completed passes never resend');assert.equal(t.saveCount,1);assert.equal(t.host.hidden,true);assert.match(t.messages.at(-1),/already been processed/);
});

test('unlocated photos get no arrow and save their completed pass without repeated calls',async()=>{
 const t=setup({handler:body=>({photos:body.photos.map(p=>({id:p.id,status:'unlocated',reason:'Cannot confidently locate.',arrows:[]}))})}),photos=copy(t.r.findings.map(f=>f.photos));await t.api.start();
 assert.deepEqual(copy(t.r.findings.map(f=>f.photos.map(({aiAnnotation,...photo})=>photo))),photos);for(const f of t.r.findings)for(const p of f.photos){assert.equal(p.aiAnnotation.reason,'Cannot confidently locate.');assert.equal(p.aiAnnotation.status,'unlocated');}assert.equal(t.r.findings[0].aiAnnotation.completed,true);assert.match(t.live.textContent,/3 without a confident location/);assert.equal(t.host.hidden,true);assert.equal(t.saveCount,1);
 await t.api.start();assert.equal(t.calls.length,2);
});

test('automatic saving preserves original evidence, manual marks, rotation, and shared Undo history',async()=>{
 const r=fixture(),photo=r.findings[0].photos[0];photo.editModel={src:'camera-source',turns:1,shapes:[{type:'line',x1:2,y1:4,x2:5,y2:8,color:'blue'}]};photo.editHistory=[{turns:0,shapes:[]}];r.findings[0].aiAnnotationCleared=true;
 const t=setup({r});await t.api.start();const saved=r.findings[0].photos[0];
 assert.equal(saved.originalSrc,'camera-source');assert.equal(saved.editModel.src,'camera-source');assert.equal(saved.editModel.turns,1);assert.deepEqual(copy(saved.editModel.shapes[0]),photo.editModel.shapes[0]);assert.equal(saved.editModel.shapes.length,2);
 assert.equal(saved.editHistory.length,2);assert.deepEqual(copy(saved.editHistory[0]),{turns:0,shapes:[]});assert.deepEqual(copy(saved.editHistory[1]),{turns:1,shapes:photo.editModel.shapes});assert.equal(t.api.anyPending,false);
});

test('a bad photo leaves its whole Note unchanged while automatically saving earlier completed Notes',async()=>{
 const t=setup({handler:(body,options,n)=>n===2?{photos:[{id:'incorrect-id',status:'located',reason:'Bad identity.',arrows:[]}]}:located(body)});await t.api.start();
 assert.equal(t.api.pendingCount,0);assert.equal(t.r.findings[0].photos[0].src,'annotated:roof-a');assert.equal(t.r.findings[1].photos[0].src,'chimney');assert.match(t.host.innerHTML,/invalid suggestions/);assert.match(t.host.innerHTML,/1 notes saved/);assert.equal(t.saveCount,1);
 const second=setup({handler:(body,options,n)=>n===1?{photos:[]}:located(body)});await second.api.start();assert.equal(second.api.pendingCount,0);assert.equal(second.r.findings[0].photos[0].src,'roof-a');assert.equal(second.saveCount,0);
});

test('cancellation saves completed Notes and discards the incomplete Note',async()=>{
 const wait=gate(),t=setup({handler:async(body,options,n)=>{if(n===2)await wait.promise;return located(body);}}),task=t.api.start();
 await until(()=>t.calls.length===2);assert.equal(t.api.pendingCount,1);t.api.cancel();wait.release();await task;
 assert.equal(t.api.busy,false);assert.equal(t.api.pendingCount,0);assert.equal(t.r.findings[0].photos[0].src,'annotated:roof-a');assert.equal(t.r.findings[1].photos[0].src,'chimney');assert.equal(t.saveCount,1);assert.match(t.live.textContent,/stopped/);assert.equal(t.host.hidden,true);
});

test('a Note edited while processing cannot receive stale results',async()=>{
 const wait=gate(),t=setup({handler:async(body,options,n)=>{if(n===1)await wait.promise;return located(body);}}),task=t.api.start();
 await until(()=>t.calls.length===1);t.r.findings[0].text='User replacement text.';wait.release();await task;
 assert.equal(t.r.findings[0].text,'User replacement text.');assert.equal(t.r.findings[0].photos[0].src,'roof-a');assert.equal(t.r.findings[1].photos[0].src,'annotated:chimney');assert.equal(t.api.anyPending,false);
 assert.equal(t.calls.filter(c=>c.text==='Roof gutter has visible debris.').length,1,'remaining stale photos are not sent');
});

test('failed automatic save keeps isolated drafts and retries storage without new provider calls',async()=>{
 const t=setup(),before=copy(t.state);t.saveError=Error('Disk full');await t.api.start();
 assert.deepEqual(t.state,before);assert.deepEqual(t.disk,before);assert.equal(t.api.pendingCount,2);assert.equal(t.api.busy,false);assert.equal(t.main.inert,false);assert.match(t.host.innerHTML,/Could not automatically save/);assert.match(t.host.innerHTML,/Retry save/);
 t.saveError=null;await t.api.start();assert.equal(t.api.pendingCount,0);assert.equal(t.saveCount,1);assert.equal(t.calls.length,2);assert.equal(t.r.findings[0].photos[0].src,'annotated:roof-a');assert.equal(t.host.hidden,true);
});

test('opening a Note mid-pass preserves its draft and exposes a recoverable deferred save',async()=>{
 const wait=gate(),t=setup({handler:async(body,options,n)=>{if(n===2)await wait.promise;return located(body);}}),task=t.api.start();
 await until(()=>t.calls.length===2);const draft=copy(t.r.findings[0]);draft.text='Unsaved user text';t.context.noteEditor={reportId:t.r.id,draft};wait.release();await task;
 assert.equal(t.saveCount,0);assert.equal(t.api.pendingCount,2);assert.equal(t.context.noteEditor.draft.text,'Unsaved user text');assert.equal(t.r.findings[0].photos[0].src,'roof-a');assert.match(t.host.innerHTML,/Finish or close/);assert.match(t.host.innerHTML,/Retry save/);
 t.context.noteEditor=null;await t.api.save();assert.equal(t.saveCount,1);assert.equal(t.api.anyPending,false);
});

test('open Note blocks starting and legacy completed photos are not sent',async()=>{
 const t=setup();t.context.noteEditor={reportId:t.r.id,draft:{id:'roof-note'}};await t.api.start();assert.equal(t.calls.length,0);
 t.context.noteEditor=null;t.r.findings[1].photos[0].originalSrc='retained-original';t.r.findings[1].photos[0].editModel={src:'retained-original',shapes:[]};await t.api.start();assert.equal(t.calls.length,1);assert.equal(t.saveCount,1);assert.equal(t.r.findings[1].photos[0].src,'chimney');
});

test('a caption change invalidates a pending Note before automatic save',async()=>{
 const wait=gate(),t=setup({handler:async(body,options,n)=>{if(n===2)await wait.promise;return located(body);}}),task=t.api.start();
 await until(()=>t.calls.length===2);t.r.findings[0].photos[0].caption='New caption from user';wait.release();await task;
 assert.equal(t.r.findings[0].photos[0].caption,'New caption from user');assert.equal(t.r.findings[0].photos[0].src,'roof-a');assert.equal(t.r.findings[1].photos[0].src,'annotated:chimney');assert.equal(t.api.anyPending,false);
});

test('spinner and report inert state last through atomic persistence',async()=>{
 const t=setup(),wait=gate();t.context.commitWorkspaceEdit=async apply=>{await wait.promise;apply(t.state);};const task=t.api.start();await until(()=>t.api.saving);
 assert.equal(t.main.inert,true);assert.equal(t.api.busy,true);assert.equal(t.api.isBusy('report'),true);assert.equal(t.button.disabled,true);assert.equal(t.button.attributes['aria-busy'],'true');assert.match(t.button.title,/Saving/);assert.equal(t.button.attributes['data-tooltip'],t.button.title);assert.equal(t.host.hidden,true);
 wait.release();await task;assert.equal(t.main.inert,false);assert.equal(t.api.saving,false);assert.equal(t.api.isBusy('report'),false);assert.equal(t.button.attributes['aria-busy'],'false');
});

test('leaving the report still saves already completed Notes to the captured report',async()=>{
 const wait=gate(),t=setup({handler:async(body,options,n)=>{if(n===2)await wait.promise;return located(body);}}),task=t.api.start();await until(()=>t.calls.length===2);
 const unrelated=fixture();unrelated.id='other';t.state.reports.push(unrelated);t.context.route='reports';t.context.report=()=>unrelated;wait.release();await task;
 assert.equal(t.saveCount,1);assert.equal(t.r.findings[0].photos[0].src,'annotated:roof-a');assert.equal(t.r.findings[1].photos[0].src,'chimney');assert.equal(unrelated.findings[0].photos[0].src,'roof-a');assert.equal(t.api.anyPending,false);
});

test('revalidation after waiting for the save queue rejects stale photo results',async()=>{
 const t=setup(),wait=gate(),entered=gate();t.context.commitWorkspaceEdit=async apply=>{entered.release();await wait.promise;apply(copy(t.state));apply(t.state);};const task=t.api.start();await entered.promise;
 t.r.findings[0].text='A later change';wait.release();await task;
 assert.equal(t.r.findings[0].text,'A later change');assert.equal(t.r.findings[0].photos[0].src,'roof-a');assert.equal(t.api.pendingCount,1);assert.match(t.host.innerHTML,/Note changed/);
});

test('hidden save failure returns on retry and can discard only its unsaved results',async()=>{
 const t=setup(),before=copy(t.state);t.saveError=Error('Disk full');await t.api.start();
 await t.listeners.click({target:{closest:()=>({dataset:{reportAi:'dismiss'},disabled:false})}});assert.equal(t.host.hidden,true);assert.equal(t.api.pendingCount,2);
 await t.api.start();assert.equal(t.host.hidden,false);assert.equal(t.calls.length,2);await t.listeners.click({target:{closest:()=>({dataset:{reportAi:'discard'},disabled:false})}});
 assert.equal(t.api.anyPending,false);assert.deepEqual(t.state,before);assert.equal(t.host.hidden,true);
});

test('empty reports give brief feedback without a panel or provider request',async()=>{
 const r=fixture();r.findings=[];const t=setup({r});await t.api.start();assert.equal(t.calls.length,0);assert.equal(t.saveCount,0);assert.equal(t.host.hidden,true);assert.match(t.messages.at(-1),/Add a Note/);
});

test('emergency backup preserves unsaved completed AI results without committing or resending',async()=>{
 const t=setup(),before=copy(t.state);t.saveError=Error('Disk full');await t.api.start();
 const backup=t.api.backupState();assert.equal(backup.reports[0].findings[0].photos[0].src,'annotated:roof-a');assert.equal(backup.reports[0].findings[0].aiAnnotation.completed,true);
 assert.ok(backup.reports[0].findings[0].photos[0].editHistory.length);assert.equal(backup.reports[0].status,'draft');
 assert.deepEqual(t.state,before);assert.deepEqual(t.disk,before);assert.equal(t.api.pendingCount,2);assert.equal(t.calls.length,2);
 backup.reports[0].findings[0].photos[0].src='changed copy';assert.equal(t.api.finding(t.r.findings[0]).photos[0].src,'annotated:roof-a');
 t.r.findings[0].text='Newer user text';const latest=t.api.backupState();assert.equal(latest.reports[0].findings[0].text,'Newer user text');assert.equal(latest.reports[0].findings[0].photos[0].src,'roof-a');assert.equal(latest.reports[0].findings[1].photos[0].src,'annotated:chimney');
});

test('emergency backup waits while AI processing or its atomic save is in flight',async()=>{
 const wait=gate(),saved=gate(),t=setup({handler:async body=>{await wait.promise;return located(body);}});
 t.context.commitWorkspaceEdit=async apply=>{await saved.promise;apply(t.state);};const task=t.api.start();await until(()=>t.calls.length===1);
 assert.throws(()=>t.api.backupState(),/Wait for AI/);wait.release();await until(()=>t.api.saving);assert.throws(()=>t.api.backupState(),/Wait for AI/);saved.release();await task;assert.deepEqual(t.api.backupState(),t.state);
});

test('joint roof views keep per-photo arrows and abstentions when provider results arrive reversed',async()=>{
 const r={id:'roof',status:'draft',findings:[{id:'debris',text:'Leaves and small branches have accumulated on the roof near the valley.',photos:[{src:'synthetic-wide-roof',caption:''},{src:'synthetic-close-roof',caption:''},{src:'synthetic-obscured-roof',caption:''}]}]};
 const tips={'synthetic-wide-roof':.25,'synthetic-close-roof':.75};
 const t=setup({r,handler:body=>({photos:body.photos.map(p=>p.src==='synthetic-obscured-roof'?{id:p.id,status:'unlocated',reason:'Synthetic view does not clearly show the debris.',arrows:[]}:{id:p.id,status:'located',reason:'Synthetic visible roof debris.',arrows:[{x1:.1,y1:.1,x2:tips[p.src],y2:.7,label:'Roof debris'}]}).reverse()})});
 await t.api.start();assert.equal(t.calls.length,1);assert.equal(t.calls[0].photos.length,3);
 assert.equal(r.findings[0].photos[0].editModel.shapes[0].x2,.25);assert.equal(r.findings[0].photos[1].editModel.shapes[0].x2,.75);
 assert.equal(r.findings[0].photos[2].src,'synthetic-obscured-roof');assert.equal(r.findings[0].photos[2].editModel,undefined);assert.equal(r.findings[0].aiAnnotation.photoCount,3);assert.equal(t.saveCount,1);
});

test('mixed fixtures retain identity with photo order different from narrative and reversed responses',async()=>{
 // The fake provider supplies expected targets; this tests routing, not real-model visual recognition.
 const cases=[{text:'The shower drips. The bathroom fan did not operate. The toilet is loose.',photos:['toilet','fan','shower']},{text:'The refrigerator ice maker produced no ice. The stove did not ignite.',photos:['stove','refrigerator']}];
 for(const sample of cases)for(const reverse of [false,true]){
  const names=reverse?[...sample.photos].reverse():sample.photos,tips=Object.fromEntries(sample.photos.map((name,i)=>[name,.3+i*.2]));
  const r={id:'mixed',status:'draft',findings:[{id:'mixed-note',text:sample.text,photos:names.map(src=>({src,caption:''}))}]};
  const t=setup({r,handler:body=>({photos:body.photos.map(p=>({id:p.id,status:'located',reason:'Synthetic target '+p.src,arrows:[{x1:.1,y1:.1,x2:tips[p.src],y2:.8,label:'Visible target'}]})).reverse()})});
  await t.api.start();assert.equal(t.calls.length,1);assert.equal(t.calls[0].text,sample.text);assert.deepEqual(t.calls[0].photos.map(p=>p.src),names);
  for(let i=0;i<names.length;i++)assert.equal(r.findings[0].photos[i].editModel.shapes[0].x2,tips[names[i]]);
 }
});

test('missing duplicate extra and invalid last-photo results reject the whole Note before rendering',async()=>{
 const corrupt=[rows=>rows.slice(0,1),rows=>[rows[0],copy(rows[0])],rows=>[...rows,{...copy(rows[0]),id:'unexpected'}],rows=>[rows[0],{...rows[1],id:'unexpected'}],rows=>[rows[0],{...rows[1],arrows:[{x1:.1,y1:.1,x2:1.5,y2:.8}]}]];
 for(const change of corrupt){
  const r=fixture();r.findings.splice(1);const before=copy(r),t=setup({r,handler:body=>({photos:change(located(body).photos)})});let renders=0;
  const render=t.context.PhotoEditor.annotate;t.context.PhotoEditor.annotate=async(...args)=>{renders++;return render(...args);};
  await t.api.start();assert.deepEqual(r,before);assert.equal(t.saveCount,0);assert.equal(t.calls.length,1);assert.equal(renders,0);assert.equal(t.api.pendingCount,0);assert.match(t.host.innerHTML,/invalid suggestions/);
 }
});

test('joint Note provider failure and cancellation leave every photo untouched',async()=>{
 const r=fixture();r.findings.splice(1);const before=copy(r);let fail=true;
 const t=setup({r,handler:body=>{if(fail)throw Error('Synthetic provider failure');return located(body);}});
 await t.api.start();assert.deepEqual(r,before);assert.equal(t.calls.length,1);assert.equal(t.saveCount,0);fail=false;await t.api.start();assert.equal(t.calls.length,2);assert.equal(t.saveCount,1);
 const r2=fixture();r2.findings.splice(1);const wait=gate(),before2=copy(r2);let signal;
 const cancelled=setup({r:r2,handler:async(body,options)=>{signal=options.signal;await wait.promise;return located(body);}}),task=cancelled.api.start();
 await until(()=>cancelled.calls.length===1);assert.equal(cancelled.calls[0].photos.length,2);cancelled.api.cancel();assert.equal(signal.aborted,true);wait.release();await task;
 assert.deepEqual(r2,before2);assert.equal(cancelled.saveCount,0);assert.equal(cancelled.api.pendingCount,0);
});

test('reordering photos while a joint Note request is pending prevents stale placement',async()=>{
 const r=fixture();r.findings.splice(1);const wait=gate(),t=setup({r,handler:async body=>{await wait.promise;return located(body);}}),task=t.api.start();
 await until(()=>t.calls.length===1);r.findings[0].photos.reverse();const latest=copy(r);wait.release();await task;
 assert.deepEqual(r,latest);assert.equal(t.saveCount,0);assert.equal(t.calls.length,1);assert.equal(t.api.pendingCount,0);
});

test('oversized joint Notes stop before a provider request and do not split away context',async()=>{
 for(const photos of [Array.from({length:31},()=>({src:'x',caption:''})),[{src:'x'.repeat(12000001),caption:''}],Array.from({length:3},()=>({src:'x'.repeat(11200000),caption:''})),Array.from({length:2},()=>({src:'\\'.repeat(10000000),caption:''}))]){
  const r={id:'large',status:'draft',findings:[{id:'large-note',text:'Synthetic size boundary.',photos}]},t=setup({r});
  await t.api.start();assert.equal(t.calls.length,0);assert.equal(t.saveCount,0);assert.equal(r.findings[0].aiAnnotation,undefined);assert.match(t.host.innerHTML,/Nothing was sent/);
 }
});
