-- Ejecutar SOLO tras configurar Meta y el dominio HTTPS, pg_cron, pg_net y Vault.
-- Usa los mismos secretos de 02_cron_postventa_OPCIONAL.sql.
select cron.schedule('gms-wa-replies-v3','* * * * *', $job$
 select net.http_get(url := rtrim((select decrypted_secret from vault.decrypted_secrets where name='gms_postventa_url'), '/') || '/api/index?job=whatsapp-replies',
 headers := jsonb_build_object('Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='gms_postventa_cron_secret')),
 timeout_milliseconds := 55000);
$job$);
-- Desactivar: select cron.unschedule('gms-wa-replies-v3');
