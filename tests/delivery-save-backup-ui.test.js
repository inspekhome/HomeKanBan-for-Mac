'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {workspaceClient}=require('./helpers/workspace-client.cjs'),{seed,categories}=require('../app/seed');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function client(existing=true){
 const state=seed(),t=state.templates[0];
 const note={id:'delivery-note',origin:'summary',includeInSummary:true,location:'',category:categories[0],text:'Original saved words.',photos:[]};
 state.reports=[{id:'delivery-report',address:'Synthetic delivery test',client:'Test client',email:'',phone:'',date:'2026-11-27',time:'',weather:'',notes:'',scope:'',notice:t.notice,status:'draft',inspector:structuredClone(state.profile),sections:structuredClone(t.sections),findings:existing?[note]:[]}];
 const c=workspaceClient({state});
 c.context.initialNote=structuredClone(note);c.context.existingNote=existing;
 vm.runInContext(`route='editor';currentId='delivery-report';noteEditor={reportId:currentId,draft:initialNote,original:JSON.stringify(initialNote),existing:existingNote,photoDrafts:new Map(),origin:'finding-delivery-note',summaryOnly:true,busy:false};jumpTo=()=>{};globalThis.noteHarness={save:saveNote,close:closeNote,changed:noteChanged,get editor(){return noteEditor;},get phase(){return appPhase;},get restoring(){return restoring;}};`,c.context);
 c.node('#note-dialog').open=true;c.note=c.context.noteHarness;return c;
}
for(const existing of [false,true])test(`failed ${existing?'Update':'Add'} Note keeps the draft open and out of later workspace saves; retry saves once`,async()=>{
 const c=client(existing),before=structuredClone(c.state.reports[0].findings);c.note.editor.draft.text='Draft that must survive failure.';
 const first=c.note.save();assert.equal(c.node('#note-dialog').open,true);assert.deepEqual(c.state.reports[0].findings,before);
 await c.note.close(true);assert.equal(c.node('#note-dialog').open,true,'pending transaction cannot be discarded');
 c.requests[0].reply(500);await assert.rejects(first,/disk failure/);assert.equal(c.node('#note-dialog').open,true);assert.equal(c.note.editor.draft.text,'Draft that must survive failure.');assert.deepEqual(c.state.reports[0].findings,before);
 c.state.profile.name='Unrelated edit';c.h.changed();const unrelated=c.h.saveNow();c.requests[1].reply();await unrelated;assert.deepEqual(c.disk.reports[0].findings,before);
 const retry=c.note.save();c.requests[2].reply();await retry;assert.equal(c.node('#note-dialog').open,false);assert.equal(c.state.reports[0].findings.length,1);assert.equal(c.disk.reports[0].findings[0].text,'Draft that must survive failure.');
});
test('Note typing during a pending save stays open and requires a second successful save',async()=>{
 const c=client();c.note.editor.draft.text='First saved text.';const first=c.note.save();c.note.editor.draft.text='Later typing stays unsaved.';c.requests[0].reply();await first;
 assert.equal(c.node('#note-dialog').open,true);assert.equal(c.note.changed(),true);assert.equal(c.disk.reports[0].findings[0].text,'First saved text.');assert.equal(c.note.editor.draft.text,'Later typing stays unsaved.');
 const second=c.note.save();c.requests[1].reply();await second;assert.equal(c.node('#note-dialog').open,false);assert.equal(c.disk.reports[0].findings[0].text,'Later typing stays unsaved.');
});
test('browser close warns for Note/Fast note drafts and active voice; Exit never silently discards a draft',async()=>{
 const c=client();c.note.editor.draft.text='Unsaved note.';
 const warns=()=>{let prevented=false;for(const fn of c.events.get('window:beforeunload'))fn({preventDefault(){prevented=true;}});return prevented;};
 assert.equal(warns(),true);await c.click('quit');assert.equal(c.requests.length,0);assert.match(c.messages.at(-1).message,/Save or close/);
 c.note.editor.draft.text='Original saved words.';c.note.editor.voice={active:true};assert.equal(warns(),true);c.note.editor.voice.active=false;
 vm.runInContext('noteEditor=null;',c.context);c.h.openFastNote();c.form={text:'Unsaved reusable words.'};assert.equal(warns(),true);await c.click('quit');assert.equal(c.requests.length,0);
});
test('emergency backup exports current unsaved data even when an in-flight save fails, after flushing photo tools',async()=>{
 const c=workspaceClient(),downloads=[];c.context.Blob=Blob;c.context.URL={createObjectURL:blob=>{downloads.push(blob);return 'blob:synthetic';},revokeObjectURL(){}};c.context.document.createElement=()=>({click(){}});
 c.context.testFlush=()=>{c.state.profile.phone='Flushed photo-tool marker';};vm.runInContext('ReportPhotos.closeWithin=testFlush;',c.context);
 c.state.profile.name='Unsaved recovery content';c.h.changed();const save=c.h.saveNow(),rejected=assert.rejects(save,/disk failure/),backup=c.click('backup');assert.equal(downloads.length,0);
 c.requests[0].reply(500);await rejected;await backup;assert.equal(downloads.length,1);const restored=JSON.parse(await downloads[0].text());assert.equal(restored.state.profile.name,'Unsaved recovery content');assert.equal(restored.state.profile.phone,'Flushed photo-tool marker');assert.equal(c.requests.length,1,'backup must not retry a failed disk save');
});
test('restore locks editing and navigation through import and reload, warns on close, and unlocks after failure',async()=>{
 const c=workspaceClient(),backup={format:'soloinspect-backup',state:structuredClone(c.state)},file={size:1,text:async()=>JSON.stringify(backup)};
 const restoring=c.restore(file);await tick();assert.equal(c.node('.sidebar').inert,true);assert.equal(c.node('.shell').inert,true);
 let warned=false;for(const fn of c.events.get('window:beforeunload'))fn({preventDefault(){warned=true;}});assert.equal(warned,true);
 for(const fn of c.events.get('input'))fn({target:{dataset:{field:'name',scope:'profile'},value:'Must not enter old state during restore'}});
 assert.equal(c.state.profile.name,'');await c.click('save');assert.equal(c.requests.length,1);assert.equal(c.requests[0].url,'/api/restore');
 c.requests[0].reply(500);await restoring;assert.equal(c.node('.sidebar').inert,false);assert.equal(c.node('.shell').inert,false);assert.equal(c.state.profile.name,'');assert.match(c.messages.at(-1).message,/disk failure/);
});
test('overlapping restore attempts cannot clear another import lock',async()=>{
 const c=workspaceClient();let release;const backup={format:'soloinspect-backup',state:c.state};const first=c.restore({size:1,text:()=>new Promise(resolve=>{release=()=>resolve(JSON.stringify(backup));})});
 assert.equal(c.node('.shell').inert,true);await c.restore({size:1,text:async()=>{throw Error('Second file must not be read');}});assert.equal(c.node('.shell').inert,true);release();await tick();c.requests[0].reply(500);await first;assert.equal(c.node('.shell').inert,false);
});
test('successful import followed by reload failure disables stale workspace edits until reopen',async()=>{
 const c=workspaceClient();vm.runInContext("boot=async()=>{throw Error('Synthetic reload failure');};",c.context);
 const importing=c.restore({size:1,text:async()=>JSON.stringify({format:'soloinspect-backup',state:c.state})});await tick();c.requests[0].reply();await importing;
 assert.match(c.node('#main').innerHTML,/restored data was saved/);await c.click('save');assert.equal(c.requests.length,1);assert.match(c.node('#save-status').textContent,/Reopen AI Anode for Mac/);
});
for(const kind of ['logo','photo'])test(`a delayed ${kind} import cannot modify a newly restored workspace`,async()=>{
 const c=client();vm.runInContext("noteEditor=null;photoTarget={report:'delivery-report',finding:'delivery-note'};",c.context);
 const restored=structuredClone(c.state);restored.profile.logo='restored-logo';c.context.restoredTestState=restored;
 vm.runInContext('boot=async()=>{state=restoredTestState;dirty=saved=0;};',c.context);
 let release;c.context.imageData=()=>new Promise(resolve=>{release=()=>resolve('old-imported-image');});
 const input={files:[{}],value:'old-file'},loading=c.events.get('#'+kind+'-file:change')({target:input});
 const importing=c.restore({size:1,text:async()=>JSON.stringify({format:'soloinspect-backup',state:restored})});await tick();c.requests[0].reply();await importing;release();await loading;
 assert.equal(vm.runInContext('state.profile.logo',c.context),'restored-logo');assert.equal(vm.runInContext('state.reports[0].findings[0].photos.length',c.context),0);assert.equal(c.requests.length,1,'late import must not save over restored data');assert.equal(c.h.dirty,c.h.saved);
});
test('restore refuses even an unchanged open Note rather than leaving a stale editor after replacement',async()=>{
 const c=client(),before=structuredClone(c.state);assert.equal(c.note.changed(),false);
 await c.restore({size:1,text:async()=>JSON.stringify({format:'soloinspect-backup',state:before})});assert.equal(c.requests.length,0);assert.equal(c.node('#note-dialog').open,true);assert.match(c.messages.at(-1).message,/Save or close/);assert.equal(c.node('.shell').inert,false);
});
