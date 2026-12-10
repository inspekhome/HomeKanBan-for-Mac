'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function client(){
 const original='data:image/jpeg;base64,b3JpZ2luYWw=',other='data:image/jpeg;base64,b3RoZXI=';
 const r={id:'report',findings:[{id:'finding',text:'Keep the narrative',photos:[{src:original,caption:'One'},{src:other,caption:'Two'}],location:'Keep location'}]};
 const nodes=new Map(),mounted=[];let encodes=0,saves=0,failSave=false,pauseSave=false,releaseSave,stored=null;
 const node=key=>{
  if(!nodes.has(key))nodes.set(key,{key,writes:0,_html:'',disabled:false,open:false,attrs:{},set innerHTML(value){this._html=value;this.writes++;},get innerHTML(){return this._html;},addEventListener(){},close(){this.open=false;},classList:{remove(){},add(){},contains(){return false;}},setAttribute(k,v){this.attrs[k]=v;},querySelector:s=>node(key+' '+s),querySelectorAll:()=>[]});
  return nodes.get(key);
 };
 function snapshot(model){return {turns:model.turns,shapes:structuredClone(model.shapes)};}
 function edit(model,history){let rendered;return {model:structuredClone(model),history:structuredClone(history),get src(){if(rendered===undefined){encodes++;rendered=model.turns===0&&!model.shapes.length?model.src:'data:image/jpeg;base64,'+Buffer.from(JSON.stringify(snapshot(model))).toString('base64');}return rendered;}};}
 const photoAPI={...require('../app/public/photo-editor'),icon:()=>'',async turn(src,delta,pending,undoHistory=[]){const model=structuredClone(pending||{src,width:640,height:360,turns:0,shapes:[]}),history=[...structuredClone(undoHistory),snapshot(model)];model.turns=(model.turns+delta+4)%4;return edit(model,history);},async mount(host,options){
  const model=structuredClone(options.pending||{src:options.src,width:640,height:360,turns:0,shapes:[]});let history=structuredClone(options.undoHistory||[]),latest=null;
  const emit=()=>{latest=edit(model,history);options.onChange(latest);options.onState({tool:'select',canUndo:!!history.length,changed:true});};
  const controller={options,disposed:false,draw(type){history.push(snapshot(model));model.shapes.push({type,x1:10,y1:20,x2:100,y2:120});emit();},command(tool){if(tool==='undo'&&history.length){Object.assign(model,history.pop());emit();}},flush(){if(latest)void latest.src;return latest;},dispose(){this.disposed=true;},get dirty(){return !!latest;}};
  host.innerHTML='<canvas></canvas>';mounted.push(controller);options.onState({tool:options.tool,canUndo:!!history.length,changed:false});return controller;
 }};
 const context=vm.createContext({$:node,PhotoEditor:photoAPI,state:{reports:[r]},clone:structuredClone,e:String,window:{addEventListener(){}},document:{addEventListener(){}},confirmNote:async()=>true,toast(){},changed(){},render(){},jumpTo(){},saveNow:async()=>{stored=structuredClone({reports:[r]});},commitWorkspaceEdit:async apply=>{const draft=structuredClone({reports:[r]});apply(draft);saves++;if(pauseSave)await new Promise(resolve=>releaseSave=resolve);if(failSave)throw Error('Synthetic save failure');stored=structuredClone(draft);apply({reports:[r]});}});
 vm.runInContext(fs.readFileSync(require.resolve('../app/public/notes.js'),'utf8')+`;globalThis.h={start:()=>{const draft=clone(state.reports[0].findings[0]);noteEditor={reportId:'report',draft,original:JSON.stringify(draft),existing:true,photoDrafts:new Map(),busy:false};renderNotePhotos();return noteEditor;},edit:editNotePhoto,savePhoto:saveNotePhoto,save:saveNote,close:closeNote,current:()=>noteEditor};`,context);
 return {h:context.h,r,nodes,node,mounted,original,other,get encodes(){return encodes;},get saves(){return saves;},get stored(){return stored;},set failSave(value){failSave=value;},set pauseSave(value){pauseSave=value;},release(){releaseSave();},ordinarySave:context.saveNow};
}

test('saving one photo preserves Undo and the other photo DOM, including after the note is reopened',async()=>{
 const c=client(),session=c.h.start(),grid=c.node('#note-photos'),beforeGridWrites=grid.writes,otherHost=c.node('#note-photos [data-note-photo="1"] .note-photo-surface');
 await c.h.edit(0,'arrow');c.mounted[0].draw('arrow');c.mounted[0].draw('rect');
 assert.equal(c.encodes,0);assert.equal(grid.writes,beforeGridWrites);assert.equal(otherHost.writes,0);
 c.h.savePhoto(0);assert.equal(c.encodes,1);assert.equal(grid.writes,beforeGridWrites);assert.equal(otherHost.writes,0);
 const photo=session.draft.photos[0];assert.equal(photo.editor.history.length,2);assert.equal(photo.editor.model.src,c.original);assert.ok(photo.editor.history.every(h=>!Object.hasOwn(h,'src')));
 assert.equal(c.node('#note-photos [data-note-photo="0"] [data-tool="undo"]').disabled,false);
 await c.h.save();assert.equal(c.h.current(),null);assert.equal(c.r.findings[0].photos[0].editor.model.shapes.length,2);
 // Simulate the serialized report being reopened after a restart.
 c.r.findings=JSON.parse(JSON.stringify(c.r.findings));c.h.start();await c.h.edit(0,'undo');
 assert.equal(c.mounted[1].options.pending.shapes.length,2);assert.equal(c.mounted[1].options.undoHistory.length,2);
 c.h.savePhoto(0);assert.equal(c.h.current().draft.photos[0].editor.model.shapes.length,1);
 await c.h.edit(0,'undo');c.h.savePhoto(0);await c.h.save();
 assert.equal(c.r.findings[0].photos[0].src,c.original);assert.equal(c.r.findings[0].photos[0].editor,undefined);assert.equal(c.r.findings[0].photos[1].src,c.other);
});

test('saved rotation history survives switching photos, and cancelling the note changes no report',async()=>{
 const c=client(),before=JSON.stringify(c.r),session=c.h.start(),grid=c.node('#note-photos');
 await c.h.edit(0,'right');c.h.savePhoto(0);assert.equal(session.draft.photos[0].editor.model.turns,1);
 await c.h.edit(1,'rect');c.mounted[0].draw('rect');await c.h.edit(0,'undo');
 assert.equal(grid.writes,1);assert.equal(c.mounted[1].options.undoHistory.length,1);c.h.savePhoto(0);assert.equal(session.draft.photos[0].src,c.original);
 await c.h.close(true);assert.equal(JSON.stringify(c.r),before);
});

test('failure to save a note leaves its photo Undo available for retry',async()=>{
 const c=client(),before=JSON.stringify(c.r),session=c.h.start();await c.h.edit(0,'arrow');c.mounted[0].draw('arrow');c.failSave=true;
 await assert.rejects(c.h.save(),/Synthetic save failure/);assert.equal(c.h.current(),session);assert.equal(session.draft.photos[0].editor.history.length,1);
 assert.equal(JSON.stringify(c.r),before);
 assert.equal(c.node('#note-photos [data-note-photo="0"] [data-tool="undo"]').disabled,false);
 c.failSave=false;await c.h.save();assert.equal(c.h.current(),null);assert.equal(c.r.findings[0].photos[0].editor.history.length,1);
});

test('cancelling after a failed note save cannot leak photo edits into a later workspace save',async()=>{
 const c=client(),before=JSON.stringify(c.r);c.h.start();await c.h.edit(0,'arrow');c.mounted[0].draw('arrow');c.failSave=true;
 await assert.rejects(c.h.save(),/Synthetic save failure/);await c.h.close(true);await c.ordinarySave();
 assert.equal(JSON.stringify(c.r),before);assert.equal(JSON.stringify(c.stored.reports[0]),before);
});

test('new edits made while a note save is pending remain open and save without duplicating a note',async()=>{
 const c=client(),session=c.h.start();await c.h.edit(0,'arrow');c.mounted[0].draw('arrow');c.pauseSave=true;
 const saving=c.h.save();session.draft.text='Newer wording while saving';await c.h.close();assert.equal(c.h.current(),session);
 c.release();await saving;assert.equal(c.h.current(),session);assert.equal(c.r.findings[0].text,'Keep the narrative');assert.equal(session.draft.text,'Newer wording while saving');
 assert.match(c.node('#note-message').textContent,/Newer edits/);assert.equal(session.saving,false);
 c.pauseSave=false;await c.h.save();assert.equal(c.h.current(),null);assert.equal(c.r.findings.length,1);assert.equal(c.r.findings[0].text,'Newer wording while saving');assert.equal(c.r.findings[0].photos[0].editor.history.length,1);
});
