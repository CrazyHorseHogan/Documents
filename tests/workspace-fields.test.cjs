// Actual owner-local read/save functions with synthetic browser storage; no UI/network.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(process.env.WORKSPACE_SOURCE||path.join(__dirname,'..','landscaping.js'),'utf8');
const key=owner=>'gardendex.landscaping.v1.'+owner;
function fixture(records,seedSave=false){
 const values=new Map(Object.entries(records).map(([owner,data])=>[key(owner),JSON.stringify(data)]));
 const writes=[];let context;
 context=vm.createContext({
  localStorage:{getItem:k=>values.get(k)??null,setItem(k,value){writes.push(k);values.set(k,value);}},
  queueMicrotask:cb=>cb(),alert(){throw Error('Unexpected storage error');},
  seedCurrentJobs(){if(seedSave)context.save();}
 });
 vm.runInContext(source.slice(source.indexOf('let owner ='),source.indexOf('function gardenSeason('))+`\nfunction switchOwner(next){owner=next;read();}\nfunction snapshot(){return JSON.parse(JSON.stringify(state));}`,context);
 return {values,writes,change:owner=>context.switchOwner(owner),read:()=>context.read(),save:()=>context.save(),state:()=>JSON.parse(JSON.stringify(context.snapshot()))};
}
const guest={jobs:[{id:'guest-job',extra:{keep:true}}],projects:[],notes:[],extra:{owner:'guest',nested:{keep:true}},futureList:[1,2]};
const account={jobs:[],projects:[{id:'project',extra:'keep'}],notes:[{plantId:'test',text:'fixture',extra:{keep:true}}],extra:{owner:'account',nested:{keep:true}},futureList:[3]};
let f=fixture({guest,'account-a':account});
f.change('guest');assert.deepEqual(f.state(),guest,'read preserves unknown workspace fields');
assert(f.save());assert.deepEqual(JSON.parse(f.values.get(key('guest'))),guest,'normal save retains unknown nested data');
f.change('account-a');assert.deepEqual(f.state(),account);assert(f.save());
assert.deepEqual(JSON.parse(f.values.get(key('guest'))),guest,'account save never changes guest workspace');
assert.deepEqual(JSON.parse(f.values.get(key('account-a'))),account);
f.change('new-owner');assert.deepEqual(f.state(),{jobs:[],projects:[],notes:[]},'new owner cannot inherit previous owner metadata');
f.change('guest');assert.deepEqual(f.state(),guest,'returning to guest reloads its own full document');
// Automatic work during a read may save: unknown fields must survive that too.
f=fixture({guest,'account-a':account},true);f.change('guest');f.change('account-a');
assert.deepEqual(f.writes,[key('guest'),key('account-a')]);
assert.deepEqual(JSON.parse(f.values.get(key('guest'))),guest);
assert.deepEqual(JSON.parse(f.values.get(key('account-a'))),account);
// Older documents lacking known arrays still retain their additional fields.
f=fixture({guest:{extra:{keep:true}}});f.read();f.save();
assert.deepEqual(JSON.parse(f.values.get(key('guest'))),{extra:{keep:true},jobs:[],projects:[],notes:[]});
console.log('Workspace fields passed: read/save round trips, automatic read-time saves, missing-array defaults and owner-isolated unknown metadata.');
