'use strict';

const PHOTO_SOURCE=/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const TYPES=new Set(['arrow','line','arrow-row','end-arrows','rect','circle','text']);
const COLORS=new Set(['#e02020','#245c99','#226b43','#f3ce20','#743a91','#000000','#ffffff']);
const MAX_SHAPES=2000,MAX_HISTORY=50;
function invalid(){const error=new Error('Invalid editable photo or Undo history.');error.status=400;throw error;}
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,allowed)=>Object.keys(value).every(key=>allowed.includes(key));
function photoSource(value){return typeof value==='string'&&value.length<=12e6&&PHOTO_SOURCE.test(value);}
function validatePhotoEditor(editor){
 if(!object(editor)||editor.version!==1||!keys(editor,['version','model','history']))invalid();
 const model=editor.model;
 if(!object(model)||!keys(model,['src','width','height','turns','shapes'])||!photoSource(model.src))invalid();
 if(![model.width,model.height].every(n=>Number.isInteger(n)&&n>0&&n<=20000)||model.width*model.height>100e6)invalid();
 const extent=Math.max(10000,Math.max(model.width,model.height)*4);
 const finite=n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=extent;
 function snapshot(value){
  if(!object(value)||!Number.isInteger(value.turns)||value.turns<0||value.turns>3||!Array.isArray(value.shapes)||value.shapes.length>MAX_SHAPES)invalid();
  for(const shape of value.shapes){
   if(!object(shape)||!TYPES.has(shape.type)||!keys(shape,['type','x1','y1','x2','y2','color','fontSize','text','height']))invalid();
   if(!['x1','y1','x2','y2'].every(key=>finite(shape[key])))invalid();
   if(shape.color!==undefined&&!COLORS.has(shape.color))invalid();
   if(shape.height!==undefined&&!finite(shape.height))invalid();
   if(shape.fontSize!==undefined&&(!finite(shape.fontSize)||shape.fontSize<=0))invalid();
   if(shape.text!==undefined&&(typeof shape.text!=='string'||shape.text.length>200))invalid();
   if(shape.type==='text'&&(typeof shape.text!=='string'||shape.fontSize===undefined))invalid();
  }
 }
 snapshot(model);
 if(!Array.isArray(editor.history)||editor.history.length>MAX_HISTORY)invalid();
 for(const entry of editor.history){if(!object(entry)||!keys(entry,['turns','shapes']))invalid();snapshot(entry);}
 return editor;
}
module.exports={photoSource,validatePhotoEditor,MAX_SHAPES,MAX_HISTORY};
