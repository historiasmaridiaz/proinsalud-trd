function ok_(data, message, requestId, meta) {
  return {
    success: true,
    data: jsonSafe_(data),
    message: message || '',
    errorCode: null,
    requestId: requestId || null,
    meta: jsonSafe_(meta || {
    })
  };
}

function fail_(message, code, requestId, meta) {
  return {
    success: false,
    data: null,
    message: message || 'No fue posible completar la operación.',
    errorCode: code || 'SYSTEM_ERROR',
    requestId: requestId || null,
    meta: jsonSafe_(meta || {
    })
  };
}

function appError_(category, code, message, details) {
  var e = new Error(message || code);
  e.gmsCategory = category || 'SYSTEM';
  e.gmsCode = code || 'SYSTEM_ERROR';
  e.gmsDetails = details || null;
  return e;
}

function userMessageForError_(e) {
  if (e && e.message && e.gmsCategory !== 'SYSTEM') return e.message;
  return 'Ocurrió un error interno. La operación no fue completada.';
}
