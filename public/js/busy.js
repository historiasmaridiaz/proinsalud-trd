/* GMS V4: each asynchronous UI action owns its busy indicator and lock. */
(function(root){
 'use strict';
 const active=new WeakMap();
 function buttonFor(target,event){
  if(event?.type==='submit')return event.submitter||Array.from(target.elements||[]).find(x=>x.matches?.('button[type=submit],input[type=submit]'))||null;
  return target?.matches?.('button,input[type=button],input[type=submit],[role=button]')?target:null;
 }
 function mark(button){
  if(!button)return ()=>{};
  const aria=button.getAttribute('aria-busy'),disabled=button.getAttribute('aria-disabled');
  button.classList.add('gms-action-busy');button.setAttribute('aria-busy','true');button.setAttribute('aria-disabled','true');
  return ()=>{button.classList.remove('gms-action-busy');for(const [k,v] of [['aria-busy',aria],['aria-disabled',disabled]])v===null?button.removeAttribute(k):button.setAttribute(k,v);};
 }
 function report(error){if(error?.name==='AbortError')return;if(typeof root.toast==='function')root.toast(error?.message||'No fue posible completar la operación.','error');else console.error(error);}
 function run(target,event,callback){
  const button=buttonFor(target,event),owner=event?.type==='submit'?target:(button||target);
  if(!owner)return callback();
  if(active.has(owner)||(button&&active.has(button))){event?.preventDefault?.();event?.stopImmediatePropagation?.();return false;}
  const token={};active.set(owner,token);if(button&&button!==owner)active.set(button,token);
  let clear=()=>{};
  const finish=()=>{clear();if(active.get(owner)===token)active.delete(owner);if(button&&active.get(button)===token)active.delete(button);};
  let result;try{result=callback();}catch(error){finish();report(error);return false;}
  if(!result||typeof result.then!=='function'){finish();return result;}
  clear=mark(button);
  return Promise.resolve(result).catch(report).finally(finish);
 }
 function handler(callback){return function(event){return run(this,event,()=>callback.call(this,event));};}
 // Also blocks a second click/Enter while a form submission is pending, without
 // disabling the form controls (their values must still be present in FormData).
 if(root.document){root.document.addEventListener('click',e=>{const b=e.target.closest?.('button,input[type=submit],input[type=button],[role=button]');if(b&&(active.has(b)||(b.form&&active.has(b.form)))){e.preventDefault();e.stopImmediatePropagation();}},true);root.document.addEventListener('submit',e=>{if(active.has(e.target)){e.preventDefault();e.stopImmediatePropagation();}},true);}
 root.GMSBusy={run,handler};
 if(typeof module!=='undefined')module.exports=root.GMSBusy;
})(typeof window!=='undefined'?window:globalThis);
