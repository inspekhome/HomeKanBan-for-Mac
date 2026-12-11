'use strict';
// Each Note is processed independently. Completed drafts are committed together
// after the pass; unfinished results never enter the normal autosaved workspace.
const ReportAI=(()=>{
 const pending=new Map(),messages=new Map(),dismissed=new Set();let active=null,saving=false,savingReport=null;
 const currentReport=()=>route==='editor'?report():null;
 const completed=f=>!!f.aiAnnotation?.completed||(!f.aiAnnotationCleared&&f.photos.some(p=>p.originalSrc&&p.editModel));
 const snapshot=f=>({text:f.text,annotation:JSON.stringify([f.aiAnnotation,f.aiAnnotationCleared]),photos:f.photos.map(photo=>({photo,src:photo.src,caption:photo.caption,annotation:JSON.stringify(photo.aiAnnotation),originalSrc:photo.originalSrc,model:JSON.stringify(photo.editModel||photo.editor?.model),history:JSON.stringify(photo.editHistory||photo.editor?.history)}))});
 function current(r,f,s){return state.reports.includes(r)&&r.findings.includes(f)&&f.text===s.text&&JSON.stringify([f.aiAnnotation,f.aiAnnotationCleared])===s.annotation&&f.photos.length===s.photos.length&&s.photos.every((p,i)=>f.photos[i]===p.photo&&p.photo.src===p.src&&p.photo.caption===p.caption&&JSON.stringify(p.photo.aiAnnotation)===p.annotation&&p.photo.originalSrc===p.originalSrc&&JSON.stringify(p.photo.editModel||p.photo.editor?.model)===p.model&&JSON.stringify(p.photo.editHistory||p.photo.editor?.history)===p.history);}
 function entry(f){const item=pending.get(f);if(item&&!current(item.r,f,item.snapshot)){pending.delete(f);return null;}return item;}
 function finding(f){return entry(f)?.draft||f;}
 function isPending(f){return !!entry(f);}
 function entries(r){return [...pending.values()].filter(item=>(!r||item.r===r)&&entry(item.f)===item);}
 const editorOpen=()=>typeof noteEditor!=='undefined'&&!!noteEditor;
 function flush(r){if(typeof ReportPhotos!=='undefined')for(const f of r?.findings||[])ReportPhotos.closeFinding(f.id);}
 function say(r,message,error=false){dismissed.delete(r);messages.set(r,{message,error});refresh();}
 function render(){
  const r=currentReport();if(!r)return '';
  const items=entries(r),message=messages.get(r);
  if(dismissed.has(r)||!message?.error)return '';
  return `<div class="report-ai-heading"><strong>AI annotation needs attention</strong>${!active&&!saving?'<button type="button" data-report-ai="dismiss" class="quiet" aria-label="Hide AI status" title="Hide status">×</button>':''}</div><div class="report-ai-message error" role="alert">${e(message.message)}</div>${items.length?`<div class="report-ai-actions"><button type="button" data-report-ai="save" class="primary" ${active||saving?'disabled':''}>${saving?'Saving…':'Retry save'}</button><button type="button" data-report-ai="discard" ${active||saving?'disabled':''}>Discard unsaved results</button></div>`:''}`;
 }
 function refresh(){
  const host=$('#report-ai-status');if(host){host.innerHTML=render();host.hidden=!host.innerHTML;}
  const message=messages.get(currentReport())?.message,progress=saving?'Saving AI annotations…':active?messages.get(active.r)?.message||'Annotating report…':message||'';
  const live=$('#report-ai-progress');if(live)live.textContent=progress;
  const button=$('[data-action="report-ai"]');if(button){button.disabled=saving;button.setAttribute('aria-busy',String(!!active||saving));button.title=active?'Cancel report AI annotation':saving?progress:'AI annotate report · Internet and API fees apply';button.classList.toggle('can-cancel',!!active);button.__idleAIIcon??=button.innerHTML;button.innerHTML=active?'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor"/></svg>':button.__idleAIIcon;button.setAttribute('data-tooltip',button.title);button.setAttribute('aria-label',button.title);}
 }
 function preview(){if(typeof apiObject.onPreview==='function')apiObject.onPreview();refresh();}
 function requestFor(text,photos){
  if(!photos.length||photos.length>30)throw Error('AI Annotate requires between 1 and 30 photos in this Note. Nothing was sent.');
  let total=0;const request={text,photos:photos.map((photo,index)=>{
   if(typeof photo.src!=='string'||!photo.src||photo.src.length>12e6)throw Error('A photo in this Note exceeds the supported size. Nothing was sent.');
   total+=photo.src.length;return {id:'photo-'+(index+1),src:photo.src};
  })};
  if(total>32*1024*1024||new TextEncoder().encode(JSON.stringify(request)).byteLength>34*1024*1024)throw Error('The photos in this Note exceed the 32 MB AI batch limit. Reduce their size before trying again. Nothing was sent for this Note.');
  return request;
 }
 function validResults(result,photos){
  const invalid=()=>{throw Error('The AI service returned invalid suggestions. This Note was left unchanged.');};
  const keys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
  if(!keys(result,['photos'])||!Array.isArray(result?.photos)||result.photos.length!==photos.length)invalid();
  const expected=new Set(photos.map(p=>p.id)),rows=new Map();
  for(const row of result.photos){
   if(!keys(row,['id','status','reason','arrows'])||!expected.has(row.id)||rows.has(row.id)||!['located','unlocated'].includes(row.status)||typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>1200||!Array.isArray(row.arrows)||(row.status==='unlocated'&&row.arrows.length)||(row.status==='located'&&(!row.arrows.length||row.arrows.length>3)))invalid();
   for(const arrow of row.arrows)if(!keys(arrow,['x1','y1','x2','y2','label'])||!['x1','y1','x2','y2'].every(k=>Number.isFinite(arrow[k])&&arrow[k]>=0&&arrow[k]<=1)||Math.hypot(arrow.x2-arrow.x1,arrow.y2-arrow.y1)<.001||typeof arrow.label!=='string'||!arrow.label.trim()||arrow.label.length>160)invalid();
   rows.set(row.id,row);
  }
  return photos.map(photo=>rows.get(photo.id));
 }
 async function start(){
  const r=currentReport();if(!r||active||saving)return;
  if(editorOpen()){say(r,'Save or close the open Note before annotating the report.',true);return;}
  flush(r);
  if(entries(r).length){try{await save(r);}catch{}return;}
  const jobs=r.findings.filter(f=>f.text?.trim()&&f.photos.length&&!completed(f)&&!isPending(f));
  if(!jobs.length){
   const processed=r.findings.some(f=>f.text?.trim()&&f.photos.length&&completed(f));
   const message=processed?'Notes with photos have already been processed. To run again, open a Note, use Clear AI arrows, and select Update note. No new request was sent.':'Add a Note with narrative text and photos first. No request was sent.';
   say(r,message);toast(message);return;
  }
  const session={r,controller:new AbortController(),done:0,located:0,unlocated:0,skipped:0};active=session;let failure=null;
  const alive=()=>active===session&&!session.controller.signal.aborted&&currentReport()===r&&state.reports.includes(r);
  say(r,`Preparing AI annotation for ${jobs.length} notes…`);
  try{
   const cfg=await api('/api/settings');if(!alive())return;
   if(!cfg.hasKey||!cfg.model)throw Error('Configure your API key and a vision-capable model in AI & settings first. Nothing was sent.');
   if(cfg.aiAnnotation!=='note-guided-v1')throw Error('Restart AI Anode for Mac to activate AI Annotate. Nothing was sent.');
   for(let j=0;j<jobs.length;j++){
    if(!alive())break;
    const f=jobs[j];
    if(!r.findings.includes(f)||completed(f)||isPending(f)||(editorOpen()&&noteEditor.draft.id===f.id)){session.skipped++;continue;}
    if(f.text.length>100000)throw Error(`Note ${j+1} exceeds the 100,000-character limit. It was not sent.`);
    const before=snapshot(f),draft=clone(f),runId=uid();let located=0,unlocated=0,stale=false;
    const unchanged=()=>{if(typeof ReportPhotos!=='undefined')ReportPhotos.flushAll();return alive()&&current(r,f,before)&&!(editorOpen()&&noteEditor.draft.id===f.id);};
    const request=requestFor(before.text,draft.photos);
    if(!unchanged()){session.skipped++;continue;}
    say(r,`Matching all ${draft.photos.length} photos in Note ${j+1} of ${jobs.length}…`);
    const result=await api('/api/ai-annotate','POST',request,{signal:session.controller.signal});
    if(!unchanged()){session.skipped++;continue;}
    const rows=validResults(result,request.photos);
    for(let i=0;i<draft.photos.length;i++){
     if(!unchanged()){stale=true;break;}
     const photo=draft.photos[i],row=rows[i];
     if(row.status==='located'){
      const prior=photoEditorData(photo),originalSrc=photo.originalSrc||prior?.model?.src||photo.src,edit=await PhotoEditor.annotate(photo.src,row.arrows,prior?.model||null,PhotoEditor.history(prior?.model,prior?.history),runId);
      if(!unchanged()){stale=true;break;}
      photo.src=edit.src;photo.originalSrc=originalSrc;photo.editModel=clone(edit.model);photo.editHistory=PhotoEditor.savedHistory(edit.history);delete photo.editor;located++;
     }else unlocated++;
     photo.aiAnnotation={version:1,runId,status:row.status,reason:row.reason};
    }
    if(stale||!unchanged()){session.skipped++;continue;}
    draft.aiAnnotation={version:1,completed:true,runId,photoCount:draft.photos.length};delete draft.aiAnnotationCleared;
    pending.set(f,{r,f,draft,snapshot:before});session.done++;session.located+=located;session.unlocated+=unlocated;preview();
   }
  }catch(error){if(!session.controller.signal.aborted)failure=error;}
  finally{
   const stopped=!alive();if(active===session)active=null;
   let savedCount=0;
   try{savedCount=await save(r,{automatic:true});}catch{refresh();return;}
   const summary=`${savedCount} notes saved; ${session.located} photos marked, ${session.unlocated} without a confident location.${session.skipped?' '+session.skipped+' changed or unavailable notes were skipped.':''}`;
   if(entries(r).length)refresh();
   else say(r,failure?`${failure.message} ${summary}`:`${stopped?'AI annotation stopped.':'AI annotation complete.'} ${summary}`,!!failure);
  }
 }
 function cancel(){if(active){active.controller.abort();say(active.r,'Stopping AI annotation… Completed notes will be saved.');}}
 function commitFinding(f){
  const item=entry(f);if(!item)return false;
  flush(item.r);const draft=item.draft;f.photos=clone(draft.photos);f.aiAnnotation=clone(draft.aiAnnotation);
  if(draft.aiAnnotationCleared)f.aiAnnotationCleared=true;else delete f.aiAnnotationCleared;
  pending.delete(f);refresh();return true;
 }
 function forgetFinding(id){for(const [f] of pending)if(f.id===id)pending.delete(f);refresh();}
 async function save(r=currentReport(),{automatic=false}={}){
  if(!r||active||saving)return 0;
  flush(r);const items=entries(r);if(!items.length)return 0;
  if(editorOpen()&&noteEditor.reportId===r.id){say(r,'Finish or close the open Note, then retry saving the AI results.',true);return 0;}
  const commits=items.map(item=>({item,photos:clone(item.draft.photos),annotation:clone(item.draft.aiAnnotation),cleared:item.draft.aiAnnotationCleared}));
  const main=$('#main'),previousInert=main?.inert,updated=new Date().toISOString();
  saving=true;savingReport=r;if(main)main.inert=true;refresh();
  try{
   await commitWorkspaceEdit(workspace=>{
    if(!commits.every(c=>current(r,c.item.f,c.item.snapshot)))throw Error('A Note changed before saving. Run AI annotation again for the changed Note.');
    if(editorOpen()&&noteEditor.reportId===r.id)throw Error('Finish or close the open Note before saving the AI results.');
    const target=workspace.reports.find(report=>report.id===r.id);if(!target)throw Error('The report no longer exists.');
    for(const c of commits){const f=target.findings.find(f=>f.id===c.item.f.id);if(!f)throw Error('An annotated Note no longer exists.');f.photos=clone(c.photos);f.aiAnnotation=clone(c.annotation);if(c.cleared)f.aiAnnotationCleared=true;else delete f.aiAnnotationCleared;}
    target.status='draft';target.updated=updated;
   });
   for(const {item} of commits)pending.delete(item.f);
   say(r,`${commits.length} annotated notes saved. You can still undo AI arrows on individual photos.`);preview();return commits.length;
  }catch(error){say(r,`Could not ${automatic?'automatically ':''}save AI annotations: ${error.message} Unsaved results remain available to retry.`,true);throw error;}
  finally{saving=false;savingReport=null;if(main)main.inert=previousInert;refresh();}
 }
 function backupState(){
  if(active||saving)throw Error('Wait for AI annotations to finish before backing up.');
  for(const r of new Set(entries().map(item=>item.r)))flush(r);
  const workspace=clone(state);
  for(const item of entries()){
   const r=workspace.reports.find(r=>r.id===item.r.id),f=r?.findings.find(f=>f.id===item.f.id);if(!f)continue;
   f.photos=clone(item.draft.photos);f.aiAnnotation=clone(item.draft.aiAnnotation);
   if(item.draft.aiAnnotationCleared)f.aiAnnotationCleared=true;else delete f.aiAnnotationCleared;
   r.status='draft';
  }
  return workspace;
 }
 function discard(){const r=currentReport();if(!r||saving)return;flush(r);if(active?.r===r)cancel();for(const item of entries(r))pending.delete(item.f);say(r,'Unsaved AI suggestions discarded. Saved photos were kept.');preview();}
 const apiObject={start,cancel,finding,isPending,commitFinding,forgetFinding,save,discard,backupState,render,refresh,onPreview:null,hasPending:id=>entries().some(item=>item.r.id===id),isBusy:id=>active?.r.id===id||savingReport?.id===id,get anyPending(){return entries().length>0;},get pendingCount(){return entries(currentReport()).length;},get busy(){return !!active||saving;},get saving(){return saving;}};
 document.addEventListener('click',async ev=>{const b=ev.target.closest('[data-report-ai]');if(!b||b.disabled)return;try{if(b.dataset.reportAi==='save')await save();if(b.dataset.reportAi==='cancel')cancel();if(b.dataset.reportAi==='discard')discard();if(b.dataset.reportAi==='dismiss'&&!active&&!saving){dismissed.add(currentReport());refresh();}}catch(error){toast(error.message,true);}});
 window.addEventListener('pagehide',cancel);
 return apiObject;
})();
