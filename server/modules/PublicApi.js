var PUBLIC_HANDLERS = {
  'public.services': function(p) {
    return publicServices_(p)
  },
  'public.availability': function(p) {
    return publicAvailability_(p)
  },
  'public.booking.create': function(p) {
    return publicCreateBooking_(p)
  },
  'public.booking.lookup': function(p) {
    return publicLookupBooking_(p)
  }
};
function publicApi(action, payload, requestId) {
  try {
    var h = PUBLIC_HANDLERS[action];
    if (!h) throw appError_('PERMISSION', 'PUBLIC_ACTION_DENIED', 'Acción pública no permitida.');
    publicRateLimit_(action);
    return ok_(h(payload || {
    }, requestId), '', requestId, {
      serverTime: toIso_(now_())
    });
  } catch (e) {
    logError_(e, null, 'PUBLIC_API', action, payload);
    return fail_(userMessageForError_(e), e.gmsCode || 'SYSTEM_ERROR', requestId);
  }
}

function publicRateLimit_(action) {
  var cache = CacheService.getScriptCache(), key = 'pubrl:' + action + ':' + Utilities.formatDate(now_(), GMS.TZ, 'yyyyMMddHHmm'),
  n = asNumber_(cache.get(key), 0);
  if (n > 120) throw appError_('BUSINESS_RULE', 'RATE_LIMIT', 'Demasiadas solicitudes. Intenta nuevamente en unos minutos.');
  cache.put(key, String(n + 1), 120);
}

function publicServices_() {
  return listServices_({
    publicOnly: true,
    page: 1,
    pageSize: 100
  }, {
    isSystem: true,
    sedeId: GMS.DEFAULT_SEDE_ID
  }).items;
}

function publicAvailability_(p) {
  return getAvailability_(p, {
    isSystem: true,
    sedeId: p.sede_id || GMS.DEFAULT_SEDE_ID
  });
}

function publicCreateBooking_(p, requestId) {
  if (p.website) throw appError_('BUSINESS_RULE', 'BOT_REJECTED', 'Solicitud rechazada.');
  var ctx = {
    isSystem: true,
    usuarioId: 'PUBLIC',
    sedeId: p.sede_id || GMS.DEFAULT_SEDE_ID,
    requestId: requestId || uuid_('REQ')
  };
  return createBooking_(Object.assign({
  }, p, {
    canal_origen: 'WEB'
  }), ctx);
}

function publicLookupBooking_(p) {
  requireFields_(p, ['codigo_consulta', 'token']);
  var tokenHash = sha256Hex_(p.token);
  var r = dbFindOne_('AGENDA', function(x) {
    return x.codigo_consulta === p.codigo_consulta && x.token_consulta_hash === tokenHash;
  });
  if (!r) throw appError_('NOT_FOUND', 'BOOKING_NOT_FOUND', 'No encontramos una reserva con esos datos.');
  return {
    reserva_id: r.reserva_id,
    codigo_consulta: r.codigo_consulta,
    fecha_inicio: r.fecha_inicio,
    fecha_fin_estimada: r.fecha_fin_estimada,
    estado: r.estado,
    nombre_contacto: r.nombre_contacto
  };
}
