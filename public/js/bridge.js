/* Transport compatible with google.script.run; bounded waits, no automatic retry of writes. */
(() => {
  const methods = ['api','publicApi','gmsBatchRead','gmsFastContactDirectory','gmsPublicReservationLoad','gmsPublicReservationAvailability','gmsPublicReservationConfirm'];
  function runner(success=()=>{},failure=console.error,signal=null) {
    const r = {withSuccessHandler:fn=>runner(fn,failure,signal),withFailureHandler:fn=>runner(success,fn,signal),withSignal:s=>runner(success,failure,s)};
    for (const method of methods) r[method]=(...args)=>{
      const timer=new AbortController();
      const timeout=setTimeout(()=>timer.abort(),55000);
      const abort=()=>timer.abort();
      if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
      return fetch('/api/index',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({method,args}),signal:timer.signal})
        .then(async res=>{const result=await res.json();if(!res.ok||!result.ok)throw new Error(result.error||'No se pudo conectar al servidor.');return result.value;})
        .then(success).catch(error=>{
          if(signal?.aborted){const e=new Error('Vista reemplazada.');e.name='AbortError';failure(e);}
          else if(timer.signal.aborted){const e=new Error('La solicitud tardó demasiado. Si estabas guardando, verifica el registro antes de repetir la operación.');e.name='TimeoutError';failure(e);}
          else failure(error);
        }).finally(()=>{clearTimeout(timeout);signal?.removeEventListener('abort',abort);});
    };return r;
  }
  window.google={script:{get run(){return runner();},url:{getLocation:cb=>cb({parameter:Object.fromEntries(new URLSearchParams(location.search)),parameters:{},hash:location.hash})}}};
})();
