'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');

function environment(){
 const events=new Map(),frames=new Map(),counts={encodes:0,paints:0,widthWrites:0,heightWrites:0},loaded=[];let frameId=0;
 const context2d={measureText:t=>({width:t.length*10})};
 for(const name of ['clearRect','fillRect','save','restore','translate','rotate','drawImage','beginPath','moveTo','lineTo','stroke','closePath','fill','strokeRect','ellipse','fillText','setLineDash','arc'])context2d[name]=()=>{if(name==='drawImage')counts.paints++;};
 function canvas(preview=false){let width=300,height=150;return {
  style:{},getContext:()=>context2d,
  get width(){return width;},set width(value){width=value;if(preview)counts.widthWrites++;},
  get height(){return height;},set height(value){height=value;if(preview)counts.heightWrites++;},
  toDataURL(){counts.encodes++;return 'data:image/jpeg;base64,'+Buffer.from('render-'+counts.encodes).toString('base64');},
  getBoundingClientRect:()=>({left:10,top:20,width:300,height:200}),
  addEventListener:(name,fn)=>events.set('canvas:'+name,fn),focus(){},setPointerCapture(){},hasPointerCapture:()=>false,releasePointerCapture(){}
 };}
 const preview=canvas(true),input={style:{},hidden:true,value:'',focus(){},select(){},addEventListener:(n,f)=>events.set('input:'+n,f)};
 const host={clientWidth:300,clientHeight:200,classList:{add(){},remove(){}},setAttribute(){},getBoundingClientRect:()=>({left:10,top:20,width:300,height:200}),querySelector:s=>s==='canvas'?preview:input};
 const context=vm.createContext({module:{exports:{}},Image:class{naturalWidth=1200;naturalHeight=800;set src(value){loaded.push(value);}async decode(){}},ResizeObserver:class{observe(){}disconnect(){}},document:{createElement:()=>canvas()},requestAnimationFrame:callback=>{frames.set(++frameId,callback);return frameId;},cancelAnimationFrame:id=>frames.delete(id)});
 vm.runInContext(fs.readFileSync(require.resolve('../app/public/photo-editor'),'utf8'),context);
 const pointer=(type,x,y)=>events.get('canvas:'+type)({button:0,pointerId:1,clientX:x,clientY:y,preventDefault(){},stopPropagation(){}});
 const key=(target,key,extra={})=>events.get(target+':keydown')({key,preventDefault(){},stopPropagation(){},...extra});
 const draw=(editor,type='arrow')=>{editor.command(type);pointer('pointerdown',40,50);pointer('pointermove',200,150);pointer('pointerup',200,150);};
 const frame=()=>{const work=[...frames.values()];frames.clear();for(const callback of work)callback();};
 return {P:context.module.exports,host,input,events,pointer,key,draw,frame,frames,counts,loaded};
}

test('drawing avoids JPEG work, coalesces moves, and repeated flush reuses one encoding',async()=>{
 const c=environment();let changes=0,latest;
 const editor=await c.P.mount(c.host,{src:'original',tool:'arrow',onChange:edit=>{changes++;latest=edit;}});
 c.pointer('pointerdown',40,50);const paints=c.counts.paints;
 for(let i=0;i<20;i++)c.pointer('pointermove',100+i,100+i);
 assert.equal(c.counts.paints,paints);assert.equal(c.frames.size,1);c.frame();assert.equal(c.counts.paints,paints+1);
 c.pointer('pointerup',200,150);assert.equal(changes,1);assert.equal(c.counts.encodes,0);
 assert.equal(c.counts.widthWrites,1);assert.equal(c.counts.heightWrites,1);
 const first=editor.flush();assert.equal(first,latest);assert.equal(c.counts.encodes,1);
 assert.equal(editor.flush().src,first.src);assert.equal(latest.src,first.src);assert.equal(c.counts.encodes,1);assert.equal(changes,1);
 editor.dispose();
});

test('saved editor metadata keeps Undo through a JSON round trip and remount',async()=>{
 const c=environment(),original='data:image/jpeg;base64,b3JpZ2luYWw=';let last;
 let editor=await c.P.mount(c.host,{src:original,onChange:edit=>last=edit});
 c.draw(editor,'arrow');c.draw(editor,'rect');editor.setColor('#226b43');editor.command('left');
 const edit=editor.flush(),saved=JSON.parse(JSON.stringify({src:edit.src,editor:{version:1,model:edit.model,history:edit.history}}));
 assert.equal(saved.editor.history.length,4);assert.ok(saved.editor.history.every(s=>!Object.hasOwn(s,'src')&&!Object.hasOwn(s,'width')&&!Object.hasOwn(s,'height')));
 const encoded=c.counts.encodes;editor.dispose();
 editor=await c.P.mount(c.host,{src:saved.src,pending:saved.editor.model,undoHistory:saved.editor.history,renderedSrc:saved.src,onChange:edit=>last=edit});
 assert.equal(c.loaded.at(-1),original,'The editor decodes the retained base photo, not the flattened marked image.');
 assert.equal(editor.dirty,false);assert.equal(editor.flush().src,saved.src);assert.equal(c.counts.encodes,encoded);
 editor.command('undo');assert.equal(editor.model.turns,0);assert.equal(editor.model.shapes.length,2);
 editor.command('undo');assert.equal(editor.model.shapes[1].color,c.P.RED);
 editor.command('undo');assert.equal(editor.model.shapes.length,1);assert.equal(editor.model.shapes[0].type,'arrow');
 editor.command('undo');assert.equal(editor.model.shapes.length,0);assert.equal(last.history.length,0);
 assert.equal(editor.flush().src,original,'Undo all restores the original bytes exactly.');assert.equal(c.counts.encodes,encoded);
 editor.dispose();
});

test('Undo history stays compact, respects 50 steps, and cancelled selections keep all steps',async()=>{
 const c=environment(),original='data:image/jpeg;base64,'+'A'.repeat(1024*1024);let latest;
 const editor=await c.P.mount(c.host,{src:original,onChange:edit=>latest=edit});
 for(let i=0;i<52;i++)c.draw(editor,i%2?'arrow':'rect');
 assert.equal(latest.history.length,50);assert.ok(JSON.stringify(latest.history).length<400000);
 assert.ok(latest.history.every(s=>Object.keys(s).sort().join(',')==='shapes,turns'));assert.equal(c.counts.encodes,0);
 const before=JSON.stringify(latest.history),shapeBefore=JSON.stringify(editor.model.shapes);
 c.pointer('pointerdown',200,150);c.pointer('pointermove',230,170);c.events.get('canvas:pointercancel')();
 assert.equal(JSON.stringify(editor.model.shapes),shapeBefore);assert.equal(JSON.stringify(editor.flush().history),before);
 c.pointer('pointerdown',200,150);c.pointer('pointerup',200,150);assert.equal(JSON.stringify(editor.flush().history),before,'Selecting a shape must not create an Undo step.');
 for(let i=0;i<50;i++)editor.command('undo');assert.equal(editor.model.shapes.length,2);assert.equal(editor.flush().history.length,0);
 editor.dispose();
});

test('legacy full-model histories normalize without losing rotation or marks',async()=>{
 const c=environment(),original=c.P.model('original',1200,800),marked=c.P.model('original',1200,800);c.P.add(marked,'rect');
 const rotated=await c.P.turn('flattened',1,marked,[original]);assert.equal(c.counts.encodes,0);assert.equal(rotated.history.length,2);
 assert.ok(rotated.history.every(s=>!Object.hasOwn(s,'src')));
 const editor=await c.P.mount(c.host,{src:'flattened',pending:rotated.model,undoHistory:rotated.history});
 editor.command('undo');assert.equal(editor.model.turns,0);assert.equal(editor.model.shapes[0].type,'rect');
 editor.command('undo');assert.equal(editor.model.shapes.length,0);assert.equal(editor.flush().src,'original');
 editor.dispose();
});

test('text typing is one Undo operation; Escape and empty text preserve earlier history',async()=>{
 const c=environment();let editor=await c.P.mount(c.host,{src:'original'});
 c.draw(editor,'arrow');editor.command('text');c.pointer('pointerdown',80,90);
 c.input.value='Leak';c.events.get('input:input')();c.input.value='Leak at joint';c.events.get('input:input')();
 c.key('input','Enter');assert.equal(editor.flush().history.length,2);assert.equal(editor.model.shapes[1].text,'Leak at joint');
 editor.command('undo');assert.equal(editor.model.shapes.length,1);
 editor.command('text');c.pointer('pointerdown',80,90);c.input.value='Cancelled';c.events.get('input:input')();c.key('input','Escape');
 assert.equal(editor.model.shapes.length,1);assert.equal(editor.flush().history.length,1);
 editor.command('text');c.pointer('pointerdown',80,90);c.key('input','Enter');assert.equal(editor.flush().history.length,1);
 editor.command('undo');assert.equal(editor.model.shapes.length,0);assert.equal(editor.flush().src,'original');editor.dispose();
});

test('disposing a photo cancels queued drawing and cannot affect the next editor',async()=>{
 const c=environment(),first=await c.P.mount(c.host,{src:'first',tool:'rect'});
 c.pointer('pointerdown',40,50);c.pointer('pointermove',100,120);assert.equal(c.frames.size,1);first.dispose();assert.equal(c.frames.size,0);
 const second=await c.P.mount(c.host,{src:'second'}),paints=c.counts.paints;c.frame();assert.equal(c.counts.paints,paints);assert.equal(second.model.shapes.length,0);assert.equal(second.flush().src,'second');second.dispose();
});

test('an autosaved text preview includes Undo before the text input loses focus',async()=>{
 const c=environment();let pending,status;
 let editor=await c.P.mount(c.host,{src:'data:image/jpeg;base64,b3JpZ2luYWw=',tool:'text',onChange:value=>pending=value,onState:value=>status=value});
 c.pointer('pointerdown',80,90);c.input.value='Text still being edited';c.events.get('input:input')();
 assert.equal(status.canUndo,true);assert.equal(pending.history.length,1);assert.equal(pending.history[0].shapes.length,0);
 const saved=JSON.parse(JSON.stringify({src:pending.src,model:pending.model,history:pending.history}));editor.dispose();
 editor=await c.P.mount(c.host,{src:saved.src,pending:saved.model,undoHistory:saved.history,renderedSrc:saved.src});
 editor.command('undo');assert.equal(editor.model.shapes.length,0);assert.equal(editor.flush().src,'data:image/jpeg;base64,b3JpZ2luYWw=');editor.dispose();
});
