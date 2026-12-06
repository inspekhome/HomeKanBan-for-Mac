'use strict';
const {createHash,randomUUID}=require('node:crypto');
const baseline=require('./data/system-template.json');

// Fingerprint of the complete, reviewed v0.18.99 baseline, excluding only the
// IDs and empty inspection fields that seed() adds. Key order is immaterial;
// wording, array order, formatting, optional fields and unknown fields are not.
const PREVIOUS_BASELINE_HASH='75e891316d8091ba5ae2290beeb5ce852ef1e133c4cee9091c30fe1a81c8c0f8';
function canonical(value){
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value)??String(value);
}
const fingerprint=value=>createHash('sha256').update(canonical(value)).digest('hex');
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const validId=value=>typeof value==='string'&&value.length<=100&&/^[a-zA-Z0-9-]+$/.test(value);
function pristineBaseline(template){
 if(!record(template)||!validId(template.id)||!Array.isArray(template.sections))return null;
 if(template.isSystem!==true&&(Object.hasOwn(template,'isSystem')||template.name!=='System Template'))return null;
 const result=structuredClone(template);delete result.id;delete result.isSystem;
 const ids=new Set([template.id]);
 for(const section of result.sections){
  if(!record(section)||!validId(section.id)||ids.has(section.id)||!Array.isArray(section.items))return null;
  ids.add(section.id);
  delete section.id;
  for(const item of section.items){
   if(!record(item)||!validId(item.id)||ids.has(item.id)||!Array.isArray(item.selected)||item.selected.length||item.rating!==''||item.note!==''||item.limitation!=='')return null;
   ids.add(item.id);
   delete item.id;delete item.selected;delete item.rating;delete item.note;delete item.limitation;
  }
 }
 return result;
}
const previousComponentNames={Exterior:{'Gas Meter':'New component'},Plumbing:{'Drain Pipes':'Drain material'}};
function replacementTemplate(previous){
 const next=structuredClone(baseline),usedIds=new Set([previous.id]);
 const keepId=record=>{const id=record&&!usedIds.has(record.id)?record.id:randomUUID();usedIds.add(id);return id;};
 next.id=previous.id;next.isSystem=true;
 for(const section of next.sections){
  const oldSection=previous.sections.find(old=>old.name===section.name);section.id=keepId(oldSection);
  for(const item of section.items){
   const oldName=previousComponentNames[section.name]?.[item.name]||item.name;
   const oldItem=oldSection?.items.find(old=>old.name===oldName);
   Object.assign(item,{id:keepId(oldItem),selected:[],rating:'',note:'',limitation:''});
  }
 }
 return next;
}
function migrateSystemTemplate(state){
 if(state?.schema!==2||!Array.isArray(state.templates)||fingerprint(baseline)===PREVIOUS_BASELINE_HASH)return false;
 let changed=false;
 for(let index=0;index<state.templates.length;index++){
  const previous=state.templates[index],content=pristineBaseline(previous);
  if(content&&fingerprint(content)===PREVIOUS_BASELINE_HASH){state.templates[index]=replacementTemplate(previous);changed=true;}
 }
 return changed;
}
module.exports={migrateSystemTemplate};
