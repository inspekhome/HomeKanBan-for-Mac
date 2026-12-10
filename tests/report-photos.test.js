'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../app/public/notes.js'),'utf8').split('// A note is edited as a local draft')[0];
const P=require('../app/public/photo-editor');
function setup({delay=false,ai=false,pending=false,delayUndo=false}={}){
 const photos=[{src:'original-1',caption:'First'},{src:'original-2',caption:'Second'}],finding={id:'finding',photos},r={findings:[finding],status:'final'},state={reports:[r]},mounted=[],cards=[];let saves=0,changes=0,failSave=false;
 const clone=value=>JSON.parse(JSON.stringify(value)),suggestion=clone(finding),activePhotos=pending?suggestion.photos:photos;
 if(ai){activePhotos[0].src='AI annotated';activePhotos[0].originalSrc='original-1';activePhotos[0].editModel={src:'original-1',turns:1,shapes:[{type:'rect',color:'blue'},{type:'arrow',aiRunId:'run-1'}]};}
 let refreshes=0,undoCalls=0,resolveUndo;
 function card(index){
  const buttons=new Map(['open','quick-undo','select','left','right','arrow','line','arrow-row','rect','circle','text','undo','delete','save'].map(name=>[name,{dataset:{reportPhoto:name},disabled:false,attrs:{},setAttribute(k,v){this.attrs[k]=v;}}]));
  const img={src:activePhotos[index].src},host={clientHeight:300,innerHTML:''},hint={textContent:''},panel={hidden:true,innerHTML:'',querySelectorAll:()=>[...buttons.values()].filter(b=>!['open','quick-undo'].includes(b.dataset.reportPhoto))};
  const c={dataset:{photoFinding:'finding',photoIndex:String(index)},isConnected:true,classList:{add(){},remove(){}},querySelectorAll:()=>[...buttons.values()],querySelector(selector){if(selector==='.report-photo-surface')return host;if(selector==='.report-photo-surface img')return img;if(selector==='.report-photo-controls')return panel;if(selector==='.report-photo-hint')return hint;return buttons.get(selector.includes('quick-undo')?'quick-undo':'open');}};
  cards.push(c);return {c,buttons,img,host,panel};
 }
 const a=card(0),b=card(1),linked=card(0);
 const context=vm.createContext({state,clone,route:'editor',report:()=>r,e:s=>s,changed(){changes++;},async saveNow(){saves++;if(failSave)throw Error('Disk full');},toast(){},document:{addEventListener(){},querySelectorAll:()=>cards},...(pending?{ReportAI:{finding:f=>f===finding?suggestion:f,isPending:f=>f===finding,refresh(){refreshes++;}}}:{}),PhotoEditor:{...P,icon:()=>'<svg></svg>',async undo(src,model,history=[]){undoCalls++;if(delayUndo)await new Promise(resolve=>{resolveUndo=resolve;});if(history.length)return {src:'undo-result',model:{...clone(model),...clone(history.at(-1))},history:history.slice(0,-1)};if(!model?.shapes.length)return null;const last=model.shapes.at(-1);return {src:'undo-result',model:{...clone(model),shapes:last.aiRunId?model.shapes.filter(s=>s.aiRunId!==last.aiRunId):model.shapes.slice(0,-1)},history:[]};},mount(host,options){const m={host,options,flushed:0,disposed:0,command:null,flush(){this.flushed++;},dispose(){this.disposed++;}};m.command=name=>{if(name==='undo')options.onChange({src:'undo-result',model:options.pending?{...clone(options.pending),shapes:options.pending.shapes.filter(s=>!s.aiRunId)}:undefined,history:[]});};mounted.push(m);options.onState({tool:'select',canUndo:P.canUndo(options.pending,options.undoHistory),selected:false});if(delay)return new Promise(resolve=>{m.resolve=()=>resolve(m);});return Promise.resolve(m);}}});
 vm.runInContext(source,context);const api=vm.runInContext('ReportPhotos',context);
 return {api,a,b,linked,photos,activePhotos,finding,r,state,mounted,get saves(){return saves;},get changes(){return changes;},get refreshes(){return refreshes;},get undoCalls(){return undoCalls;},resolveUndo(){resolveUndo();},set failSave(value){failSave=value;}};
}

test('multiple photos stay independent, share linked previews, and saving one leaves the other open',async()=>{
 const t=setup();await t.api.open(t.a.c);await t.api.open(t.b.c);
 t.mounted[0].options.onChange({src:'arrow'});t.mounted[1].options.onChange({src:'circle'});
 assert.deepEqual(t.photos.map(p=>p.src),['original-1','original-2']);assert.equal(t.changes,2);t.api.flushAll();assert.deepEqual(t.photos.map(p=>p.src),['arrow','circle']);assert.equal(t.linked.img.src,'arrow');assert.equal(t.r.status,'draft');assert.equal(t.changes,4);
 await t.api.activate(t.a.c,'save');assert.equal(t.saves,1);assert.equal(t.a.panel.hidden,true);assert.equal(t.b.panel.hidden,false);assert.equal(t.mounted[1].disposed,0);
 await t.api.activate(t.b.c,'undo');t.api.flushAll();assert.equal(t.photos[1].src,'undo-result');assert.equal(t.photos[0].src,'arrow');
});
test('opening the same photo in the other report view retires its old writer',async()=>{
 const t=setup();await t.api.open(t.a.c);t.mounted[0].options.onChange({src:'arrow'});await t.api.open(t.linked.c);
 assert.equal(t.mounted[0].disposed,1);assert.equal(t.a.panel.hidden,true);assert.equal(t.mounted[1].options.src,'arrow');
 t.mounted[0].options.onChange({src:'stale'});assert.equal(t.photos[0].src,'arrow');t.mounted[1].options.onChange({src:'new'});t.api.flushAll();assert.equal(t.photos[0].src,'new');
});
test('opening Edit Note flushes that finding before the draft can be cloned',async()=>{
 const t=setup();await t.api.open(t.a.c);await t.api.open(t.b.c);t.mounted[0].flush=()=>t.mounted[0].options.onChange({src:'finished-text'});
 t.api.closeFinding('finding');assert.equal(t.photos[0].src,'finished-text');assert.equal(t.a.panel.hidden,true);assert.equal(t.b.panel.hidden,true);assert.equal(t.mounted[0].disposed,1);
});
test('save failure keeps the editor and marks for retry',async()=>{
 const t=setup();await t.api.open(t.a.c);t.mounted[0].options.onChange({src:'arrow'});t.failSave=true;
 await assert.rejects(t.api.activate(t.a.c,'save'),/Disk full/);assert.equal(t.a.panel.hidden,false);assert.equal(t.photos[0].src,'arrow');assert.equal(t.mounted[0].disposed,0);
 t.failSave=false;await t.api.activate(t.a.c,'save');assert.equal(t.a.panel.hidden,true);assert.equal(t.saves,2);
});
test('closing during image loading cancels the session without applying a late callback',async()=>{
 const t=setup({delay:true}),opening=t.api.open(t.a.c);t.api.closeWithin({contains:c=>c===t.a.c});t.mounted[0].resolve();await opening;
 assert.equal(t.mounted[0].disposed,1);t.mounted[0].options.onChange({src:'late'});assert.equal(t.photos[0].src,'original-1');assert.equal(t.changes,0);
});
test('deleted notes and replaced photo records cannot receive stale editor writes',async()=>{
 const t=setup();await t.api.open(t.a.c);t.finding.photos[0]={src:'replacement'};t.mounted[0].options.onChange({src:'stale'});assert.equal(t.changes,0);assert.equal(t.photos[0].src,'replacement');
 await t.api.open(t.b.c);t.r.findings=[];t.mounted[1].options.onChange({src:'deleted'});assert.equal(t.photos[1].src,'original-2');assert.equal(t.changes,0);
});
test('opening and closing an unchanged photo does not rewrite or recompress it',async()=>{
 const t=setup();await t.api.open(t.a.c);await t.api.activate(t.a.c,'save');assert.equal(t.photos[0].src,'original-1');assert.equal(t.changes,0);
});

test('saved AI arrows can be undone immediately after opening report photo tools',async()=>{
 const t=setup({ai:true});await t.api.open(t.a.c);
 assert.equal(t.a.buttons.get('undo').disabled,false);await t.api.activate(t.a.c,'undo');t.api.flushAll();
 assert.equal(t.photos[0].src,'undo-result');assert.deepEqual(t.photos[0].editModel.shapes,[{type:'rect',color:'blue'}]);assert.equal(t.photos[0].originalSrc,'original-1');
 const plain=setup();await plain.api.open(plain.a.c);assert.equal(plain.a.buttons.get('undo').disabled,true);
});

test('outside Undo changes only its photo and linked previews without opening tools',async()=>{
 const t=setup({ai:true});await t.api.activate(t.a.c,'quick-undo');
 assert.equal(t.mounted.length,0);assert.equal(t.a.panel.hidden,true);assert.equal(t.photos[0].src,'undo-result');assert.equal(t.linked.img.src,'undo-result');assert.equal(t.photos[1].src,'original-2');
 assert.equal(t.photos[0].originalSrc,'original-1');assert.equal(t.photos[0].editModel.turns,1);assert.deepEqual(t.photos[0].editModel.shapes,[{type:'rect',color:'blue'}]);
 assert.equal(t.a.buttons.get('quick-undo').disabled,false);assert.equal(t.linked.buttons.get('quick-undo').disabled,false);assert.equal(t.changes,1);assert.equal(t.saves,0);
});

test('outside Undo uses the same active linked editor without replacing its history',async()=>{
 const t=setup({ai:true});await t.api.open(t.linked.c);await t.api.activate(t.a.c,'quick-undo');t.api.flushAll();
 assert.equal(t.undoCalls,0);assert.equal(t.photos[0].src,'undo-result');assert.equal(t.mounted[0].disposed,0);assert.equal(t.linked.panel.hidden,false);
});

test('pending AI previews support outside and inside Undo without committing report data',async()=>{
 for(const external of [false,true]){
  const t=setup({ai:true,pending:true});
  if(external)await t.api.activate(t.a.c,'quick-undo');else{await t.api.open(t.a.c);assert.equal(t.a.buttons.get('undo').disabled,false);await t.api.activate(t.a.c,'undo');await t.api.activate(t.a.c,'save');}
  assert.equal(t.activePhotos[0].src,'undo-result');assert.equal(t.photos[0].src,'original-1');assert.equal(t.photos[0].editModel,undefined);assert.equal(t.saves,0);assert.equal(t.changes,0);assert.ok(t.refreshes>0);assert.equal(t.a.panel.hidden,true);
 }
});

test('outside Undo ignores duplicate clicks and late results for removed photos',async()=>{
 const t=setup({ai:true,delayUndo:true}),undo=t.api.activate(t.a.c,'quick-undo');
 assert.equal(t.a.buttons.get('quick-undo').disabled,true);await t.api.activate(t.linked.c,'quick-undo');assert.equal(t.undoCalls,1);
 t.finding.photos[0]={src:'replacement'};t.resolveUndo();await undo;assert.equal(t.photos[0].src,'replacement');assert.equal(t.changes,0);
});

test('manual photo editing saves its vector model and restores Undo after Save photo and reopen',async()=>{
 const t=setup(),before=P.model('original-1',800,600),after=structuredClone(before);after.shapes.push({type:'rect',x1:10,y1:20,x2:100,y2:90});
 await t.api.open(t.a.c);t.mounted[0].options.onChange({src:'manual-rectangle',model:after,history:[before]});await t.api.activate(t.a.c,'save');
 assert.deepEqual(t.photos[0].editModel||t.photos[0].editor?.model,after);assert.deepEqual(t.photos[0].editHistory||t.photos[0].editor?.history,P.savedHistory([before]));assert.equal(t.photos[0].originalSrc,undefined,'Manual editing must not be mistaken for a legacy AI pass');
 await t.api.open(t.a.c);assert.deepEqual(t.mounted[1].options.undoHistory,P.savedHistory([before]));assert.equal(t.a.buttons.get('undo').disabled,false);t.api.closeFinding('finding');
 await t.api.activate(t.a.c,'quick-undo');assert.equal(t.photos[0].src,'undo-result');assert.equal(t.photos[0].editor,undefined);assert.equal(t.photos[0].editModel,undefined);assert.equal(t.a.buttons.get('quick-undo').disabled,true);
});

test('same-pixel Undo still persists a changed model and consumes its checkpoint',async()=>{
 const t=setup(),m=P.model('original-1',800,600),before={...m,turns:1};t.photos[0].editModel=m;t.photos[0].editHistory=P.savedHistory([before]);t.photos[0].src='undo-result';
 await t.api.activate(t.a.c,'quick-undo');assert.equal(t.photos[0].src,'undo-result');assert.equal(t.photos[0].editModel.turns,1);assert.deepEqual(t.photos[0].editHistory,[]);assert.equal(t.changes,1);assert.equal(t.a.buttons.get('quick-undo').disabled,true);
});

test('pending batch photo changes keep manual Undo history without entering the autosaved report',async()=>{
 const t=setup({ai:true,pending:true}),before=structuredClone(t.activePhotos[0].editModel),after=structuredClone(before);after.shapes.push({type:'circle',x1:10,y1:10,x2:30,y2:40});
 await t.api.open(t.a.c);t.mounted[0].options.onChange({src:'manual-over-AI',model:after,history:[before]});await t.api.activate(t.a.c,'save');
 assert.deepEqual(t.activePhotos[0].editHistory,P.savedHistory([before]));assert.equal(t.photos[0].editHistory,undefined);assert.equal(t.changes,0);assert.equal(t.saves,0);
 await t.api.activate(t.a.c,'quick-undo');assert.deepEqual(t.activePhotos[0].editModel,before);assert.equal(t.activePhotos[0].editModel.shapes.filter(s=>s.aiRunId).length,1);assert.equal(t.photos[0].src,'original-1');
});

test('report gestures defer JPEG creation until saving, and saved Undo metadata reopens in linked views',async()=>{
 const t=setup();await t.api.open(t.a.c);let encodes=0;
 const model={src:'original-1',width:640,height:360,turns:0,shapes:[{type:'arrow',x1:10,y1:10,x2:100,y2:100}]},history=[{turns:0,shapes:[]}];
 t.mounted[0].options.onChange({model,history,get src(){encodes++;return 'arrow';}});
 assert.equal(encodes,0);assert.equal(t.photos[0].src,'original-1');
 t.api.flushAll();assert.equal(encodes,1);assert.equal(t.mounted[0].flushed,0);assert.equal(t.photos[0].editor.model.src,'original-1');assert.equal(t.photos[0].editor.history.length,1);assert.equal(t.linked.img.src,'arrow');
 t.api.flushAll();assert.equal(encodes,1);
 await t.api.activate(t.a.c,'save');await t.api.open(t.linked.c);
 assert.deepEqual(t.mounted[1].options.pending,model);assert.deepEqual(t.mounted[1].options.undoHistory,history);assert.equal(t.mounted[1].options.renderedSrc,'arrow');assert.equal(t.linked.buttons.get('undo').disabled,false);
});

test('a failed report photo render keeps its pending editable model for a later save retry',async()=>{
 const t=setup();await t.api.open(t.a.c);let shouldFail=true;
 const model=P.model('original-1',640,360),before=structuredClone(model);model.shapes.push({type:'rect',x1:10,y1:10,x2:90,y2:70});
 t.mounted[0].options.onChange({model,history:[before],get src(){if(shouldFail)throw Error('Synthetic image encoding failure');return 'retry-rendered';}});
 assert.throws(()=>t.api.flushAll(),/Synthetic image encoding failure/);assert.equal(t.photos[0].src,'original-1');assert.equal(t.photos[0].editor,undefined);
 shouldFail=false;t.api.flushAll();assert.equal(t.photos[0].src,'retry-rendered');assert.deepEqual(t.photos[0].editor.model,model);assert.deepEqual(t.photos[0].editor.history,P.savedHistory([before]));assert.equal(t.linked.img.src,'retry-rendered');
});
