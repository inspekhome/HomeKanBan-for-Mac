'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createApp,validateState}=require('../app/server'),{seed,categories}=require('../app/seed');
const source='data:image/jpeg;base64,b3JpZ2luYWw=',rendered='data:image/jpeg;base64,ZWRpdGVk';
const shape={type:'arrow',x1:12,y1:12,x2:220,y2:130,color:'#e02020'};
function fixture(){
 const s=seed(),t=s.templates[0],photo={src:rendered,caption:'Keep caption',editor:{version:1,model:{src:source,width:640,height:360,turns:1,shapes:[structuredClone(shape)]},history:[{turns:0,shapes:[]},{turns:0,shapes:[structuredClone(shape)]}]}};
 s.reports.push({...structuredClone(t),id:'editable-report',address:'Synthetic',client:'Test',date:'2026-11-30',time:'',weather:'',email:'',phone:'',notes:'',status:'draft',inspector:structuredClone(s.profile),findings:[{id:'editable-note',origin:'summary',location:'',text:'Test',category:categories[3],photos:[photo]}]});
 return {s,photo};
}
test('editable source and compact Undo survive save, backup, restore and restart, while old photos remain valid',async()=>{
 const dir=fs.mkdtempSync(path.resolve('work/photo-editor-persistence-')),token='fb'.repeat(32),headers={'X-AI-Anode-Token':token,'Content-Type':'application/json'};
 let app=createApp({dataDir:dir,port:0,sessionToken:token});let url=await app.start();
 try{
  const {s,photo}=fixture();s.reports[0].findings[0].photos.push({src:source,caption:'Legacy image'});assert.doesNotThrow(()=>validateState(s));
  assert.equal((await fetch(url+'/api/state',{method:'PUT',headers,body:JSON.stringify({state:s,revision:0})})).status,200);
  const backup=await(await fetch(url+'/api/backup',{headers})).json();assert.deepEqual(backup.state.reports[0].findings[0].photos[0],photo);
  assert.equal((await fetch(url+'/api/restore',{method:'POST',headers,body:JSON.stringify({backup,revision:1})})).status,200);
  await app.close();app=createApp({dataDir:dir,port:0});await app.start();
  const restored=app.read().state.reports[0].findings[0].photos;assert.deepEqual(restored[0],photo);assert.equal(restored[1].editor,undefined);
  assert.ok(restored[0].editor.history.every(entry=>!Object.hasOwn(entry,'src')));
 }finally{await app.close();}
});
test('malformed editable sources and Undo payloads cannot be saved',()=>{
 const changes=[
  p=>p.editor=null,p=>p.editor.version=2,p=>p.editor.model.src='https://external.invalid/photo.jpg',
  p=>p.editor.model.width=0,p=>p.editor.model.height=50000,p=>p.editor.model.turns=4,
  p=>p.editor.model.shapes[0].x1=NaN,p=>p.editor.model.shapes[0].y2=Infinity,p=>p.editor.model.shapes[0].type='script',
  p=>p.editor.model.shapes[0].color='url(unsafe)',p=>p.editor.model.shapes[0].text='x'.repeat(201),
  p=>p.editor.model.shapes=[{type:'text',x1:0,y1:0,x2:100,y2:50,text:'Missing font size'}],
  p=>p.editor.history=Array.from({length:51},()=>({turns:0,shapes:[]})),
  p=>p.editor.history[0].src=source,p=>p.editor.history[0].turns=-1,p=>p.editor.model.extra='Unexpected'
 ];
 for(const change of changes){const {s,photo}=fixture();change(photo);assert.throws(()=>validateState(s),/Invalid editable photo or Undo history/);}
 const {s,photo}=fixture();photo.editor.model.shapes=[{type:'text',x1:0,y1:0,x2:1,y2:52,text:'Tiny image',fontSize:20}];photo.editor.model.width=1;photo.editor.model.height=1;assert.doesNotThrow(()=>validateState(s));
});
