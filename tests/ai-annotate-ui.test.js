"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const P=require('../app/public/photo-editor');
const copy=value=>JSON.parse(JSON.stringify(value));
const arrow={x1:.15,y1:.25,x2:.68,y2:.7,label:'Visible staining'};
function client({send,clear,annotate,existing=true,settings={hasKey:true,model:'synthetic-vision',endpoint:'https://example.invalid/chat',aiAnnotation:'note-guided-v1'}}={}){
 const nodes=new Map(),requests=[],dialogs=[],confirmations=[];let wording='Water staining at the right wall corner.',renders=0,runCounter=0,resetConfirm=true;
 const $=selector=>{if(!nodes.has(selector))nodes.set(selector,{querySelector:child=>$(selector+' '+child),querySelectorAll:()=>[],classList:{remove(){},add(){}},addEventListener(){},setAttribute(name,value){this[name]=value;},showModal(){dialogs.push(selector);this.open=true;},close(){this.open=false;},hidden:true,textContent:'',open:false});return nodes.get(selector);};
 const context=vm.createContext({$,e:String,JSON,URL,Map,AbortController,TextEncoder,uid:()=> 'test-run-'+(++runCounter),document:{addEventListener(){}},window:{addEventListener(){}},clone:copy,readWording:()=>({text:wording}),PhotoEditor:{...P,annotate:async(src,arrows,previous,history=[],runId)=>{if(annotate)return annotate(src,arrows,previous,history,runId);const before=previous||P.model(src,1200,800);return {model:P.annotationModel(before,arrows,runId),history:[...history,copy(before)],src:src+'-ai'};},clearAnnotation:async(src,previous,history,runId)=>clear?clear(src,previous,history,runId):({model:P.clearAnnotationModel(previous,runId),history:history.map(m=>P.clearAnnotationModel(m,runId)),src:src.replace(/-ai$/,'')})},api:async(url,method,body,options)=>{requests.push({url,method,body,options});return url==='/api/settings'?(typeof settings==='function'?settings():settings):send?send(body,options):{photos:body.photos.map(p=>({id:p.id,status:'located',reason:'Visible staining matches the note.',arrows:[arrow]}))};}});
 vm.runInContext(fs.readFileSync(require.resolve('../app/public/notes.js'),'utf8')+`;globalThis.h={start:(photos,existing=true)=>noteEditor={draft:{text:'Original draft wording',photos},photoDrafts:new Map(),existing},reopen:draft=>noteEditor={draft:clone(draft),photoDrafts:new Map(),existing:true},run:noteAnnotationRun,controls:updateNoteAIControls,annotate:annotateNote,disclose:loadNoteAnnotationDisclosure,undo:undoNoteAnnotations,cancel:cancelNoteAnnotation,apply:applyNotePhotoDrafts,savePhoto:saveNotePhoto,pending:notePhotoEdit,snapshot:photoSnapshot,clear:()=>noteEditor=null};`,context);
 context.confirmNote=async(...args)=>{confirmations.push(args);return typeof resetConfirm==='function'?resetConfirm():resetConfirm;};
 context.renderNotePhotos=()=>renders++;
 const photos=[{src:'synthetic-1',caption:'Wall'},{src:'synthetic-2',caption:'Corner'}],session=context.h.start(photos,existing);
 return {h:context.h,session,photos,confirmReset:value=>resetConfirm=value,requests,dialogs,confirmations,nodes,wording:text=>wording=text,hint:()=>$('#note-message').textContent,disclosure:()=>$('#note-annotation-disclosure').textContent,results:()=>$('#note-annotation-results').textContent,renders:()=>renders};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('per-photo reference explanations and labels survive save/reopen and follow remaining arrows',async()=>{
 const reason='The toilet is shown; looseness was reported in the Note, not visually verified.',label='Component reference: toilet; not visually verified.';
 const c=client({send:async body=>({photos:body.photos.map((p,i)=>({id:p.id,status:i?'unlocated':'located',reason:i?'The other photo does not show the toilet.':reason,arrows:i?[]:[{...arrow,label}]}))})});
 await c.h.annotate();c.h.apply(c.session);const saved=copy(c.session.draft),reopened=c.h.reopen(saved);c.h.controls();
 assert.match(c.results(),/not visually verified/);assert.match(c.results(),/Photo 2: Unable to locate/);
 assert.equal(reopened.draft.photos[0].editModel.shapes[0].label,label);assert.equal(reopened.draft.photos[0].caption,'Wall');
 assert.equal(reopened.draft.photos[1].aiAnnotation.reason,'The other photo does not show the toilet.');
 const photo=reopened.draft.photos[0],before=copy(photo.editModel);photo.editModel.shapes=[];
 assert.deepEqual(P.annotationDetails(photo),[],'removed arrows do not leave stale qualifications visible');
 photo.editModel=before;assert.ok(P.annotationDetails(photo).includes(label),'restoring an arrow restores its qualification');
 reopened.draft.photos.reverse();c.h.controls();assert.match(c.results(),/^Photo 1: Unable to locate/);
 await c.h.undo();assert.ok(reopened.draft.photos.every(p=>p.aiAnnotation===undefined));assert.equal(c.results(),'');
 await c.h.annotate();assert.ok(reopened.draft.photos.every(p=>p.aiAnnotation.runId!==saved.aiAnnotation.runId),'a new pass replaces the prior explanations');
 reopened.draft.photos.push({src:'new-photo',caption:'New photo'});assert.deepEqual(P.annotationDetails(reopened.draft.photos.at(-1)),[]);
});

test('each AI label is removed with its own arrow while the photo explanation stays for remaining arrows',()=>{
 const runId='two-arrows',photo={aiAnnotation:{version:1,runId,status:'located',reason:'Two component references, neither function verified.'}};
 photo.editModel=P.annotationModel(P.model('base',1200,800),[{...arrow,label:'Component reference: fan.'},{...arrow,label:'Component reference: toilet.'}],runId);
 photo.editModel.shapes.splice(0,1);assert.deepEqual(P.annotationDetails(photo),['AI photo review: Two component references, neither function verified.','Component reference: toilet.']);
 assert.deepEqual(P.annotationDetails({editModel:photo.editModel}),[],'legacy photos without explanations remain compatible');
});

test('AI arrow endpoints map from displayed orientation to base image for all rotations',()=>{
 for(let turns=0;turns<4;turns++){
  const before=P.model('original',1200,800);before.turns=turns;before.shapes.push({type:'line',x1:10,y1:20,x2:50,y2:60});
  const next=P.annotationModel(before,[arrow]),shape=next.shapes[1],d=P.size(next),tip=P.toView({x:shape.x2,y:shape.y2},next),tail=P.toView({x:shape.x1,y:shape.y1},next);
  assert.equal(next.src,'original');assert.deepEqual(next.shapes[0],before.shapes[0]);assert.equal(before.shapes.length,1);
  assert.ok(Math.abs(tip.x/d.width-arrow.x2)<1e-10);assert.ok(Math.abs(tip.y/d.height-arrow.y2)<1e-10);assert.ok(Math.abs(tail.x/d.width-arrow.x1)<1e-10);assert.ok(Math.abs(tail.y/d.height-arrow.y1)<1e-10);
 }
 for(const invalid of [{...arrow,x1:-.1},{...arrow,y2:2},{...arrow,x2:NaN},{...arrow,x2:arrow.x1,y2:arrow.y1}])assert.throws(()=>P.annotationModel(P.model('x',20,10),[invalid]),/invalid arrow/);
});

test('New Note and Edit Note send the full current note and only its photos directly without another dialog',async()=>{
 for(const existing of [false,true]){
  const c=client({existing}),text='Complete first paragraph.\n\nSecond paragraph with an uncertainty.';c.wording(text);await c.h.annotate();
  assert.deepEqual(c.dialogs,[]);assert.deepEqual(c.confirmations,[]);assert.match(c.disclosure(),/example\.invalid \(synthetic-vision\)/);assert.match(c.disclosure(),/full text and all its photos directly/);assert.match(c.disclosure(),/Internet and API fees/);
  const posts=c.requests.filter(r=>r.method==='POST');assert.equal(posts.length,1);assert.deepEqual(Object.keys(posts[0].body).sort(),['photos','text']);assert.deepEqual(copy(posts[0].body.photos),[{id:'photo-1',src:'synthetic-1'},{id:'photo-2',src:'synthetic-2'}]);assert.equal(posts[0].body.text,text);
  assert.equal(c.photos[0].src,'synthetic-1');assert.equal(c.session.draft.text,'Original draft wording');assert.equal(c.session.photoDrafts.size,2);assert.match(c.hint(),existing?/Update note/:/Add note/);assert.equal(c.session.draft.aiAnnotation.completed,true);assert.match(c.results(),/Photo 2/);
  c.h.apply(c.session);assert.equal(c.photos[0].src,'synthetic-1-ai');assert.equal(c.photos[0].originalSrc,'synthetic-1');assert.equal(c.photos[0].editModel.src,'synthetic-1');assert.equal(c.photos[0].editModel.shapes[0].type,'arrow');assert.equal(c.session.photoDrafts.size,0);
  const reopened=c.h.start(copy(c.photos));const hydrated=c.h.pending(reopened,reopened.draft.photos[0]);assert.equal(hydrated.model.src,'synthetic-1');assert.equal(hydrated.model.shapes.length,1);
 }
});

test('no-location responses leave photo bytes and models untouched; reasons are plain text',async()=>{
 const c=client({send:async body=>({photos:body.photos.map(p=>({id:p.id,status:'unlocated',reason:'<img onerror=bad> Not visible clearly.',arrows:[]}))})});await c.h.annotate();assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.draft.aiAnnotation.completed,true);assert.match(c.hint(),/no arrows/);assert.match(c.results(),/<img onerror=bad>/);assert.equal(c.renders(),1);
});

test('missing vision configuration sends no photos and does not open another dialog',async()=>{
 for(const c of [client({settings:{hasKey:false,model:''}}),client({settings:{hasKey:true,model:'x'}})]){await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,0);assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.annotationBusy,false);assert.deepEqual(c.dialogs,[]);}
});

test('inline provider disclosure loads without sending photos and stale settings cannot change a new Note',async()=>{
 const c=client({settings:{hasKey:true,model:'<img onerror=bad>',endpoint:'https://example.invalid/chat',aiAnnotation:'note-guided-v1'}});await c.h.disclose(c.session);assert.equal(c.requests.length,1);assert.equal(c.requests[0].url,'/api/settings');assert.match(c.disclosure(),/<img onerror=bad>/);assert.equal(c.nodes.get('#note-annotation-disclosure').innerHTML,undefined);assert.deepEqual(c.dialogs,[]);
 let finish;const delayed=client({settings:()=>new Promise(resolve=>finish=resolve)}),pending=delayed.h.disclose(delayed.session);delayed.h.start([{src:'other-note'}]);finish({model:'old-model',endpoint:'https://old.invalid'});await pending;assert.equal(delayed.disclosure(),'');
});

test('cancelling or editing while settings load prevents the direct photo submission',async()=>{
 for(const change of [c=>c.h.cancel(),c=>c.wording('Changed before submission'),c=>c.photos.reverse(),c=>c.h.clear()]){
  let finish;const c=client({settings:()=>new Promise(resolve=>finish=resolve)}),pending=c.h.annotate();await tick();change(c);finish({hasKey:true,model:'synthetic-vision',endpoint:'https://example.invalid/chat',aiAnnotation:'note-guided-v1'});await pending;assert.equal(c.requests.filter(r=>r.method==='POST').length,0);assert.equal(c.session.draft.aiAnnotation,undefined);assert.equal(c.session.annotationBusy,false);assert.deepEqual(c.dialogs,[]);
 }
});

test('whole-Note provider failure applies no partial arrows',async()=>{
 const c=client({send:async()=>{throw Error('Simulated provider failure');}});await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,1);assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.draft.aiAnnotation,undefined);assert.equal(c.renders(),0);assert.match(c.hint(),/Simulated provider failure/);
});

test('overlapping clicks make one request; later wording and photo edits survive stale responses',async()=>{
 for(const change of [c=>c.wording('New wording.'),c=>c.session.photoDrafts.set(c.photos[0],{src:'manual-later'}),c=>c.session.inlinePhoto={controller:{dirty:true}},c=>c.session.busy=true,c=>c.photos.reverse()]){
  let finish;const c=client({send:body=>new Promise(resolve=>finish=()=>resolve({photos:[{id:body.photos[0].id,status:'located',reason:'Found',arrows:[arrow]}]}))});const pending=c.h.annotate();await tick();await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,1);change(c);finish();await pending;assert.equal(c.session.draft.aiAnnotation,undefined);assert.equal(c.renders(),0);assert.match(c.hint(),/latest edits were kept/);
 }
});

test('cancel, closed and replaced note abandon provider responses without partial state',async()=>{
 for(const abandon of [c=>c.h.cancel(),c=>c.h.clear(),c=>c.h.start([{src:'different-note'}])]){
  let finish;const c=client({send:body=>new Promise(resolve=>finish=()=>resolve({photos:[{id:body.photos[0].id,status:'located',reason:'Found',arrows:[arrow]}]}))});const pending=c.h.annotate();await tick();abandon(c);finish();await pending;assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.draft.aiAnnotation,undefined);assert.equal(c.renders(),0);
 }
});

test('undo restores prior manual drafts and source fields even after Save photo committed AI marks',async()=>{
 const c=client(),before=P.model('original-image',1200,800);before.turns=1;before.shapes.push({type:'circle',x1:10,y1:20,x2:30,y2:40});const manual={model:before,src:'manual-before-ai',history:[]};c.session.photoDrafts.set(c.photos[0],copy(manual));await c.h.annotate();assert.equal(c.session.photoDrafts.get(c.photos[0]).model.shapes.length,2);c.h.apply(c.session);assert.equal(c.photos[0].originalSrc,'original-image');await c.h.undo();c.h.apply(c.session);assert.equal(c.photos[0].src,'manual-before-ai');assert.equal(c.photos[0].originalSrc,'original-image');assert.deepEqual(copy(c.photos[0].editModel),before);assert.equal(c.session.draft.aiAnnotation,undefined);assert.equal(c.session.draft.aiAnnotationCleared,true);assert.equal(c.session.draft.text,'Original draft wording');
});


test('mismatched ids and malformed located/unlocated results never apply',async()=>{
 for(const row of [{id:'wrong',status:'located',reason:'Found',arrows:[arrow]},{id:'photo-1',status:'unlocated',reason:'None',arrows:[arrow]},{id:'photo-1',status:'located',reason:'Found',arrows:[]},{id:'photo-1',status:'located',reason:'Found',arrows:[{...arrow,x2:5}]}]){const c=client({send:async()=>({photos:[row]})});await c.h.annotate();assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.draft.aiAnnotation,undefined);}
});


test('completed pass blocks repeated clicks, remains locked after save/reopen, and square clear unlocks',async()=>{
 const c=client();await c.h.annotate();const run=c.session.draft.aiAnnotation.runId;assert.equal(c.requests.filter(r=>r.method==='POST').length,1);await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,1);c.h.apply(c.session);
 const reopened=c.h.reopen(c.session.draft);c.h.controls();assert.equal(c.h.run().runId,run);assert.equal(c.nodes.get('#note-dialog [data-note-action="ai-annotate"]').disabled,true);await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,1);
 await c.h.undo();assert.equal(c.h.run(),null);assert.equal(reopened.draft.aiAnnotationCleared,true);assert.equal(c.nodes.get('#note-dialog [data-note-action="ai-annotate"]').disabled,false);c.h.apply(reopened);
 const afterReset=c.h.reopen(reopened.draft);await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,2);assert.notEqual(afterReset.draft.aiAnnotation.runId,run);assert.equal(afterReset.draft.aiAnnotationCleared,undefined);
 for(const edit of afterReset.photoDrafts.values())assert.equal(edit.model.shapes.filter(s=>s.aiRunId).length,1);
});

test('all-unlocated completion locks until clear including through save/reopen',async()=>{
 const c=client({send:async body=>({photos:body.photos.map(p=>({id:p.id,status:'unlocated',reason:'Not visible',arrows:[]}))})});await c.h.annotate();const saved=copy(c.session.draft);assert.equal(saved.aiAnnotation.completed,true);c.h.reopen(saved);await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,1);await c.h.undo();assert.equal(c.h.run(),null);await c.h.annotate();assert.equal(c.requests.filter(r=>r.method==='POST').length,2);
});

test('clear removes only this AI run, retaining manual marks before/after, rotations, text and safe undo history',async()=>{
 const c=client(),manual=P.model('base',1200,800);manual.shapes.push({type:'arrow',x1:10,y1:10,x2:70,y2:80});c.session.photoDrafts.set(c.photos[0],{model:manual,src:'manual',history:[]});await c.h.annotate();const run=c.session.draft.aiAnnotation.runId,edit=c.session.photoDrafts.get(c.photos[0]);edit.model.shapes.push({type:'circle',x1:30,y1:40,x2:150,y2:160});edit.model.turns=2;edit.history.push(copy(edit.model));edit.src='manual-after';c.wording('Latest wording remains.');await c.h.undo();const cleared=c.session.photoDrafts.get(c.photos[0]);assert.equal(cleared.model.turns,2);assert.deepEqual(cleared.model.shapes.map(s=>s.type),['arrow','circle']);assert.ok(cleared.history.every(m=>m.shapes.every(s=>s.aiRunId!==run)));assert.equal(c.session.draft.aiAnnotation,undefined);assert.equal(c.session.draft.text,'Original draft wording');
});

test('clear tolerates photo reorder/removal/addition without resurrecting or altering new photos',async()=>{
 const c=client();await c.h.annotate();c.h.apply(c.session);const remaining=c.photos[1];c.photos.splice(0,1);c.photos.push({src:'new-manual',caption:'Later'});c.photos.reverse();await c.h.undo();c.h.apply(c.session);assert.equal(c.photos.length,2);assert.equal(c.photos[0].src,'new-manual');assert.equal(c.photos[1],remaining);assert.ok(remaining.editModel.shapes.every(s=>!s.aiRunId));assert.equal(c.h.run(),null);
});

test('legacy untagged AI notes lock and require explicit restoration confirmation',async()=>{
 const c=client(),photo=c.photos[0];photo.originalSrc='before-old-AI';photo.editModel=P.model('base',1200,800);photo.editModel.shapes.push({type:'arrow',x1:1,y1:1,x2:4,y2:5});await c.h.annotate();assert.equal(c.requests.length,0);assert.equal(c.h.run().runId,'legacy-v0');c.confirmReset(false);await c.h.undo();assert.equal(photo.originalSrc,'before-old-AI');assert.equal(c.h.run().runId,'legacy-v0');c.confirmReset(true);await c.h.undo();assert.equal(photo.src,'before-old-AI');assert.equal(photo.originalSrc,undefined);assert.equal(c.h.run(),null);
});

test('early lock prevents overlapping clicks while voice is finishing',async()=>{
 const c=client();let finish;const voice={active:true,stop:()=>new Promise(resolve=>finish=resolve)};c.session.voice=voice;const first=c.h.annotate();await tick();const second=c.h.annotate();assert.equal(c.requests.length,0);voice.active=false;finish(true);await first;await second;assert.equal(c.requests.filter(r=>r.method==='POST').length,1);
});


test('photo or text edits during asynchronous clear keep the completed lock and every latest edit',async()=>{
 for(const change of [c=>c.wording('Changed during clear'),c=>c.session.photoDrafts.set(c.photos[0],{src:'new-manual-photo'}),c=>c.photos.reverse(),c=>c.photos.push({src:'added-during-clear'}),c=>c.h.clear()]){
  let finish;const c=client({clear:(src,previous,history,runId)=>new Promise(resolve=>finish=()=>resolve({src:'cleaned',model:P.clearAnnotationModel(previous,runId),history:[]}))});await c.h.annotate();const run=c.session.draft.aiAnnotation.runId;const pending=c.h.undo();await tick();change(c);finish();await pending;assert.equal(c.session.draft.aiAnnotation.runId,run);assert.equal(c.session.draft.aiAnnotationCleared,undefined);assert.ok([...c.session.photoDrafts.values()].every(edit=>edit.src!=='cleaned'));
 }
});

test('failed pass can retry successfully without clearing first',async()=>{
 let fail=true;const c=client({send:async body=>{if(fail)throw Error('temporary failure');return {photos:body.photos.map(p=>({id:p.id,status:'located',reason:'Visible',arrows:[arrow]}))};}});await c.h.annotate();assert.equal(c.h.run(),null);fail=false;await c.h.annotate();assert.equal(c.session.draft.aiAnnotation.completed,true);assert.equal(c.requests.filter(r=>r.method==='POST').length,2);for(const edit of c.session.photoDrafts.values())assert.equal(edit.model.shapes.length,1);
});

test('clearing a completed Note with every photo removed unlocks without resurrecting photos',async()=>{
 const c=client();await c.h.annotate();c.photos.splice(0);c.session.photoDrafts.clear();await c.h.undo();assert.equal(c.photos.length,0);assert.equal(c.h.run(),null);assert.equal(c.session.draft.aiAnnotationCleared,true);
});

test('Save photo and saved Note reopening retain manual model and checkpoints without marking AI complete',()=>{
 const c=client(),before=P.model('synthetic-1',1200,800),after=copy(before);after.shapes.push({type:'rect',x1:10,y1:20,x2:90,y2:100});
 c.session.photoDrafts.set(c.photos[0],{src:'manual-rectangle',model:after,history:[before]});c.h.savePhoto(0);
 assert.equal(c.session.photoDrafts.size,0);assert.equal(c.photos[0].originalSrc,undefined);assert.deepEqual(c.photos[0].editModel||c.photos[0].editor?.model,after);assert.deepEqual(c.photos[0].editHistory||c.photos[0].editor?.history,P.savedHistory([before]));
 const reopened=c.h.reopen(c.session.draft),edit=c.h.pending(reopened,reopened.draft.photos[0]);assert.deepEqual(copy(edit.history),P.savedHistory([before]));assert.equal(P.canUndo(edit.model,edit.history),true);assert.equal(c.h.run(),null);
});

test('AI annotation extends saved manual history and Clear removes AI from persisted checkpoints',async()=>{
 const c=client(),before=P.model('synthetic-1',1200,800),manual=copy(before);manual.shapes.push({type:'line',x1:10,y1:20,x2:90,y2:100});
 c.photos[0].src='manual-line';c.photos[0].editModel=manual;c.photos[0].editHistory=P.savedHistory([before]);
 await c.h.annotate();const run=c.session.draft.aiAnnotation.runId;assert.equal(c.session.photoDrafts.get(c.photos[0]).history.length,2);c.h.apply(c.session);
 const photo=c.photos[0],after=copy(photo.editModel);after.shapes.push({type:'circle',x1:10,y1:20,x2:90,y2:100});
 c.session.photoDrafts.set(photo,{src:'manual-circle-after-AI',model:after,history:[...P.history(photo.editModel,photo.editHistory),copy(photo.editModel)]});c.h.apply(c.session);
 await c.h.undo();c.h.apply(c.session);const reopened=c.h.reopen(c.session.draft),edit=c.h.pending(reopened,reopened.draft.photos[0]);
 assert.ok(edit.history.length>0);assert.ok(edit.history.every(m=>m.shapes.every(s=>s.aiRunId!==run)));assert.ok(edit.model.shapes.every(s=>s.aiRunId!==run));assert.equal(c.h.run(),null);
});

test('one Note compares shuffled mixed-issue photos together and maps reversed results by ID',async()=>{
 const c=client({send:async body=>({photos:body.photos.map(p=>({id:p.id,status:p.src==='unrelated'?'unlocated':'located',reason:p.src==='unrelated'?'No matching issue.':p.src==='fan'?'Component reference: the fan reported not working.':'Visible roof debris matches the note.',arrows:p.src==='unrelated'?[]:[{...arrow,x2:p.src==='fan'?.8:p.src==='roof-close'?.3:.6}]})).reverse()})});
 c.wording('Roof leaves and branches. Bathroom fan did not operate during inspection.');
 c.photos.splice(0,c.photos.length,...['fan','roof-close','unrelated','roof-wide'].map(src=>({src,caption:''})));
 await c.h.annotate();const posts=c.requests.filter(r=>r.method==='POST');assert.equal(posts.length,1);assert.deepEqual(copy(posts[0].body.photos.map(p=>p.src)),['fan','roof-close','unrelated','roof-wide']);
 assert.equal(c.session.photoDrafts.size,3);assert.equal(c.session.photoDrafts.has(c.photos[2]),false);assert.equal(c.session.draft.aiAnnotation.photoCount,4);
 for(const [i,expected] of [[0,.8],[1,.3],[3,.6]])assert.equal(c.session.photoDrafts.get(c.photos[i]).model.shapes[0].x2,1200*expected);
 assert.match(c.results(),/Photo 1:.*Component reference/);assert.match(c.results(),/Photo 3: Unable to locate/);
});

test('missing, duplicate, foreign or malformed later photo results reject the entire Note before rendering',async()=>{
 for(const change of [rows=>rows.pop(),rows=>rows[1].id=rows[0].id,rows=>rows[1].id='foreign',rows=>rows.push({...rows[0],id:'extra'}),rows=>rows[1].arrows[0].x2=9,rows=>rows[1].reason=' ',rows=>rows[1].arrows[0].label='']){
  let rendered=0;const c=client({send:async body=>{const rows=body.photos.map(p=>({id:p.id,status:'located',reason:'Visible',arrows:[{...arrow}]}));change(rows);return {photos:rows};},annotate:async()=>{rendered++;throw Error('must validate before rendering');}});
  await c.h.annotate();assert.equal(rendered,0);assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.draft.aiAnnotation,undefined);assert.match(c.hint(),/invalid suggestions/);
 }
});

test('later rendering failure and cancellation while rendering do not leave partial photo drafts',async()=>{
 let count=0;const failed=client({annotate:async(src,arrows,previous,history,runId)=>{if(++count===2)throw Error('Synthetic render failure');const before=P.model(src,1200,800);return {src:src+'-ai',model:P.annotationModel(before,arrows,runId),history:[before]};}});
 await failed.h.annotate();assert.equal(count,2);assert.equal(failed.session.photoDrafts.size,0);assert.equal(failed.session.draft.aiAnnotation,undefined);assert.match(failed.hint(),/Synthetic render failure/);
 let finish;const cancelled=client({annotate:(src,arrows,previous,history,runId)=>new Promise(resolve=>finish=()=>{const before=P.model(src,1200,800);resolve({src:src+'-ai',model:P.annotationModel(before,arrows,runId),history:[before]});})});
 const pending=cancelled.h.annotate();await tick();cancelled.h.cancel();finish();await pending;assert.equal(cancelled.session.photoDrafts.size,0);assert.equal(cancelled.session.draft.aiAnnotation,undefined);
});

test('oversized joint Note is rejected before any provider request without splitting or changing photos',async()=>{
 for(const setup of [c=>c.photos.splice(0,2,...Array.from({length:31},(_,i)=>({src:'small-'+i}))),c=>c.photos[0].src='x'.repeat(12000001),c=>c.photos.splice(0,2,...Array.from({length:4},()=>({src:'x'.repeat(9*1024*1024)})))]){
  const c=client();setup(c);const before=c.photos.map(p=>p.src);await c.h.annotate();assert.equal(c.requests.length,0);assert.equal(c.session.photoDrafts.size,0);assert.equal(c.session.draft.aiAnnotation,undefined);assert.deepEqual(c.photos.map(p=>p.src),before);assert.match(c.hint(),/Nothing was sent|No photos were sent/);
 }
});
