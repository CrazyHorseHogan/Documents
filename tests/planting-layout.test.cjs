// Synthetic coordinates only. Node editor API + DOM/SVG fixture, not a browser.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {fixture,guestKey}=require('./zone-storage.test.cjs');
const grid={id:'grid',type:'plant',zone:'ChildrenGarden',name:'Ferns',species:'fern',count:4,spacing:1,points:[{x:500,y:500}],unknown:{keep:true}};
const hedge={id:'hedge',type:'hedge',zone:'ChildrenGarden',name:'Holly hedge',species:'holly',count:3,spacing:1,points:[{x:100,y:100},{x:100,y:400},{x:500,y:400}]};
const pathways=[
 {id:'straight-path',type:'path',zone:'ChildrenGarden',width:0.6,points:[{x:100,y:150},{x:700,y:800}],unknown:{keep:true}},
 {id:'curved-path',type:'path',zone:'ChildrenGarden',width:1.2,points:[{x:150,y:200},{x:800,y:200},{x:700,y:850}],unknown:{keep:true}},
 {id:'long-path',type:'path',zone:'ChildrenGarden',width:2,points:[{x:100.5,y:100.25},{x:200,y:700},{x:600,y:300},{x:850,y:850}],unknown:{keep:true}},
 {id:'string-path',type:'path',zone:'ChildrenGarden',width:1.2,points:[{x:'100.5',y:'100.25',extra:{keep:true}},{x:'200',y:'700'},{x:'600',y:'300'},{x:'850',y:'850'}],unknown:{keep:true}},
 {id:'other-path',type:'path',zone:'BigGarden',width:1,points:[{x:100,y:100},{x:200,y:200}],unknown:{keep:true}}
];
const seed={features:[grid,hedge,...pathways],conditions:{},allowances:{},unknown:{keep:true}};
const f=fixture(JSON.stringify(seed)),positions=feature=>JSON.parse(JSON.stringify(f.api.plantingPositions(feature)));
assert.deepEqual(positions(grid),[{x:450,y:450},{x:550,y:450},{x:450,y:550},{x:550,y:550}]);
assert.deepEqual(positions(hedge),[{x:100,y:100},{x:150,y:400},{x:500,y:400}]);
assert.deepEqual(positions({...grid,count:1}),[{x:500,y:500}]);
assert.deepEqual(positions({...hedge,points:[{x:100,y:100},{x:100,y:100},{x:100,y:400}]}),[{x:100,y:100},{x:100,y:250},{x:100,y:400}]);
assert.deepEqual(positions({...hedge,points:[{x:100,y:100},{x:100,y:100}]}),[{x:100,y:100},{x:100,y:100},{x:100,y:100}]);
assert.equal(positions({...grid,count:300}).length,200,'retain existing rendering limit');
for(const change of [{points:[]},{points:[{x:null,y:2}]},{spacing:0},{spacing:''},{count:2.5},{count:null},{type:'bed'}])assert.deepEqual(positions({...grid,...change}),[],'no fabricated coordinates for incomplete layouts');
assert.equal(f.values.get(guestKey),JSON.stringify(seed));assert.equal(f.writes,0);
// Render the unmodified plan-studio script against the real editor API.
const nodes=new Map(),callbacks=[],listeners=new Map();
class Element{
 constructor(tag='div'){this.tagName=tag;this.attributes={};this.children=[];this.style={};this.dataset={};const classes=new Set();this.classList={add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name),toggle(name,force){const add=force??!classes.has(name);if(add)classes.add(name);else classes.delete(name);return add;}};}
 setAttribute(k,v){this.attributes[k]=String(v);if(k==='id'){this.id=String(v);nodes.set(this.id,this);}}
 getAttribute(k){return this.attributes[k];}
 append(child){child.parent=this;this.children.push(child);if(child.id)nodes.set(child.id,child);}
 replaceChildren(){this.children=[];}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);if(this.id)nodes.delete(this.id);}
 set innerHTML(value){this.html=value;this.children=[];for(const m of value.matchAll(/id="([^"]+)"/g)){const n=new Element();n.id=m[1];this.append(n);}}
 get innerHTML(){return this.html||'';}
 querySelector(selector){if(selector.startsWith('#'))return nodes.get(selector.slice(1))||null;return selector.includes('ChildrenGarden')?polygon:null;}
 querySelectorAll(selector){return selector==='.map-polygon'?[polygon]:[];}
}
const body=new Element(),map=new Element('svg');map.id='garden-map';nodes.set(map.id,map);
const polygon=new Element('polygon');polygon.dataset.polygon='ChildrenGarden';polygon.points={numberOfItems:4,getItem:i=>[{x:0,y:0},{x:1000,y:0},{x:1000,y:1000},{x:0,y:1000}][i]};polygon.isPointInFill=p=>p.x>=0&&p.x<=1000&&p.y>=0&&p.y<=1000;
const document={body,getElementById:id=>nodes.get(id)||null,createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),querySelector:()=>null};
const rows=[{x_cm:0,y_cm:7000},{x_cm:1000,y_cm:7000},{x_cm:1000,y_cm:6000},{x_cm:0,y_cm:6000}].map((r,i)=>({...r,point_order:i,polygon:'ChildrenGarden'}));
const saved=[{id:'existing',common_name:'Birch',plant_type:'Tree',species:'Betula pendula',x_cm:200,y_cm:6800,unknown:'keep'}];
const window={gardenDexZoneDesigner:f.api,gardenSurveyRows:rows,gardenPlanPlants:saved,addEventListener:(name,cb)=>listeners.set(name,cb)};
const originals=JSON.stringify({rows,saved});
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','garden-coordinates.js'),'utf8'),{window});
vm.runInNewContext(fs.readFileSync(process.env.PLAN_SOURCE||path.join(__dirname,'..','plan-studio.js'),'utf8'),{window,document,DOMPoint:class{constructor(x,y){this.x=x;this.y=y;}},MutationObserver:class{observe(){}},requestAnimationFrame:cb=>callbacks.push(cb)});
function drain(){let limit=20;while(callbacks.length){assert(limit-->0,'refresh settles');callbacks.shift()();}}
function descendants(root){return root.children.flatMap(c=>[c,...descendants(c)]);}
// Execute the actual flat editor draw path; capture only its SVG side effects.
const zoneSource=fs.readFileSync(process.env.ZONE_SOURCE||path.join(__dirname,'..','zone-designer.js'),'utf8');
function flatPath(feature){
 const shapes=[],context=vm.createContext({points:[],features:()=>[feature],$(){return {querySelector:()=>null};},element(tag,attrs){const node={tag,attrs};shapes.push(node);return node;}});
 vm.runInContext(zoneSource.slice(zoneSource.indexOf('function pathD('),zoneSource.indexOf('function plantingPositions(')),context);
 vm.runInContext(zoneSource.slice(zoneSource.indexOf('function draw(){'),zoneSource.indexOf('function quantity(')),context);
 context.draw();return shapes.find(s=>s.tag==='path').attrs;
}
function verifyPaths(center={x:500,y:500}){
 const shapes=descendants(nodes.get('ps-preview'));
 for(const feature of f.api.snapshot().features.filter(f=>f.type==='path'&&f.zone==='ChildrenGarden')){
  const projected=shapes.find(s=>s.tagName==='path'&&s.getAttribute('data-feature-id')===feature.id);
  assert(projected,'the section must project the same curved SVG pathway, not a straight polyline');
  const flat=flatPath(feature);
  assert.equal(projected.getAttribute('d'),flat.d,'same saved control points and curve commands in both views');
  assert.equal(Number(projected.getAttribute('stroke-width')),flat['stroke-width'],'same recorded width before projection');
  assert.equal(projected.getAttribute('stroke-linecap'),flat['stroke-linecap']);
  assert.equal(projected.getAttribute('stroke-linejoin'),flat['stroke-linejoin']);
  const matrix=projected.getAttribute('transform').match(/^matrix\(([^)]+)\)$/)[1].trim().split(/[,\s]+/).map(Number);
  const [a,b,c,d,e,g]=matrix;
  // Includes offset points across the path's width: the footprint, not just its centreline, is projected.
  for(const p of [...feature.points,{x:300+flat['stroke-width']/2,y:500},{x:300-flat['stroke-width']/2,y:500}]){
   assert(Math.abs(a*p.x+c*p.y+e-((p.x-center.x)-(p.y-center.y)))<1e-8,'same ground X transform');
   assert(Math.abs(b*p.x+d*p.y+g-((p.x-center.x)+(p.y-center.y))*.48)<1e-8,'same ground Y transform');
  }
 }
 assert(!shapes.some(s=>s.getAttribute('data-feature-id')==='other-path'),'another section’s pathway stays out');
}
function renderedPositions(){return new Map(nodes.get('ps-symbols').children.filter(c=>c.tagName==='circle').map(c=>[c.getAttribute('data-plant-id'),{x:Number(c.getAttribute('cx')),y:Number(c.getAttribute('cy'))}]));}
function verifyProjection(flat){const groups=descendants(nodes.get('ps-preview')).filter(c=>c.tagName==='g'&&c.getAttribute('data-plant-id'));assert.equal(groups.length,8);for(const g of groups){const p=flat.get(g.getAttribute('data-plant-id'));assert(p,'each projected plant has the same plan identity');const shadow=g.children.find(c=>c.tagName==='ellipse');assert.equal(Number(shadow.getAttribute('cx'))-35,p.x-p.y);assert(Math.abs(Number(shadow.getAttribute('cy'))-15-(p.x+p.y-1000)*.48)<1e-8,'same ground projection');}}
drain();window.openGarden3D('ChildrenGarden');drain();
let flat=renderedPositions();assert.equal(flat.size,8,'one existing + four grid plants + three hedge plants');
// Section membership follows displayed geometry when native SVG hit-testing throws,
// even if an old zone label is missing or disagrees with the saved position.
polygon.isPointInFill=()=>{throw Error('unsupported');};
saved[0].zone='WrongSection';saved.push({id:'outside-section',x_cm:1500,y_cm:6800,zone:'ChildrenGarden'});
listeners.get('gardendex:planchange')();drain();
assert(renderedPositions().has('existing'),'inside saved plant does not need a matching zone label');
assert(!renderedPositions().has('outside-section'),'matching zone label cannot include an outside position');
delete saved[0].zone;saved.pop();listeners.get('gardendex:planchange')();drain();flat=renderedPositions();

assert.deepEqual(flat.get('existing'),{x:200,y:200},'saved survey Y transform applied once');
assert.deepEqual(flat.get('grid:0'),{x:450,y:450});
assert.equal(nodes.get('ps-symbols').children.filter(c=>c.tagName==='text').length,3,'one label per group plus existing plant');
nodes.get('ps-3d').onclick();verifyProjection(flat);verifyPaths();
assert.equal(descendants(nodes.get('ps-preview')).filter(c=>c.tagName==='text').length,3);
assert.match(descendants(nodes.get('ps-preview')).find(c=>c.tagName==='p').textContent,/heights and plant forms are illustrative/);
// Group labels must stay on the same visible member despite projected depth sorting.
const originalHedgePoints=JSON.parse(JSON.stringify(f.api.snapshot().features.find(p=>p.id==='hedge').points));
function verifyHedgeLabel(id){
 const at=renderedPositions().get(id);
 assert(at,'the label anchor is a visible flat-plan member');
 const flatLabel=nodes.get('ps-symbols').children.find(c=>c.tagName==='text'&&c.textContent==='Holly × 3');
 assert.equal(Number(flatLabel.getAttribute('x')),at.x+46);
 assert.equal(Number(flatLabel.getAttribute('y')),at.y+12);
 const groups=descendants(nodes.get('ps-preview')).filter(c=>c.tagName==='g'&&c.children.some(t=>t.tagName==='text'&&t.textContent==='Holly × 3'));
 assert.equal(groups.length,1,'one label for the whole group');
 assert.equal(groups[0].getAttribute('data-plant-id'),id,'the section label stays on the same member as the flat plan');
 const depths=descendants(nodes.get('ps-preview')).filter(c=>c.tagName==='g'&&c.getAttribute('data-plant-id')).map(g=>Number(g.children.find(c=>c.tagName==='ellipse').getAttribute('cy')));
 assert.deepEqual(depths,[...depths].sort((a,b)=>a-b),'label anchoring preserves back-to-front plant drawing');
}
for(const [points,id] of [
 [[...originalHedgePoints].reverse(),'hedge:0'],
 [[{x:1500,y:1500},{x:100,y:100}],'hedge:1'] // first member outside the selected outline
]){
 f.api.update(d=>{d.features.find(p=>p.id==='hedge').points=points;});
 const stored=f.values.get(guestKey),writes=f.writes;
 listeners.get('gardendex:planchange')();drain();verifyHedgeLabel(id);
 nodes.get('ps-2d').onclick();drain();nodes.get('ps-3d').onclick();drain();verifyHedgeLabel(id);
 assert.equal(f.writes,writes,'label selection and view switches do not save');
 assert.equal(f.values.get(guestKey),stored,'saved group data remains unchanged by rendering');
}
f.api.update(d=>{d.features.find(p=>p.id==='hedge').points=originalHedgePoints;});
listeners.get('gardendex:planchange')();drain();verifyHedgeLabel('hedge:0');
// Missing/blank coordinates must never create a false marker in either view.
saved.push({id:'missing-x',x_cm:null,y_cm:6800,unknown:'retain'},
 {id:'blank-y',x_cm:200,y_cm:' '},
 {id:'removed-bad',x_cm:null,y_cm:null,status:'Removed'});
listeners.get('gardendex:planchange')();drain();
assert.equal(renderedPositions().size,8,'invalid locations are omitted without changing valid plants');
verifyProjection(renderedPositions());
assert.match(nodes.get('ps-notice').textContent,/2 saved plant records need coordinates/);
assert.match(descendants(nodes.get('ps-preview')).find(c=>c.tagName==='p').textContent,/2 saved plant records need coordinates/);
assert.equal(saved[1].unknown,'retain');
saved.splice(1);listeners.get('gardendex:planchange')();drain();
assert(!nodes.get('ps-notice').textContent.includes('need coordinates'),'notice clears when data is corrected');
// A saved move must relocate all derived members consistently in both views.
f.api.update(d=>{d.features[0].points[0].x+=100;});listeners.get('gardendex:planchange')();drain();
flat=renderedPositions();assert.deepEqual(flat.get('grid:0'),{x:550,y:450});verifyProjection(flat);
assert.equal(JSON.parse(f.values.get(guestKey)).features[0].unknown.keep,true);
assert.equal(JSON.parse(f.values.get(guestKey)).unknown.keep,true);
const beforePathEdit=f.api.snapshot();
f.api.update(d=>{const p=d.features.find(f=>f.id==='curved-path');p.points=p.points.map(point=>({...point,x:point.x+25,y:point.y+15}));});
const updatedPaths=f.values.get(guestKey),pathWrites=f.writes;
listeners.get('gardendex:planchange')();drain();verifyPaths();
nodes.get('ps-2d').onclick();drain();nodes.get('ps-3d').onclick();drain();verifyPaths();
assert.equal(f.values.get(guestKey),updatedPaths,'view switches do not alter saved pathways');
assert.equal(f.writes,pathWrites,'path projection never saves');
rows.forEach(row=>{row.x_cm+=120;row.y_cm-=240;});
listeners.get('gardendex:planchange')();drain();verifyPaths({x:620,y:740});
rows.forEach(row=>{row.x_cm-=120;row.y_cm+=240;});
listeners.get('gardendex:planchange')();drain();verifyPaths();
assert.equal(f.writes,pathWrites,'changed survey origin only redraws the projection');
assert.deepEqual(f.api.snapshot().features.find(f=>f.id==='curved-path').unknown,beforePathEdit.features.find(f=>f.id==='curved-path').unknown);
// Never project a changed boundary after a supplied vertex becomes incomplete.
rows[1].x_cm=null;listeners.get('gardendex:planchange')();drain();
assert.equal(descendants(nodes.get('ps-preview')).filter(c=>c.tagName==='svg').length,0,'incomplete section has no projected outline');
assert.match(nodes.get('ps-preview').innerHTML,/Survey needs review/);
assert.match(nodes.get('ps-notice').textContent,/1 section outline is unavailable/);
rows[1].x_cm=1000;listeners.get('gardendex:planchange')();drain();verifyProjection(renderedPositions());
assert(!nodes.get('ps-notice').textContent.includes('unavailable'),'valid survey reload restores the normal notice');
// A crossing ring with nonzero area is also withheld by the actual section renderer.
const intactRows=JSON.stringify(rows),beforeInvalidWrites=f.writes;
[[0,7000],[1000,6000],[0,6000],[800,7000]].forEach(([x,y],i)=>{rows[i].x_cm=x;rows[i].y_cm=y;});
const crossedRows=JSON.stringify(rows);
listeners.get('gardendex:planchange')();drain();
assert.equal(descendants(nodes.get('ps-preview')).filter(c=>c.tagName==='svg').length,0,'crossing section has no projected outline');
assert.match(nodes.get('ps-preview').innerHTML,/Survey needs review/);
assert.match(nodes.get('ps-notice').textContent,/conflicting survey data/);
assert.equal(JSON.stringify(rows),crossedRows,'neither view repairs or rewrites survey rows');
assert.equal(f.writes,beforeInvalidWrites,'invalid survey display does not write saved plans');
rows.splice(0,rows.length,...JSON.parse(intactRows));listeners.get('gardendex:planchange')();drain();
verifyProjection(renderedPositions());

// Failed proposed-plan reads must stay visible instead of looking like an empty design.
assert(nodes.has('ps-storage-warning'),'storage failure warning exists');
const recoveredPlan=f.values.get(guestKey),writesBefore=f.writes;
f.values.set(guestKey,'{broken');listeners.get('gardendex:planchange')();drain();
assert.equal(nodes.get('ps-storage-warning').hidden,false,'storage failure stays visible in the section view');
assert.equal(renderedPositions().size,1,'existing plants remain available, proposed features are unavailable');
assert.equal(f.values.get(guestKey),'{broken');assert.equal(f.writes,writesBefore);
nodes.get('ps-2d').onclick();drain();
assert.equal(nodes.get('ps-storage-warning').hidden,false,'2D view also shows the warning');
assert.equal(nodes.get('ps-storage-warning').getAttribute('role'),'alert');
f.values.set(guestKey,recoveredPlan);nodes.get('ps-retry-plan').onclick();drain();
assert.equal(nodes.get('ps-storage-warning').hidden,true,'successful explicit retry clears warning');
assert.equal(renderedPositions().size,8,'retry restores all proposed members');
// A one-off denied read must not be hidden by a second snapshot in the same render.
f.failNextReads(1);listeners.get('gardendex:planchange')();drain();
assert.equal(nodes.get('ps-storage-warning').hidden,false,'transient failure remains explicit for this render');
assert.equal(renderedPositions().size,1);
nodes.get('ps-retry-plan').onclick();drain();
assert.equal(nodes.get('ps-storage-warning').hidden,true);assert.equal(renderedPositions().size,8);
nodes.get('ps-3d').onclick();verifyProjection(renderedPositions());
assert.equal(nodes.get('ps-storage-warning').hidden,true,'recovered section view stays complete');
assert.equal(f.writes,writesBefore,'retries only read storage');
assert.equal(f.values.get(guestKey),recoveredPlan,'all saved fields retained during retry');
// Closing tools or switching views ends temporary placement without saving it.
nodes.get('ps-2d').onclick();drain();
const beforeClose=f.values.get(guestKey),beforeCloseWrites=f.writes;
nodes.get('ps-add').onclick();assert(body.classList.contains('ps-editing'));
f.api.start('path');assert(f.nodes.has('zd-finish'));
nodes.get('ps-add').onclick();drain();
assert(!body.classList.contains('ps-editing'));assert(!f.nodes.has('zd-finish'),'closing drawer ends drawing mode');
assert.equal(nodes.get('ps-add').textContent,'+ Edit plan');
nodes.get('ps-add').onclick();f.api.start('path');
nodes.get('ps-3d').onclick();drain();
assert(!body.classList.contains('ps-editing'));assert(!f.nodes.has('zd-finish'),'3D switch also ends drawing mode');
nodes.get('ps-2d').onclick();drain();assert.equal(nodes.get('ps-add').textContent,'+ Edit plan');
assert.equal(f.writes,beforeCloseWrites);assert.equal(f.values.get(guestKey),beforeClose);
assert.equal(JSON.stringify({rows,saved}),originals,'existing plants and survey rows unchanged');
assert.deepEqual(JSON.parse(f.values.get(guestKey)).features.find(p=>p.id==='string-path'),pathways.find(p=>p.id==='string-path'),'both renderers preserve saved coordinate strings and unknown fields');
console.log('Planting layout passed: shared pathway curves/projected widths, grid/hedge geometry, invalid-data guards, matching 2D/projected positions, consistent group label anchors, saved move, persistent storage-failure warnings, read-only recovery and unchanged source data.');
