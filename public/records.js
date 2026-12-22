/* V5.8: independent record deltas, with a lossless compatibility snapshot. */
const recordMaps58=new Set(['drafts','trd_data','meta','approvals','orgLayout']);
const recordArrays58=new Set(['organigrama','ccd','entrevistas','trd_changelog']);
function recordKind58(p,v){
 const obj=v!==null&&typeof v==='object'&&!Array.isArray(v), n=p.length;
 if(obj&&(n===0||p[0]==='periods'&&(n<=2||n===3&&p[2]==='data'||n===4&&p[2]==='data'&&recordMaps58.has(p[3]))))return 'object';
 if(Array.isArray(v)&&p[0]==='periods'&&p[2]==='data'&&(n===4&&recordArrays58.has(p[3])||n===5&&['drafts','trd_data'].includes(p[3])))return 'array';
 return 'value';
}
function recordModule58(p){if(p[0]!=='periods'||p[2]!=='data')return 'meta';return (Object.assign(Object.create(null),{drafts:'trd',trd_data:'trd',approvals:'trd',meta:'trd',ccd:'ccd',entrevistas:'entrevistas',organigrama:'organigrama',orgLayout:'organigrama',organigramApproval:'organigrama',sourceRelationsReviewed:'organigrama',trd_changelog:'historial'}))[p[3]]||'meta';}
function splitRecords58(doc){
 const rows=new Map();
 function put(p,k,v){const m=recordModule58(p);const row={module:m,path:p,key:k,value:v};rows.set(JSON.stringify([m,p,k]),row);}
 function walk(p,v){const kind=recordKind58(p,v);if(kind==='object'){put(p,'',{kind});for(const [k,x] of Object.entries(v))walk([...p,k],x);}
 else if(kind==='array'){const counts=new Map();for(const x of v){if(typeof x?.id==='string'&&x.id)counts.set(x.id,(counts.get(x.id)||0)+1);}
 const order=v.map((x,i)=>typeof x?.id==='string'&&x.id&&counts.get(x.id)===1?'id:'+x.id:p[3]==='trd_changelog'?'pos:'+(v.length-i):'idx:'+i);
 put(p,'',{kind,order});v.forEach((x,i)=>put(p,order[i],{kind:'item',data:x}));}
 else put(p,'',{kind,data:v});}
 walk([],doc);return rows;
}
function recordDelta58(before,after){const a=splitRecords58(before),b=splitRecords58(after),out=[];for(const [k,r] of a){if(!b.has(k))out.push({module:r.module,path:r.path,key:r.key,op:'delete'});}
 for(const [k,r] of b){if(!a.has(k)||!sameCloud(a.get(k).value,r.value))out.push({...r,op:'put'});}return out;}
// Reconstruction also used in automated tests of the wire format.
function rebuildRecords58(rows){
 const doc={};const list=[...rows.values()].filter(r=>!r.key).sort((a,b)=>a.path.length-b.path.length);
 for(const r of list){if(!r.path.length)continue;let x=doc;for(const k of r.path.slice(0,-1)){if(!Object.hasOwn(x,k))throw Error('Ruta incompleta');x=x[k];}
 const v=r.value;let value;if(v.kind==='object')value={};else if(v.kind==='value')value=structuredClone(v.data);else if(v.kind==='array')value=v.order.map(key=>{const item=rows.get(JSON.stringify([r.module,r.path,key]));if(!item||item.value.kind!=='item')throw Error('Colección incompleta');return structuredClone(item.value.data);});else throw Error('Tipo desconocido');
 Object.defineProperty(x,r.path.at(-1),{value,enumerable:true,writable:true,configurable:true});}
 return doc;
}
