function sanitizePayload_(value) {
  var sensitive = {
    password: true,
    accessToken: true,
    newPassword: true,
    base64: true,
    token: true,
    sessionToken: true,
    password_hash: true,
    password_salt: true,
    tracking_token_hash: true,
    token_consulta_hash: true
  };
  function walk(v, depth) {
    if (depth > 5) return '[TRUNCATED]';
    if (Array.isArray(v)) return v.slice(0, 50).map(function(x) {
      return walk(x, depth + 1);
    });
    if (v && typeof v === 'object') {
      var o = {
      };
      Object.keys(v).slice(0, 100).forEach(function(k) {
        o[k] = sensitive[k] ? '[REDACTED]' : walk(v[k], depth + 1);
      });
      return o;
    }
    var s = v === undefined ? null : v;
    return typeof s === 'string' && s.length > 1000 ? s.slice(0, 1000) + '…' : s;
  }
  return walk(value, 0);
}

function logError_(e, ctx, modulo, accion, payload) {
  try {
    return dbInsert_('ERRORES', {
      error_id: uuid_('ERR'),
      tx_id: (ctx && ctx.txId) || '',
      usuario_id: (ctx && ctx.usuarioId) || '',
      modulo: modulo || '',
      accion: accion || '',
      error_code: (e && e.gmsCode) || 'SYSTEM_ERROR',
      mensaje_usuario: userMessageForError_(e),
      mensaje_tecnico: (e && e.message) || String(e),
      stack_trace: (e && e.stack) || '',
      payload_resumido: JSON.stringify(jsonSafe_(sanitizePayload_(payload || {
      }))).slice(0, 10000),
      fecha_hora: now_(),
      resuelto: false
    }, ctx || {
    });
  } catch (ignore) {
    console.error(e);
    return null;
  }
}

