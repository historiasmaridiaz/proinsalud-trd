/* Propuestas archivísticas: no asigna códigos ni retenciones sin revisión. */
const analysis59 = (()=>{
 const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
 const unique=xs=>[...new Map(xs.filter(Boolean).map(x=>[normalize(x),x])).values()];
 function match(text,catalog){
  const lines=String(text||'').split(/\n|(?<=[.!?;])\s+/).map(x=>x.trim()).filter(Boolean), rows=[];
  const contains=(line,phrase)=>{const q=normalize(phrase);return q.length>=4&&(' '+normalize(line)+' ').includes(' '+q+' ')};
  for(const c of catalog){const names=[c.name||c.title,...(c.docs||[])];const hits=lines.filter(l=>names.some(n=>contains(l,n)));if(!hits.length)continue;rows.push({series:c.title,subseries:c.name||'',documents:unique((c.docs||[]).filter(n=>hits.some(l=>contains(l,n)))),evidence:hits[0],note:'Coincidencia literal con TRD/CCD; revisar contexto.'});}
  for(const l of String(text||'').split(/\n/)){const m=/^\s*(?:[-•]\s*)?serie\s*[:=]\s*([^;|]+)(?:[;|]\s*subserie\s*[:=]\s*([^;|]+))?(?:[;|]\s*(?:tipos? documentales?|documentos?)\s*[:=]\s*(.+))?$/i.exec(l);if(m)rows.push({series:m[1].trim(),subseries:m[2]?.trim()||'',documents:unique((m[3]||'').split(/[,;]/).map(x=>x.trim())),evidence:l,note:'Identificación explícita en texto; revisar.'});}
  return sanitize(rows,text);
 }
 function sanitize(rows,text){if(!Array.isArray(rows))throw Error('Respuesta sin tabla de propuestas.');const out=new Map();for(const r of rows.slice(0,150)){if(!r||typeof r!=='object')continue;let series=clean(r.series),subseries=clean(r.subseries),evidence=clean(r.evidence,2000);if(!series||!evidence||!String(text).includes(evidence))continue;const k=normalize(series)+'|'+normalize(subseries);let documents=unique((Array.isArray(r.documents)?r.documents:[]).filter(v=>typeof v==='string').map(v=>clean(v))).slice(0,50);if(out.has(k)){const p=out.get(k);p.documents=unique([...p.documents,...documents]);continue;}out.set(k,{series,subseries,documents,evidence,note:clean(r.note,1000)});}return [...out.values()];}
 // Contraste local: no transmite el catálogo ni adopta códigos de otra oficina.
 function ground(rows,catalog){
  const phrase=s=>normalize(s).split(' ').filter(Boolean).join(' ');
  const meaningful=s=>phrase(s).split(' ').length>=2&&phrase(s).length>=8;
  const has=(a,b)=>meaningful(b)&&(' '+phrase(a)+' ').includes(' '+phrase(b)+' ');
  return rows.map(r=>{
   const matches=[];for(const c of catalog){
    const exact=normalize(c.title)===normalize(r.series)&&normalize(c.name)===normalize(r.subseries);
    const sameSub=!!r.subseries&&meaningful(c.name)&&normalize(c.name)===normalize(r.subseries);
    const docHit=(c.docs||[]).some(d=>has(r.evidence,d)||r.documents.some(x=>meaningful(d)&&normalize(x)===normalize(d)));
    const evidenceHit=has(r.evidence,c.name);
    if(!exact&&!sameSub&&!docHit&&!evidenceHit)continue;
    const score=(exact?100:sameSub?80:evidenceHit?60:40)+(c.scope==='actual'?200:0)+(c.source==='TRD de trabajo'?5:0);
    matches.push({...c,exact,score});
   }
   matches.sort((a,b)=>b.score-a.score);const refs=[];const seen=new Set();for(const m of matches){const k=[m.scope,m.area,m.code,normalize(m.title),normalize(m.name)].join('|');if(seen.has(k))continue;seen.add(k);refs.push(m);if(refs.length===4)break;}
   const exactCurrent=matches.filter(m=>m.exact&&m.scope==='actual');const keys=new Set(exactCurrent.map(m=>m.code));const canonical=keys.size===1?exactCurrent[0]:null;
   const refText=refs.length?refs.map(m=>m.source+' · '+m.area+' · '+m.code+' · '+m.title+(m.name?' / '+m.name:'')+(m.exact?' (denominación coincidente)':' (posible coincidencia)')).join(' | '):'Sin coincidencia específica en el catálogo consultado. Revisar como posible nueva agrupación.';
   return {...r,series:canonical?.title||r.series,subseries:canonical?.name??r.subseries,note:[r.note,'Contraste institucional: '+refText,'Referencias orientativas; validar procedencia, códigos y valoración.'].filter(Boolean).join('\n'),catalogStatus:canonical?'Coincidencia en dependencia':refs.length?'Referencia por validar':'Sin coincidencia'};
  });
 }
 function prepare(rows,p,v,id){const s=clean(v.s),u=clean(v.u),title=clean(v.title),name=clean(v.name),why=clean(v.why,2000);if(!/^\d+$/.test(s)||u&&!/^\d+$/.test(u)||!title||!!u!==!!name||!why)throw Error('Completa códigos, nombres y justificación.');const prior=rows.find(r=>r.s===s&&r.u===u);if(prior&&prior.status==='Anulada')throw Error('Reactiva la serie manualmente antes de modificarla.');if(rows.some(r=>r.s===s&&normalize(r.title)!==normalize(title)))throw Error('El código de serie tiene otro nombre. Usa la actualización manual para renombrar una serie.');if(rows.some(r=>r.s===s&&!!r.u!==!!u))throw Error('No mezcles una serie simple y sus subseries; revisa la clasificación manual.');const g=clean(v.g),c=clean(v.c),proc=clean(v.proc,15000),sup=v.sup||[],f=v.f||[];if(!/^\d+$/.test(g)||!/^\d+$/.test(c)||!proc||!sup.length||!f.length||sup.some(x=>!['P','EL','D'].includes(x))||f.some(x=>!['CT','S','E','M/D'].includes(x)))throw Error('Completa y valida retención, soporte, disposición y procedimiento.');const docs=[...(prior?.docs||[])];for(const n of unique(String(v.docs||'').split(/\n/).map(x=>x.trim()))){if(!docs.some(d=>normalize(d.name)===normalize(n)))docs.push({name:n,p:false,el:'',d:false});}const record={...prior,id:prior?.id||id,s,title:prior?.title||title,u,name,g,c,sup:[...new Set([...sup,...docs.flatMap(d=>[d.p?'P':'',d.el?'EL':'',d.d?'D':''].filter(Boolean))])],f:[...new Set(f)],proc,docs,status:prior?'Modificada':'Nueva'};return {record,next:prior?rows.map(r=>r.id===prior.id?record:r):[...rows,record],prior,why};}
 return {match,sanitize,prepare,normalize,ground};
})();
