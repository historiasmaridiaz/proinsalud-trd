function audit_(modulo, accion, tipo, id, resumen, before, after, ctx, severity) {
  try {
    return dbInsert_('AUDITORIA', {
      auditoria_id: uuid_('AUD'),
      tx_id: (ctx && ctx.txId) || '',
      usuario_id: (ctx && ctx.usuarioId) || 'SYSTEM',
      sede_id: (ctx && ctx.sedeId) || GMS.DEFAULT_SEDE_ID,
      modulo: modulo,
      accion: accion,
      entidad_tipo: tipo,
      entidad_id: id,
      resumen: resumen || '',
      antes_json: before ? JSON.stringify(jsonSafe_(sanitizePayload_(before))).slice(0, 20000) : '',
      despues_json: after ? JSON.stringify(jsonSafe_(sanitizePayload_(after))).slice(0, 20000) : '',
      fecha_hora: now_(),
      request_id: (ctx && ctx.requestId) || '',
      severidad: severity || 'INFO'
    }, ctx || {
    });
  } catch (e) {
    console.error(e);
    return null;
  }
}
