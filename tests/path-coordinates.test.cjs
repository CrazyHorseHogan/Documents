// Actual shared editor helper; synthetic records only, no browser or database.
const assert=require('node:assert/strict');
const {fixture,guestKey}=require('./zone-storage.test.cjs');
const numeric=[{x:0,y:0},{x:100.5,y:200.25},{x:300.5,y:400.75},{x:500,y:100}];
const strings=numeric.map((p,i)=>({x:` ${p.x} `,y:String(p.y),extra:{vertex:i,keep:true}}));
const saved={features:[{id:'path',type:'path',zone:'ChildrenGarden',points:strings,width:1.2,unknown:{keep:true}}],unknown:{keep:true}};
const raw=JSON.stringify(saved),before=JSON.stringify(strings),f=fixture(raw);
const expected='M0,0 Q100.5,200.25 200.5,300.5 Q300.5,400.75 400.25,250.375 L500,100';
assert.equal(f.api.pathD(numeric),expected);
assert.equal(f.api.pathD(numeric.map(p=>({x:String(p.x),y:String(p.y)}))),expected);
assert.equal(f.api.pathD(strings),expected,'numeric strings must use arithmetic midpoints, not concatenation');
assert.equal(f.api.pathD([{x:'-2.5',y:'0'},{x:3,y:'4'}]),'M-2.5,0 L3,4');
assert.equal(f.api.pathD([{x:'0',y:0}]),'M0,0 L0,0','single-point drawing preview is retained');
for(const points of [undefined,null,{},[],[null],new Array(3),[{x:0}],...[
 null,undefined,'',' ',false,true,[],{},Infinity,NaN,'Infinity','invalid'
].flatMap(value=>[[{x:0,y:0},{x:value,y:200},{x:300,y:400}],[{x:0,y:0},{x:100,y:value},{x:300,y:400}]])]){
 assert.equal(f.api.pathD(points),'','invalid points never become guessed coordinates or partial routes');
}
assert.equal(JSON.stringify(strings),before,'input points and their additional fields remain intact');
assert.equal(f.values.get(guestKey),raw,'saved string coordinates and unknown fields are retained');
assert.equal(f.writes,0,'path conversion only reads');
console.log('Path coordinates passed: numeric/string curve equivalence, exact decimal midpoints, mixed types, invalid-point guards and unchanged raw records.');
