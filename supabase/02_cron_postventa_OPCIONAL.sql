-- OPCIONAL: solo en producción, después de configurar Vault y habilitar pg_cron y pg_net.
-- El secreto se lee de Vault en tiempo de ejecución. No escribir contraseñas en este archivo.
select cron.schedule('gms-postventa-v2','*/15 * * * *', $job$
  select net.http_get(
    url := rtrim((select decrypted_secret from vault.decrypted_secrets where name='gms_postventa_url'), '/') || '/api/index?job=postventa',
    headers := jsonb_build_object('Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='gms_postventa_cron_secret')),
    timeout_milliseconds := 55000
  );
$job$);
-- Para desactivar: select cron.unschedule('gms-postventa-v2');
