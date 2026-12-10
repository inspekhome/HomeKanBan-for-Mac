'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../app/public/report-dashboard');
const reports=[
 {id:'a',address:'124 Maple Lane, Rockville, MD 20850',client:'Alice',date:'2026-11-07',status:'final',paymentStatus:'paid'},
 {id:'b',address:'86 Oak Street, Gaithersburg MD 20877',client:'Bob',date:'2026-10-02',status:'draft',paymentStatus:'unpaid'},
 {id:'c',address:'945 Riverbend Drive, North Bethesda, MD 20852',client:'Carol',date:'2026-11-03',status:'final'},
 {id:'demo',address:'Demo',client:'Demo',date:'2026-11-01',status:'draft',paymentStatus:'paid',isDemo:true}
];
const hosting={status:id=>({a:'published',b:'unpublished',c:'uncertain'}[id]||'unpublished')};
test('attention counts include unpaid defaults and do not hide unverified hosting',()=>{
 assert.deepEqual(D.counts(reports,hosting),{unfinished:2,unpaid:2,hosted:2,unverified:1});
 assert.deepEqual(reports.filter(r=>D.matches(r,{type:'hosted'},hosting)).map(r=>r.id),['a','c']);
});
test('attention filters combine with search and can be cleared without mutating reports',()=>{
 const before=JSON.stringify(reports);D.select({type:'unpaid'});assert.deepEqual(D.filtered(reports,'Carol',hosting).map(r=>r.id),['c']);
 D.select({type:'unfinished'});assert.deepEqual(D.filtered(reports,'Bob',hosting).map(r=>r.id),['b']);
 D.select({type:'hosted'});assert.deepEqual(D.filtered(reports,'alice',hosting).map(r=>r.id),['a']);
 D.select(null);assert.equal(D.filtered(reports,'',hosting).length,4);assert.equal(JSON.stringify(reports),before);
});
test('filter selection resets pagination and the empty result stays on a valid page',()=>{
 D.select(null);assert.equal(D.paginate(Array.from({length:21},()=>({}))).reports.length,10);D.select({type:'unfinished'});assert.equal(D.paginate([]).page,1);assert.equal(D.paginate([]).start,0);assert.equal(D.paginate([]).pages,1);D.select(null);
});
test('paging events advance and clamp pages, and switching attention filters resets the page',()=>{
 const events={},previousDocument=global.document;global.document={addEventListener:(name,fn)=>events[name]=fn};let renders=0;
 try{D.bind({render:()=>renders++,reports:()=>reports});D.select(null);const rows=Array.from({length:21},(_,id)=>({id}));
  events.click({target:{closest:()=>({dataset:{dashboard:'page',page:'2'}})}});assert.equal(D.paginate(rows).reports[0].id,10);
  events.click({target:{closest:()=>({dataset:{dashboard:'filter',filter:'unfinished'}})}});assert.equal(D.paginate(rows).page,1);
  events.click({target:{closest:()=>({dataset:{dashboard:'page',page:'99'}})}});assert.equal(D.paginate(rows).page,3);assert.equal(D.paginate(rows).reports.length,1);assert.ok(renders>=3);D.select(null);
 }finally{global.document=previousDocument;}
});

test('clicking a selected card or Show all reports clears an empty filter while preserving the search',()=>{
 const events={},previousDocument=global.document;global.document={addEventListener:(name,fn)=>events[name]=fn};
 try{D.bind({render(){}});D.select(null);const click=dataset=>events.click({target:{closest:()=>({dataset})}});
  click({dashboard:'filter',filter:'unfinished'});assert.equal(D.filtered(reports,'Alice',hosting).length,0);assert.match(D.filterChip(),/Show all reports/);
  click({dashboard:'filter',filter:'unfinished'});assert.deepEqual(D.filtered(reports,'Alice',hosting).map(r=>r.id),['a']);assert.equal(D.filterChip(),'');
  click({dashboard:'filter',filter:'unpaid'});click({dashboard:'clear'});assert.equal(D.filtered(reports,'',hosting).length,4);assert.equal(D.filterChip(),'');
 }finally{global.document=previousDocument;}
});

function navigationClient(){
 const fs=require('node:fs'),vm=require('node:vm'),{seed,categories,ratings}=require('../app/seed');
 const nodes=new Map(),events=new Map(),writes=[],scrolls=[];
 const node=key=>{if(!nodes.has(key))nodes.set(key,{content:'test-token',scrollTop:150,style:{},classList:{toggle(){}},querySelectorAll:()=>[],addEventListener(){}});return nodes.get(key);};
 let save=async body=>{writes.push(structuredClone(body));return {revision:1};};
 const context=vm.createContext({initialState:seed(),initialCategories:categories,initialRatings:ratings,structuredClone,crypto:globalThis.crypto,setTimeout:()=>1,clearTimeout(){},renderFastNotes:()=>'',saveRequest:body=>save(body),document:{readyState:'complete',querySelector:node,addEventListener(name,fn){if(!events.has(name))events.set(name,[]);events.get(name).push(fn);}},window:{addEventListener(){},scrollTo:(...args)=>scrolls.push(args)}});
 vm.runInContext(fs.readFileSync(require.resolve('../app/public/report-dashboard.js'),'utf8'),context);
 const source=fs.readFileSync(require.resolve('../app/public/app.js'),'utf8');
 vm.runInContext(source.slice(0,source.lastIndexOf('\nboot().catch'))+`
 state=initialState;categories=initialCategories;ratings=initialRatings;revision=0;state.profile.name='Synthetic inspector';
 for(let i=0;i<22;i++)state.reports.push(blankReport(state.templates[0],{id:'report-'+i,address:'Property '+i,client:'Client',created:new Date(Date.UTC(2026,0,i+1)).toISOString(),paymentStatus:i%2?'unpaid':'paid'}));
 api=async(url,method,body)=>{if(method!=='PUT')throw Error('Unexpected request');return saveRequest(body);};
 globalThis.h={
  configure(filter,value){route='reports';search=value;ReportDashboard.select(filter);},
  editor(){route='editor';currentId='report-1';},
  dirty(){dirty++;},
  get route(){return route;},get currentId(){return currentId;},get search(){return search;},get saved(){return saved;},
  get info(){return ReportDashboard.paginate(ReportDashboard.filtered(state.reports,search));},
  get html(){return $('#main').innerHTML;},get filter(){return ReportDashboard.filterChip();}
 };`,context);
 async function click(dataset,sidebar=false){
  const button={dataset,isConnected:true,closest:selector=>selector==='#nav'&&sidebar?node('#nav'):null};
  const event={target:{closest:selector=>selector==='button'||(selector==='[data-dashboard]'&&dataset.dashboard)?button:null}};
  for(const listener of events.get('click')||[])await listener(event);
 }
 return {h:context.h,node,writes,scrolls,click,setSave:fn=>save=fn};
}

test('sidebar Reports clears a filtered search and returns the full library to page one and the top',async()=>{
 const c=navigationClient();c.h.configure({type:'unpaid'},'Property 21');assert.equal(c.h.info.total,1);
 await c.click({nav:'reports'},true);
 assert.equal(c.h.route,'reports');assert.equal(c.h.currentId,null);assert.equal(c.h.search,'');assert.equal(c.h.filter,'');
 assert.equal(c.h.info.total,22);assert.equal(c.h.info.page,1);assert.equal(c.h.info.reports.length,10);
 assert.match(c.h.html,/Showing 1–10 of 22 matching reports/);assert.equal(c.node('#main').scrollTop,0);assert.deepEqual(c.scrolls,[[0,0]]);assert.equal(c.writes.length,0);
});

test('sidebar Reports restarts page two or three even when Reports is already active',async()=>{
 const c=navigationClient();c.h.configure(null,'');
 for(const page of [2,3]){
  await c.click({dashboard:'page',page:String(page)});assert.equal(c.h.info.page,page);
  await c.click({nav:'reports'},true);assert.equal(c.h.info.page,1);assert.equal(c.h.info.total,22);
 }
});

test('Back to reports keeps the prior filter, search and library page',async()=>{
 const c=navigationClient();c.h.configure({type:'unpaid'},'Property');await c.click({dashboard:'page',page:'2'});c.h.editor();
 await c.click({nav:'reports'});
 assert.equal(c.h.route,'reports');assert.equal(c.h.search,'Property');assert.match(c.h.filter,/Unpaid/);assert.equal(c.h.info.total,11);assert.equal(c.h.info.page,2);assert.deepEqual(c.scrolls,[]);
});

test('sidebar Reports waits for a pending save before resetting library navigation',async()=>{
 const c=navigationClient();c.h.configure({type:'unpaid'},'Property');await c.click({dashboard:'page',page:'2'});c.h.editor();c.h.dirty();
 let resolveSave,saveStarted;const started=new Promise(resolve=>saveStarted=resolve);c.setSave(()=>new Promise(resolve=>{resolveSave=resolve;saveStarted();}));const navigation=c.click({nav:'reports'},true);await started;
 assert.equal(c.h.route,'editor');assert.equal(c.h.currentId,'report-1');assert.equal(c.h.info.page,2);assert.equal(c.h.search,'Property');assert.deepEqual(c.scrolls,[]);
 resolveSave({revision:1});await navigation;
 assert.equal(c.h.saved,1);assert.equal(c.h.route,'reports');assert.equal(c.h.info.page,1);assert.equal(c.h.info.total,22);assert.equal(c.h.search,'');
});

test('a failed save leaves the editor and its existing library filter and page intact',async()=>{
 const c=navigationClient();c.h.configure({type:'unpaid'},'Property');await c.click({dashboard:'page',page:'2'});c.h.editor();c.h.dirty();c.setSave(async()=>{throw Error('Synthetic save failure');});
 await c.click({nav:'reports'},true);
 assert.equal(c.h.route,'editor');assert.equal(c.h.currentId,'report-1');assert.equal(c.h.search,'Property');assert.equal(c.h.info.page,2);assert.match(c.h.filter,/Unpaid/);assert.deepEqual(c.scrolls,[]);assert.match(c.node('#toast').textContent,/Synthetic save failure/);
});
