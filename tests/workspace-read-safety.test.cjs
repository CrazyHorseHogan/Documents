// Actual owner-workspace storage/render functions; synthetic DOM/storage only.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(process.env.WORKSPACE_SOURCE||path.join(__dirname,'..','landscaping.js'),'utf8');
const key=owner=>'gardendex.landscaping.v1.'+owner;
function fixture(raw,seed=true){
 const values=new Map();if(raw!==undefined)values.set(key('guest'),raw);
 const nodes=new Map(),alerts=[];let context,writes=0,seedRuns=0,downloads=0,readFails=false,nextReads=0,writeFails=false,confirmResult=true,confirmHook=null;
 class Element{
  constructor(){this.ids=[];}
  set innerHTML(html){this.html=html;const remove=id=>{for(const child of nodes.get(id)?.ids||[])remove(child);nodes.delete(id);};this.ids.forEach(remove);this.ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]);for(const id of this.ids)nodes.set(id,new Element());}
  get innerHTML(){return this.html||'';}
  querySelectorAll(){return [];}
  click(){downloads++;}
 }
 const root=new Element();
 context=vm.createContext({root,previousTab:'backup',currentJobs:()=>[],closeWorkspace(){},esc:s=>String(s),today:()=> 'synthetic',Blob,
  $:id=>nodes.get(id),document:{createElement:()=>new Element()},
  URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL(){}},setTimeout(){},confirm:()=>{confirmHook?.();return confirmResult;},
  localStorage:{getItem:k=>{if(readFails||nextReads-->0)throw Error('Denied read');return values.get(k)??null;},setItem(k,v){if(writeFails)throw Error('Quota');writes++;values.set(k,v);}},
  queueMicrotask:cb=>cb(),alert:message=>alerts.push(message),seedCurrentJobs(){seedRuns++;if(seed)context.save();}
 });
 vm.runInContext(source.slice(source.indexOf('let owner ='),source.indexOf('function gardenSeason('))+`\nfunction changeOwner(next){owner=next;return read();}`,context);
 vm.runInContext(source.slice(source.indexOf('function render(){'),source.indexOf('function weatherHTML()')),context);
 vm.runInContext("tab='backup';",context);
 return {values,nodes,root,alerts,read:()=>context.read(),save:()=>context.save(),render:()=>context.render(),change:next=>context.changeOwner(next),
  confirm:value=>{confirmResult=value;},onConfirm:callback=>{confirmHook=callback;},
  failRead:value=>{readFails=value;},failNextReads:n=>{nextReads=n;},failWrite:value=>{writeFails=value;},
  get writes(){return writes;},get seedRuns(){return seedRuns;},get downloads(){return downloads;}};
}
module.exports={fixture,key};
if(require.main===module)(async()=>{
 const good=JSON.stringify({jobs:[],projects:[],notes:[],extra:{keep:true}});
 for(const raw of ['', '{broken','null','[]','{"jobs":{}}','{"notes":null}','{"projects":false}']){
  const f=fixture(raw);f.read();
  assert.equal(f.writes,0,'failed workspace read must not seed or overwrite saved data');
  assert.equal(f.seedRuns,0);assert.equal(f.values.get(key('guest')),raw);
  assert.equal(f.save(),false);assert.equal(f.writes,0);
  f.render();assert.match(f.root.innerHTML,/role="alert"/);assert(f.nodes.has('ld-storage-retry'));
  f.nodes.get('ld-export').onclick();assert.equal(f.downloads,0,'do not export empty fallback workspace');
  // Failed import must not claim success or overwrite an unreadable saved document.
  await f.nodes.get('ld-import').onchange({target:{files:[{size:100,text:async()=>JSON.stringify({app:'GardenDex',version:1,jobs:[],projects:[],notes:[]})}]}});
  assert.match(f.nodes.get('ld-import-message').textContent,/not imported/);assert.equal(f.values.get(key('guest')),raw);
  f.values.set(key('guest'),good);f.nodes.get('ld-storage-retry').onclick();
  assert(!f.nodes.has('ld-storage-retry'),'successful retry clears persistent notice');
  assert.equal(f.writes,1);assert.deepEqual(JSON.parse(f.values.get(key('guest'))).extra,{keep:true});
  f.nodes.get('ld-export').onclick();assert.equal(f.downloads,1);
 }
 // An actual storage exception (including a one-off exception) also blocks fallback saves.
 let f=fixture(good);f.failRead(true);f.read();assert.equal(f.seedRuns,0);assert.equal(f.save(),false);
 f.failRead(false);assert.equal(f.save(),false,'explicit retry required after failed read');f.read();assert.equal(f.writes,1);
 f=fixture(good);f.failNextReads(1);f.read();assert.equal(f.save(),false);assert.equal(f.values.get(key('guest')),good);
 // Recheck at write/export time if a once-readable record becomes damaged.
 f=fixture(good,false);f.read();f.values.set(key('guest'),'{broken');assert.equal(f.save(),false);assert.equal(f.writes,0);
 f.render();f.nodes.get('ld-export').onclick();assert.equal(f.downloads,0);
 // Failed writes preserve previous storage and can be retried without resetting data.
 f=fixture(good,false);f.read();f.failWrite(true);assert.equal(f.save(),false);assert.equal(f.values.get(key('guest')),good);
 f.failWrite(false);assert.equal(f.save(),true);
 // Failure is scoped to the current owner and cannot destroy another owner's document.
 f=fixture('{broken');f.read();f.values.set(key('account-a'),good);f.change('account-a');
 assert.equal(f.writes,1);assert.equal(f.values.get(key('guest')),'{broken');
 assert.deepEqual(JSON.parse(f.values.get(key('account-a'))).extra,{keep:true});
 // A genuinely absent document is a new workspace, not a damaged one.
 f=fixture(undefined);assert.equal(f.read(),true);assert.equal(f.seedRuns,1);assert.equal(f.writes,1);
 console.log('Workspace read safety passed: no fallback seeding/writes/exports, error notice/retry, truthful import result, quota recovery, fresh workspace and owner isolation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
