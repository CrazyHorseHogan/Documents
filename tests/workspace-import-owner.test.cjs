// Real import handler with controlled file-read timing; no browser/accounts/network.
const assert=require('node:assert/strict');
const {fixture,key}=require('./workspace-read-safety.test.cjs');
const original=JSON.stringify({jobs:[],projects:[],notes:[],extra:{owner:'guest',keep:true}});
const account=JSON.stringify({jobs:[],projects:[],notes:[],extra:{owner:'account',keep:true}});
const backup={app:'GardenDex',version:1,jobs:[],projects:[],notes:[],extra:{keep:true},future:[{keep:true}]};
const event=file=>({target:{files:[file]}});
(async()=>{
 let f=fixture(original,false);f.read();f.render();f.values.set(key('account-a'),account);
 let resolveText;const importing=f.nodes.get('ld-import').onchange(event({size:100,text:()=>new Promise(resolve=>{resolveText=resolve;})}));
 f.change('account-a');f.render();resolveText(JSON.stringify(backup));await importing;
 assert.equal(f.writes,0,'pending backup import must not overwrite a newly selected owner workspace');
 assert.equal(f.values.get(key('guest')),original);assert.equal(f.values.get(key('account-a')),account);
 assert.match(f.alerts[0],/Workspace changed/);assert.notEqual(f.nodes.get('ld-import-message').textContent,'Backup imported.');
 // Recheck immediately after confirmation too, before any state assignment or save.
 f=fixture(original,false);f.read();f.render();f.values.set(key('account-a'),account);
 f.onConfirm(()=>f.change('account-a'));
 await f.nodes.get('ld-import').onchange(event({size:100,text:async()=>JSON.stringify(backup)}));
 assert.equal(f.writes,0);assert.equal(f.values.get(key('account-a')),account);assert.match(f.alerts[0],/Workspace changed/);
 // A valid same-owner restore preserves additional fields from the supplied backup.
 f=fixture(original,false);f.read();f.render();
 await f.nodes.get('ld-import').onchange(event({size:100,text:async()=>JSON.stringify(backup)}));
 assert.equal(f.writes,1);assert.deepEqual(JSON.parse(f.values.get(key('guest'))),backup);
 assert.equal(f.nodes.get('ld-import-message').textContent,'Backup imported.');
 // Cancelling or rejecting an invalid backup cannot alter the saved document.
 f=fixture(original,false);f.read();f.render();f.confirm(false);
 await f.nodes.get('ld-import').onchange(event({size:100,text:async()=>JSON.stringify(backup)}));
 assert.equal(f.writes,0);assert.equal(f.values.get(key('guest')),original);
 f.confirm(true);await f.nodes.get('ld-import').onchange(event({size:100,text:async()=>'{broken'}));
 assert.equal(f.writes,0);assert.equal(f.values.get(key('guest')),original);
 console.log('Workspace import ownership passed: delayed account switch, confirmation-time switch, no cross-owner writes, retained backup metadata and unchanged cancelled/invalid imports.');
})().catch(e=>{console.error(e);process.exitCode=1;});
