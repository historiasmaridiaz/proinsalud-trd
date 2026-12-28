-- Solo servidor HTTPS publicado y Vault configurado; no activa Postventa masiva.
select cron.schedule('gms-wa-tests-v5','* * * * *',$job$
 select net.http_get(url:=rtrim((select decrypted_secret from vault.decrypted_secrets where name='gms_postventa_url'),'/')||'/api/index?job=whatsapp-tests',headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='gms_postventa_cron_secret')),timeout_milliseconds:=30000);
$job$);
