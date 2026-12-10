'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function environment(){
 const events=new Map(),ctx={measureText:t=>({width:t.length*10})};
 for(const name of ['clearRect','fillRect','save','restore','translate','rotate','drawImage','beginPath','moveTo','lineTo','stroke','closePath','fill','strokeRect','ellipse','fillText','setLineDash','arc'])ctx[name]=()=>{};
 const canvas={style:{},getContext:()=>ctx,toDataURL:()=> 'data:image/jpeg;base64,dGVzdA==',getBoundingClientRect:()=>({left:10,top:20,width:300,height:200}),addEventListener:(n,f)=>events.set('canvas:'+n,f),focus(){},setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}};
 const input={style:{},hidden:true,value:'',focus(){},select(){},addEventListener:(n,f)=>events.set('input:'+n,f)};
 const host={clientWidth:300,clientHeight:200,classList:{add(){},remove(){}},setAttribute(){},getBoundingClientRect:()=>({left:10,top:20,width:300,height:200}),querySelector:s=>s==='canvas'?canvas:input};
 const context=vm.createContext({module:{exports:{}},Image:class{naturalWidth=1200;naturalHeight=800;async decode(){}},ResizeObserver:class{observe(){}disconnect(){}},document:{createElement:()=>canvas}});
 vm.runInContext(fs.readFileSync(require.resolve('../app/public/photo-editor'),'utf8'),context);
 const pointer=(type,x,y)=>events.get('canvas:'+type)({button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){},stopPropagation(){}});
 return {P:context.module.exports,host,input,events,pointer};
}

test('outside-photo Undo uses the same history and saved AI group behavior without mounting an editor',async()=>{
 const c=environment(),base=c.P.model('original-evidence',1200,800);base.turns=2;base.shapes.push({type:'rect',x1:10,y1:20,x2:30,y2:40,color:'blue'});
 const earlier=c.P.annotationModel(base,[{x1:.1,y1:.1,x2:.2,y2:.2}],'earlier'),current=c.P.annotationModel(earlier,[{x1:.3,y1:.3,x2:.4,y2:.4}],'latest'),before=JSON.stringify(current);
 let edit=await c.P.undo('annotated',current);
 assert.equal(edit.model.shapes.filter(s=>s.aiRunId==='latest').length,0);assert.equal(edit.model.shapes.filter(s=>s.aiRunId==='earlier').length,1);assert.equal(JSON.stringify(current),before);assert.equal(edit.history.length,0);
 edit=await c.P.undo(edit.src,edit.model);assert.equal(JSON.stringify(edit.model),JSON.stringify(base));edit=await c.P.undo(edit.src,edit.model);assert.equal(edit.model.shapes.length,0);assert.equal(edit.model.turns,base.turns);assert.equal(await c.P.undo(edit.src,edit.model),null);assert.equal(c.events.size,0);
 const history=[earlier],changed=c.P.model('different',1200,800);edit=await c.P.undo('annotated',changed,history);assert.equal(JSON.stringify(edit.model),JSON.stringify({...earlier,src:changed.src,width:changed.width,height:changed.height}));assert.equal(history.length,1);assert.equal(edit.history.length,0);
});
test('choosing a tool adds nothing until two endpoints are set, and unfinished marks can be cancelled',async()=>{
 const c=environment(),ed=await c.P.mount(c.host,{src:'test',tool:'arrow'});assert.equal(ed.model.shapes.length,0);
 c.pointer('pointerdown',40,50);c.pointer('pointerup',40,50);assert.equal(ed.model.shapes.length,0);
 c.pointer('pointermove',220,170);c.pointer('pointerdown',220,170);c.pointer('pointerup',220,170);
 const s=ed.model.shapes[0];assert.equal(s.type,'arrow');assert.deepEqual([s.x1,s.y1,s.x2,s.y2],[120,120,840,600]);
 ed.command('line');assert.equal(ed.model.shapes.length,1);c.pointer('pointerdown',60,60);c.pointer('pointerup',60,60);ed.command('select');assert.equal(ed.model.shapes.length,1);ed.dispose();
});
test('dragging draws a shape, handles resize it, colors and Undo affect the selected mark',async()=>{
 const c=environment(),ed=await c.P.mount(c.host,{src:'test',tool:'rect'});
 c.pointer('pointerdown',40,60);c.pointer('pointermove',110,130);c.pointer('pointerup',110,130);assert.equal(ed.model.shapes.length,1);
 c.pointer('pointerdown',110,130);c.pointer('pointermove',150,150);c.pointer('pointerup',150,150);assert.equal(ed.model.shapes[0].x2,560);assert.equal(ed.model.shapes[0].y2,520);
 ed.setColor('#245c99');assert.equal(ed.model.shapes[0].color,'#245c99');ed.command('undo');assert.equal(ed.model.shapes[0].color,'#e02020');
 c.pointer('pointerdown',80,90);c.pointer('pointerup',80,90);ed.command('delete');assert.equal(ed.model.shapes.length,0);ed.dispose();
});
test('text is placed at the clicked point and entered in the photo, without a dialog',async()=>{
 const c=environment(),ed=await c.P.mount(c.host,{src:'test',tool:'text'});c.pointer('pointerdown',80,90);assert.equal(c.input.hidden,false);
 c.input.value='Leak';c.events.get('input:input')();c.events.get('input:keydown')({key:'Enter',preventDefault(){},stopPropagation(){}});
 const s=ed.model.shapes[0];assert.equal(s.text,'Leak');assert.equal(s.x1,280);assert.equal(s.y1,280);assert.equal(c.input.hidden,true);ed.flush();ed.dispose();
});

test('Undo history follows a photo across rotations and remounting',async()=>{
 const c=environment();let saved;
 const rotated=await c.P.turn('test',1);
 assert.equal(rotated.model.turns,1);assert.equal(rotated.history.length,1);
 let ed=await c.P.mount(c.host,{src:'test',pending:rotated.model,undoHistory:rotated.history,tool:'arrow',onChange:value=>saved=value});
 c.pointer('pointerdown',40,50);c.pointer('pointermove',150,150);c.pointer('pointerup',150,150);
 assert.equal(ed.model.shapes[0].color,c.P.RED);assert.equal(saved.history.length,2);ed.flush();ed.dispose();
 ed=await c.P.mount(c.host,{src:'test',pending:saved.model,undoHistory:saved.history,onChange:value=>saved=value});
 ed.command('undo');assert.equal(ed.model.shapes.length,0);assert.equal(ed.model.turns,1);
 ed.command('undo');assert.equal(ed.model.turns,0);assert.equal(saved.history.length,0);ed.dispose();
});

test('arrow row is one red mark with adjustable height, rotation, move and undo',async()=>{
 const c=environment();let saved;const ed=await c.P.mount(c.host,{src:'test',tool:'arrow-row',onChange:value=>saved=value});
 c.pointer('pointerdown',70,160);c.pointer('pointermove',250,160);c.pointer('pointerup',250,160);
 let s=ed.model.shapes[0];assert.equal(s.type,'arrow-row');assert.equal(s.color,c.P.RED);assert.equal(c.P.arrowGroup(s).arrows.length,7);assert.equal(saved.model.shapes.length,1);
 const point=p=>({x:10+p.x*.25,y:20+p.y*.25});
 let h=point(c.P.groupHandles(s,ed.model,.25).find(p=>p.name==='height'));c.pointer('pointerdown',h.x,h.y);c.pointer('pointermove',h.x,h.y-15);c.pointer('pointerup',h.x,h.y-15);
 s=ed.model.shapes[0];const height=c.P.arrowGroup(s).height;assert.ok(height>270);assert.equal(s.x1,240);assert.equal(s.x2,960);
 const g=c.P.arrowGroup(s),rotate=c.P.groupHandles(s,ed.model,.25).find(p=>p.name==='rotate'),start=point(rotate),end=point({x:g.center.x-(rotate.y-g.center.y),y:g.center.y+(rotate.x-g.center.x)});
 c.pointer('pointerdown',start.x,start.y);c.pointer('pointermove',end.x,end.y);c.pointer('pointerup',end.x,end.y);
 s=ed.model.shapes[0];assert.ok(Math.abs(s.x2-s.x1)<.001);assert.ok(Math.abs(c.P.arrowGroup(s).height-height)<.001);assert.equal(saved.model.shapes.length,1);
 const b=c.P.bounds(s);assert.ok(b.left>=0&&b.right<=1200&&b.top>=0&&b.bottom<=800);
 ed.command('undo');assert.ok(Math.abs(ed.model.shapes[0].y2-ed.model.shapes[0].y1)<.001);assert.equal(c.P.arrowGroup(ed.model.shapes[0]).height,height);
 ed.command('undo');assert.equal(c.P.arrowGroup(ed.model.shapes[0]).height,720*.32);ed.command('undo');assert.equal(ed.model.shapes.length,0);ed.dispose();
});

test('end arrows and a line coexist; remount, rotation and cancelled edits preserve marks',async()=>{
 const c=environment();let saved;let ed=await c.P.mount(c.host,{src:'test',tool:'end-arrows',onChange:value=>saved=value});
 c.pointer('pointerdown',70,140);c.pointer('pointermove',230,140);c.pointer('pointerup',230,140);assert.equal(c.P.arrowGroup(ed.model.shapes[0]).arrows.length,2);
 const before=JSON.stringify(ed.model);c.pointer('pointerdown',230,140);c.pointer('pointermove',200,170);c.events.get('canvas:pointercancel')();assert.equal(JSON.stringify(ed.model),before);
 ed.command('line');c.pointer('pointerdown',60,60);c.pointer('pointermove',200,90);c.pointer('pointerup',200,90);assert.equal(ed.model.shapes.length,2);assert.equal(ed.model.shapes[1].type,'line');assert.equal(ed.model.shapes[1].color,c.P.RED);
 ed.flush();ed.dispose();ed=await c.P.mount(c.host,{src:'test',pending:saved.model,undoHistory:saved.history,onChange:value=>saved=value});
 ed.command('right');assert.equal(ed.model.turns,1);assert.equal(ed.model.shapes[0].type,'end-arrows');ed.command('undo');assert.equal(ed.model.turns,0);ed.command('undo');assert.equal(ed.model.shapes.length,1);ed.dispose();
});

for(const type of ['arrow','arrow-row','text'])test(`a preview click selects a restored ${type} for direct move, resize and Undo at every photo rotation`,async()=>{
 for(let turns=0;turns<4;turns++){
  const c=environment(),pending=c.P.model('test',1200,800);pending.turns=turns;
  const shape={type,x1:200,y1:300,x2:800,y2:300,color:c.P.RED,...(type==='arrow-row'?{height:120}:type==='text'?{y1:250,y2:380,text:'Leak',fontSize:50}:{})};pending.shapes.push(shape);
  let status,saved,changes=0;const ed=await c.P.mount(c.host,{src:'test',pending,onState:value=>status=value,onChange:value=>{saved=value;changes++;}}),before=JSON.stringify(ed.model);
  const normalized=p=>{const v=c.P.toView(p,pending),d=c.P.size(pending);return {x:v.x/d.width,y:v.y/d.height};},screen=p=>{const n=normalized(p);return {x:10+n.x*300,y:20+n.y*200};};
  const center=type==='arrow-row'?c.P.arrowGroup(shape).center:{x:(shape.x1+shape.x2)/2,y:(shape.y1+shape.y2)/2};
  ed.selectAt(normalized(center));assert.equal(status.selected,true);assert.equal(status.tool,'select');assert.equal(status.canUndo,true);assert.equal(changes,0);assert.equal(JSON.stringify(ed.model),before);
  let start=screen(center),end=screen({x:center.x+40,y:center.y+24});c.pointer('pointerdown',start.x,start.y);c.pointer('pointermove',end.x,end.y);c.pointer('pointerup',end.x,end.y);
  let actual=ed.model.shapes[0];assert.ok(Math.abs(actual.x1-shape.x1-40)<.001);assert.ok(Math.abs(actual.y1-shape.y1-24)<.001);assert.equal(saved.history.length,1);
  ed.command('undo');assert.equal(JSON.stringify(ed.model),before);
  const endpoint={x:shape.x2,y:shape.y2};ed.selectAt(normalized(endpoint));start=screen(endpoint);end=screen({x:endpoint.x+40,y:endpoint.y+24});c.pointer('pointerdown',start.x,start.y);c.pointer('pointermove',end.x,end.y);c.pointer('pointerup',end.x,end.y);
  actual=ed.model.shapes[0];assert.equal(actual.x1,shape.x1);assert.equal(actual.y1,shape.y1);assert.ok(Math.abs(actual.x2-shape.x2-40)<.001);assert.ok(Math.abs(actual.y2-shape.y2-24)<.001);
  ed.command('undo');assert.equal(JSON.stringify(ed.model),before);ed.dispose();
 }
});

test('Undo removes retained legacy manual marks without inventing earlier positions or image data',async()=>{
 const c=environment(),plain=c.P.model('original-evidence',1200,800);c.P.add(plain,'arrow');
 assert.equal(c.P.canUndo(),false);assert.equal(c.P.canUndo(plain),true);assert.equal(c.P.canUndo(plain,[plain]),true);
 plain.shapes[0].aiRunId='';assert.equal(c.P.canUndo(plain),true);
 let status,changes=0;const ed=await c.P.mount(c.host,{src:'flattened-preview',pending:plain,onState:value=>status=value,onChange:()=>changes++});
 assert.equal(status.canUndo,true);ed.command('undo');assert.equal(changes,1);assert.equal(ed.model.shapes.length,0);assert.equal(ed.model.src,'original-evidence');assert.equal(status.canUndo,false);ed.command('undo');assert.equal(changes,1);ed.dispose();
 const tagged=c.P.annotationModel(plain,[{x1:.2,y1:.2,x2:.4,y2:.4}],'saved-run');assert.equal(c.P.canUndo(tagged),true);
});

test('saved marks without history undo newest manual marks then AI groups while retaining rotation and original evidence',async()=>{
 const c=environment(),base=c.P.model('original-evidence',1200,800);base.turns=3;c.P.add(base,'rect');
 let pending=c.P.annotationModel(base,[{x1:.2,y1:.2,x2:.4,y2:.4}],'earlier-run');
 pending=c.P.annotationModel(pending,[{x1:.3,y1:.2,x2:.5,y2:.4},{x1:.5,y1:.5,x2:.7,y2:.7}],'latest-run');c.P.add(pending,'arrow');
 const original=JSON.stringify(pending);let status,saved,changes=0;
 let ed=await c.P.mount(c.host,{src:'saved-flattened-preview',pending:JSON.parse(original),onState:value=>status=value,onChange:value=>{saved=value;changes++;}});
 assert.equal(status.canUndo,true);ed.command('undo');assert.equal(ed.model.shapes.length,4);assert.equal(ed.model.shapes.filter(s=>s.aiRunId==='latest-run').length,2);assert.equal(saved.history.length,0);
 ed.dispose();ed=await c.P.mount(c.host,{src:saved.src,pending:saved.model,onState:value=>status=value,onChange:value=>{saved=value;changes++;}});
 c.events.get('canvas:keydown')({key:'z',ctrlKey:true,preventDefault(){}});
 assert.equal(ed.model.shapes.filter(s=>s.aiRunId==='latest-run').length,0);assert.equal(ed.model.shapes.filter(s=>s.aiRunId==='earlier-run').length,1);assert.equal(status.canUndo,true);
 ed.command('undo');assert.equal(JSON.stringify(ed.model),JSON.stringify(base));assert.equal(changes,3);assert.equal(status.canUndo,true);
 ed.command('undo');assert.equal(ed.model.shapes.length,0);assert.equal(ed.model.turns,3);assert.equal(ed.model.src,'original-evidence');assert.equal(status.canUndo,false);assert.equal(JSON.stringify(pending),original);ed.dispose();
 ed=await c.P.mount(c.host,{src:saved.src,pending:saved.model,onState:value=>status=value});assert.equal(status.canUndo,false);ed.dispose();
});

test('Undo consumes current manual edits and rotations before removing saved AI arrows',async()=>{
 const c=environment(),base=c.P.model('original-evidence',1200,800);c.P.add(base,'circle');
 const pending=c.P.annotationModel(base,[{x1:.2,y1:.2,x2:.4,y2:.4}],'saved-run');let status,saved;
 const ed=await c.P.mount(c.host,{src:'saved-preview',pending,tool:'rect',onState:value=>status=value,onChange:value=>saved=value});
 c.pointer('pointerdown',40,60);c.pointer('pointermove',110,130);c.pointer('pointerup',110,130);ed.command('right');assert.equal(saved.history.length,2);
 ed.command('undo');assert.equal(ed.model.turns,0);assert.equal(ed.model.shapes.length,3);assert.equal(saved.history.length,1);
 ed.command('undo');assert.equal(JSON.stringify(ed.model),JSON.stringify(pending));assert.equal(saved.history.length,0);assert.equal(status.canUndo,true);
 ed.command('undo');assert.equal(JSON.stringify(ed.model),JSON.stringify(base));assert.equal(saved.history.length,0);assert.equal(status.canUndo,true);ed.dispose();
});

test('clearing AI annotations sanitizes every undo snapshot so neither Undo path restores them',async()=>{
 const c=environment(),base=c.P.model('original-evidence',1200,800);c.P.add(base,'circle');
 const annotated=await c.P.annotate('original-evidence',[{x1:.2,y1:.2,x2:.4,y2:.4}],base,[],'run-to-clear');let saved,status;
 let ed=await c.P.mount(c.host,{src:annotated.src,pending:annotated.model,undoHistory:annotated.history,tool:'rect',onChange:value=>saved=value});
 c.pointer('pointerdown',40,60);c.pointer('pointermove',110,130);c.pointer('pointerup',110,130);ed.dispose();
 const cleared=await c.P.clearAnnotation(saved.src,saved.model,saved.history,'run-to-clear');assert.equal(cleared.history.length,1);assert.ok(cleared.history.every(m=>m.shapes.every(s=>!s.aiRunId)));
 ed=await c.P.mount(c.host,{src:cleared.src,pending:cleared.model,undoHistory:cleared.history,onState:value=>status=value});
 ed.command('undo');assert.ok(ed.model.shapes.every(s=>!s.aiRunId));
 assert.equal(JSON.stringify(ed.model),JSON.stringify(base));assert.equal(status.canUndo,true);ed.command('undo');assert.equal(ed.model.shapes.length,0);assert.equal(status.canUndo,false);ed.dispose();
});

test('compact saved history restores manual, AI and rotation changes in one sequence after JSON reload',async()=>{
 const c=environment(),source='single-original-source';let edit,saved;
 let ed=await c.P.mount(c.host,{src:source,tool:'line',onChange:value=>edit=value});
 c.pointer('pointerdown',40,60);c.pointer('pointermove',110,130);c.pointer('pointerup',110,130);ed.dispose();
 const manual=JSON.stringify(edit.model.shapes);
 edit=await c.P.annotate(edit.src,[{x1:.2,y1:.2,x2:.4,y2:.4},{x1:.5,y1:.5,x2:.7,y2:.7}],edit.model,edit.history,'shared-run');
 ed=await c.P.mount(c.host,{src:edit.src,pending:edit.model,undoHistory:edit.history,tool:'rect',onChange:value=>edit=value});
 c.pointer('pointerdown',60,80);c.pointer('pointermove',150,150);c.pointer('pointerup',150,150);ed.command('right');ed.flush();ed.dispose();
 saved=JSON.parse(JSON.stringify({editModel:edit.model,editHistory:c.P.savedHistory(edit.history)}));
 assert.equal(saved.editHistory.length,4);assert.ok(saved.editHistory.every(h=>Object.keys(h).sort().join(',')==='shapes,turns'));assert.equal(JSON.stringify(saved.editHistory).includes(source),false);
 const restored=c.P.history(saved.editModel,saved.editHistory);restored[0].shapes.push({type:'circle'});assert.equal(saved.editHistory[0].shapes.length,0,'restored history is detached');
 ed=await c.P.mount(c.host,{src:edit.src,pending:saved.editModel,undoHistory:c.P.history(saved.editModel,saved.editHistory),onChange:value=>edit=value});
 ed.command('undo');assert.equal(ed.model.turns,0);assert.equal(ed.model.shapes.length,4);ed.dispose();
 edit=await c.P.undo(edit.src,edit.model,edit.history);assert.equal(edit.model.shapes.length,3);
 edit=await c.P.undo(edit.src,edit.model,edit.history);assert.equal(JSON.stringify(edit.model.shapes),manual);
 ed=await c.P.mount(c.host,{src:edit.src,pending:edit.model,undoHistory:edit.history});ed.command('undo');assert.equal(ed.model.shapes.length,0);assert.equal(ed.model.src,source);ed.dispose();
 const bounded=c.P.savedHistory(Array.from({length:75},(_,i)=>({...saved.editModel,turns:i%4,shapes:[]})));assert.equal(bounded.length,50);assert.equal(bounded[0].turns,25%4);
});

test('selecting a mark without changing it does not consume an Undo step',async()=>{
 const c=environment();let saved;const ed=await c.P.mount(c.host,{src:'test',tool:'line',onChange:value=>saved=value});
 c.pointer('pointerdown',50,70);c.pointer('pointermove',150,170);c.pointer('pointerup',150,170);assert.equal(saved.history.length,1);
 c.pointer('pointerdown',100,120);c.pointer('pointerup',100,120);assert.equal(saved.history.length,1);
 ed.command('undo');assert.equal(ed.model.shapes.length,0);assert.equal(saved.history.length,0);ed.dispose();
});

test('AI clearing and legacy duplicate snapshots never leave a visually empty Undo step',async()=>{
 const c=environment(),empty=c.P.model('source',1200,800),manual=c.P.model('source',1200,800);c.P.add(manual,'rect');
 const ai=await c.P.annotate('source',[{x1:.2,y1:.2,x2:.4,y2:.4}],manual,[empty],'run-to-clear');
 const cleared=await c.P.clearAnnotation(ai.src,ai.model,[...ai.history,ai.model,ai.model],'run-to-clear');
 assert.equal(cleared.history.length,1);assert.equal(cleared.history[0].shapes.length,0);assert.equal(c.P.canUndo(cleared.model,cleared.history),true);
 const edit=await c.P.undo(cleared.src,cleared.model,[...cleared.history,cleared.model,cleared.model]);assert.equal(edit.model.shapes.length,0);assert.equal(edit.history.length,0);
 assert.equal(c.P.canUndo(empty,[empty,empty]),false);assert.equal(c.P.history(empty,c.P.savedHistory([empty,empty])).length,0);
 assert.equal(await c.P.undo('source',empty,[empty,empty]),null);
});
