-- SOLO LECTURA. No envía mensajes ni cambia registros. Ejecutar consultas separadas si se desea.
select key, value as ultimo_evento from gms.properties where key='WA_LAST_WEBHOOK';
select count(*) as mensajes_recibidos, max(received_at) as ultimo_mensaje from gms.wa_inbox;
select state, count(*) as total from gms.wa_reply group by state order by state;
select state, count(*) as total from gms.wa_test_jobs group by state order by state;
-- Ejecutar únicamente si pg_cron está habilitado:
select jobid, jobname, schedule, active from cron.job where jobname like 'gms-%' order by jobname;
-- No se muestran contraseñas, números de clientes ni cuerpos de mensajes.
