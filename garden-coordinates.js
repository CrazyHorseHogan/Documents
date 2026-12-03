/* Shared read-only conversion for saved plant positions. No missing value becomes zero. */
(()=>{'use strict';
function coordinate(value){
 if(typeof value!=='number'&&(typeof value!=='string'||value.trim()===''))return null;
 const number=Number(value);
 return Number.isFinite(number)?number:null;
}
function toDisplay(record){
 const x=coordinate(record?.x_cm),y=coordinate(record?.y_cm);
 if(x===null||y===null)return null;
 // Retain the established SVG Y-origin conversion, not a new garden measurement.
 return {x,y:7000-y};
}
// Test a derived ring only; retain supplied closing/repeated vertices in the result.
function simpleOutline(points){
 const same=(a,b)=>a.x===b.x&&a.y===b.y;
 const ring=points.filter((p,i)=>i===0||!same(p,points[i-1]));
 if(ring.length>1&&same(ring[0],ring[ring.length-1]))ring.pop();
 if(ring.length<3)return false;
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const on=(a,b,p)=>p.x>=Math.min(a.x,b.x)&&p.x<=Math.max(a.x,b.x)&&p.y>=Math.min(a.y,b.y)&&p.y<=Math.max(a.y,b.y);
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],c=ring[(i+2)%ring.length],turn=cross(a,b,c);
  if(!Number.isFinite(turn))return false;
  // Adjacent edges may continue straight, but cannot double back over each other.
  if(turn===0&&((a.x-b.x)*(c.x-b.x)+(a.y-b.y)*(c.y-b.y))>0)return false;
  for(let j=i+1;j<ring.length;j++){
   if(j===i+1||(i===0&&j===ring.length-1))continue;
   const c=ring[j],d=ring[(j+1)%ring.length];
   const abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
   if(![abC,abD,cdA,cdB].every(Number.isFinite))return false;
   if((abC===0&&on(a,b,c))||(abD===0&&on(a,b,d))||(cdA===0&&on(c,d,a))||(cdB===0&&on(c,d,b)))return false;
   if(((abC>0&&abD<0)||(abC<0&&abD>0))&&((cdA>0&&cdB<0)||(cdA<0&&cdB>0)))return false;
  }
 }
 return true;
}
// Validate complete supplied sections; never repair a boundary by dropping vertices.
function survey(rows){
 const grouped=new Map(),sections=Object.create(null),invalidSections=[];
 let unassignedRows=0;
 for(const row of Array.isArray(rows)?rows:[]){
  if(typeof row?.polygon!=='string'||!row.polygon.trim()){unassignedRows++;continue;}
  if(!grouped.has(row.polygon))grouped.set(row.polygon,[]);
  grouped.get(row.polygon).push(row);
 }
 for(const [name,source] of grouped){
  const points=source.map(row=>({x:coordinate(row.x_cm),y:coordinate(row.y_cm),order:coordinate(row.point_order),pointName:row.geogebra_point}));
  const bad=points.length<3||points.some(p=>p.x===null||p.y===null||p.order===null)||
   new Set(points.map(p=>p.order)).size!==points.length||new Set(points.map(p=>`${p.x},${p.y}`)).size<3;
  if(bad){invalidSections.push(name);continue;}
  points.sort((a,b)=>a.order-b.order);
  const area=points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p.x*q.y-q.x*p.y;},0);
  if(!Number.isFinite(area)||area===0||!simpleOutline(points)){invalidSections.push(name);continue;}
  sections[name]=points;
 }
 return {sections,invalidSections,unassignedRows};
}
// Native SVG hit-testing when available; otherwise use the actual displayed vertices.
function containsPoint(polygon,point){
 const x=coordinate(point?.x),y=coordinate(point?.y);
 if(!polygon||x===null||y===null)return false;
 if(typeof DOMPoint==='function'&&typeof polygon.isPointInFill==='function'){
  try{return polygon.isPointInFill(new DOMPoint(x,y));}catch{/* Use the same polygon below. */}
 }
 try{
  const list=polygon.points,n=list?.numberOfItems;
  if(!Number.isInteger(n)||n<3)return false;
  const vertices=Array.from({length:n},(_,i)=>{const p=list.getItem(i);return {x:coordinate(p.x),y:coordinate(p.y)};});
  if(vertices.some(p=>p.x===null||p.y===null))return false;
  const area=vertices.reduce((sum,a,i)=>{const b=vertices[(i+1)%n];return sum+a.x*b.y-b.x*a.y;},0);
  if(!Number.isFinite(area)||area===0)return false;
  let inside=false;
  for(let i=0,j=n-1;i<n;j=i++){
   const a=vertices[j],b=vertices[i];
   if((x-a.x)*(b.y-a.y)===(y-a.y)*(b.x-a.x)&&x>=Math.min(a.x,b.x)&&x<=Math.max(a.x,b.x)&&y>=Math.min(a.y,b.y)&&y<=Math.max(a.y,b.y))return true;
   if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
 }catch{return false;}
}
window.gardenDexCoordinates=Object.freeze({toDisplay,survey,containsPoint});
})();
