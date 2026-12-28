// Copy only the previous local configuration; never print credentials.
const fs=require('node:fs');
const path=require('node:path');
const {parseEnv}=require('node:util');
const root=path.resolve(__dirname,'..');
const target=path.join(root,'.env');
const source=process.argv[2];
function main(){
 if(fs.existsSync(target)){console.log('Ya existe .env en esta carpeta. No se sobrescribió; puedes continuar con las pruebas.');return;}
 const base=path.resolve(require('node:os').homedir(),'Downloads');
 const candidates=[path.join(base,'GMS_CONTROL_V3_LISTO'),path.join(base,'GMS_CONTROL_V3_LISTO','GMS_CONTROL_V3_LISTO'),path.join(base,'GMS_CONTROL_WEB_SUPABASE_VERCEL (1)','GMS_CONTROL_WEB'),path.join(base,'GMS_CONTROL_WEB_SUPABASE_VERCEL','GMS_CONTROL_WEB')];
 const origin=source||candidates.find(p=>path.resolve(p)!==root&&fs.existsSync(path.join(p,'.env')));
 if(!origin) throw Error('No se encontró la configuración anterior. Ejecuta npm.cmd run prepare-local -- \"RUTA_DE_TU_PROYECTO_ANTERIOR\".');
 const old=path.resolve(origin);
 if(old===root) throw Error('La carpeta original debe ser distinta de la nueva.');
 const oldEnv=path.join(old,'.env');
 if(!fs.existsSync(oldEnv)) throw Error('No se encontró .env en la carpeta original. Revisa la ruta.');
 let text=fs.readFileSync(oldEnv,'utf8').replace(/^\uFEFF/,'');
 const oldValues=parseEnv(text);
 if(!oldValues.DATABASE_URL || /YOUR-DATABASE-PASSWORD|PROJECT_REF/.test(oldValues.DATABASE_URL)) throw Error('DATABASE_URL original no configurada.');
 const url=new URL(oldValues.DATABASE_URL);if(!['postgres:','postgresql:'].includes(url.protocol)||!url.password)throw Error('DATABASE_URL original no válida.');
 const flags={WA_SEND_ENABLED:'false',WA_AUTO_REPLY_ENABLED:'false',WA_ALLOW_ALL_RECIPIENTS:'false',CRON_CONFIGURED:'false',APP_URL:'http://localhost:3000',PORT:'3000'};
 for(const [key,value] of Object.entries(flags)){
  const re=new RegExp('^\\s*(?:export[ \\t]+)?'+key+'[ \\t]*=[^\\r\\n]*','gm');
  text=text.replace(re,'');text+='\n'+key+'='+value+'\n';
 }
 // Recover the trusted certificate from the original installation if needed.
 const cert=path.join(old,'supabase-ca.crt');
 if(!oldValues.DATABASE_CA && fs.existsSync(cert)){
  const pem=fs.readFileSync(cert,'utf8').trim();if(!pem.includes('-----BEGIN CERTIFICATE-----'))throw Error('El certificado original no tiene formato PEM.');
  text=text.replace(/^\s*(?:export[ \t]+)?DATABASE_CA[ \t]*=[^\r\n]*/gm,'');
  text+='\nDATABASE_CA="'+pem.replace(/\r?\n/g,'\\n')+'"\n';
 }
 const final=parseEnv(text);for(const [k,v] of Object.entries(flags))if(final[k]!==v)throw Error('No se pudo verificar '+k);
 if(final.DATABASE_URL!==oldValues.DATABASE_URL)throw Error('La conexión cambió durante la preparación; no se escribió nada.');
 fs.writeFileSync(target,text,{flag:'wx',mode:0o600});
 console.log('Configuración local recuperada. WhatsApp y tareas automáticas desactivados. No se modificó la carpeta original ni la base de datos.');
}
try{main()}catch(e){console.error('Preparación:',e instanceof TypeError?'Configuración de origen no válida.':e.message);process.exitCode=1;}
