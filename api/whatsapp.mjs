// Vercel web-standard Request: preserve exact bytes for Meta HMAC.
import handler from '../server/whatsapp-webhook.js';
export default {async fetch(request){
 const url=new URL(request.url);const headers=Object.fromEntries(request.headers.entries());let rawBody;
 if(request.method==='POST'){
  const reader=request.body?.getReader();let size=0;const chunks=[];if(reader){for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024*1024){await reader.cancel();return new Response('Too large',{status:413});}chunks.push(Buffer.from(value));}}rawBody=Buffer.concat(chunks);
 }
 const responseHeaders=new Headers();let body='';const res={statusCode:200,setHeader(k,v){responseHeaders.set(k,v);},end(v){body=v??'';}};
 await handler({method:request.method,url:url.pathname+url.search,headers,rawBody},res);
 return new Response(body,{status:res.statusCode,headers:responseHeaders});
}};
