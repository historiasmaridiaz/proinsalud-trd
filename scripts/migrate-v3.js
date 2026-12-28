// Explicit, additive migration of the existing PostgreSQL database.
const fs=require('node:fs');const path=require('node:path');const {getPool}=require('../server/db');
(async()=>{
 const pool=getPool(),c=await pool.connect();
 try{
  const {rows:[r]}=await c.query("select to_regclass('gms.records') is not null as existing");
  if(!r.existing)throw Object.assign(Error('No existe la base GMS original.'),{code:'GMS_SCHEMA_MISSING'});
  await c.query("set lock_timeout='15s'; set statement_timeout='120s'");
  await c.query(fs.readFileSync(path.join(__dirname,'../supabase/03_actualizacion_v3.sql'),'utf8'));
  console.log('Migración V3 aplicada correctamente. No se importaron ni eliminaron registros de negocio.');
 }catch(e){await c.query('rollback').catch(()=>{});throw e;}finally{c.release();await pool.end();}
})().catch(e=>{console.error('Migración V3 no confirmada:',e.code||e.name);process.exitCode=1;}).finally(async()=>{try{await getPool().end()}catch(_){}});
