/**
 * GMS CONTROL v1.2.6-R22
 * Invitaciones privadas de reserva.
 *
 * Regla: el equipo de GARAJE MOTO SPA define cliente, motocicleta y servicios.
 * El cliente únicamente escoge un horario disponible desde un enlace temporal,
 * único y de un solo uso.
 */

var GMS_RESERVA_LINK_DEFAULT_TTL_MIN_ = 30;
var GMS_RESERVA_LINK_MIN_TTL_MIN_ = 10;
var GMS_RESERVA_LINK_MAX_TTL_MIN_ = 120;
var GMS_RESERVA_LINK_MAX_DAYS_ = 30;

function reservationLinkSystemContext_(requestId, sedeId) {
  return {
    isSystem: true,
    usuarioId: 'PUBLIC-RESERVA-LINK',
    sedeId: sedeId || GMS.DEFAULT_SEDE_ID,
    requestId: requestId || uuid_('REQ'),
    permissions: { '*:*': true }
  };
}

function reservationLinkParseJsonArray_(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    var parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function reservationLinkNormalizeAdditionalIds_(ids) {
  var seen = {};
  return (ids || []).map(function(x) {
    return typeof x === 'string' ? x : (x && x.servicio_id) || '';
  }).filter(function(id) {
    id = String(id || '').trim();
    if (!id || seen[id]) return false;
    seen[id] = true;
    return true;
  });
}

function reservationLinkValidateServices_(mainId, additionalIds) {
  var main = dbFindById_('SERVICIOS', mainId);
  if (!main || main.estado !== 'ACTIVO' || String(main.tipo || '').toUpperCase() === 'ADICIONAL') {
    throw appError_('VALIDATION', 'RESERVATION_LINK_MAIN_SERVICE_INVALID', 'Selecciona un servicio principal activo.');
  }

  var adds = reservationLinkNormalizeAdditionalIds_(additionalIds);
  var validAdds = [];
  adds.forEach(function(id) {
    var service = dbFindById_('SERVICIOS', id);
    if (!service || service.estado !== 'ACTIVO') {
      throw appError_('VALIDATION', 'RESERVATION_LINK_ADDON_INVALID', 'Uno de los servicios adicionales ya no está disponible.');
    }
    if (String(service.tipo || '').toUpperCase() !== 'ADICIONAL') {
      throw appError_('VALIDATION', 'RESERVATION_LINK_ADDON_TYPE_INVALID', 'Solo los servicios adicionales pueden agregarse como complemento.');
    }
    validAdds.push(id);
  });

  return { main: main, additionalIds: validAdds };
}

function reservationLinkClientMoto_(clienteId, motoId) {
  var client = dbFindById_('CLIENTES', clienteId);
  var moto = dbFindById_('MOTOS', motoId);
  if (!client || client.estado === 'INACTIVO') {
    throw appError_('NOT_FOUND', 'RESERVATION_LINK_CLIENT_NOT_FOUND', 'El cliente seleccionado no está disponible.');
  }
  if (!moto || moto.estado === 'INACTIVO' || String(moto.cliente_id) !== String(client.cliente_id)) {
    throw appError_('VALIDATION', 'RESERVATION_LINK_MOTO_INVALID', 'Selecciona una motocicleta activa que pertenezca al cliente.');
  }
  if (!moto.categoria_cilindrada_id && moto.cilindraje_cc) {
    moto.categoria_cilindrada_id = classifyCylinder_(moto.cilindraje_cc);
  }
  return { client: client, moto: moto };
}

function reservationLinkWebAppUrl_() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (_) { url = ''; }
  if (!url) {
    throw appError_('SYSTEM', 'WEB_APP_URL_MISSING', 'Primero despliega GMS CONTROL como aplicación web para poder generar enlaces de reserva.');
  }
  return String(url).split('?')[0];
}

function reservationLinkPhoneForWhatsapp_(phone) {
  var digits = normalizePhone_(phone || '');
  if (!digits) return '';
  if (digits.length === 10 && digits.charAt(0) === '3') return '57' + digits;
  return digits;
}

function reservationLinkFormatDateEs_(value) {
  var d = value instanceof Date ? value : new Date(value);
  var weekdays = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  var months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return weekdays[Number(Utilities.formatDate(d, GMS.TZ, 'u')) % 7] + ' ' +
    Number(Utilities.formatDate(d, GMS.TZ, 'd')) + ' de ' +
    months[Number(Utilities.formatDate(d, GMS.TZ, 'M')) - 1] + ' de ' +
    Utilities.formatDate(d, GMS.TZ, 'yyyy');
}

function reservationLinkFormatTimeEs_(value) {
  var d = value instanceof Date ? value : new Date(value);
  var h = Number(Utilities.formatDate(d, GMS.TZ, 'H'));
  var mm = Utilities.formatDate(d, GMS.TZ, 'mm');
  var suffix = h >= 12 ? 'p. m.' : 'a. m.';
  var hour = h % 12 || 12;
  return hour + ':' + mm + ' ' + suffix;
}

function reservationLinkMotoText_(moto, booking) {
  moto = moto || {};
  booking = booking || {};
  var parts = [];
  var brand = moto.marca || booking.marca_contacto || '';
  var model = moto.linea_modelo || booking.modelo_contacto || '';
  var plate = moto.placa || booking.placa_contacto || '';
  var vehicle = cleanText_((brand + ' ' + model).trim());
  if (vehicle) parts.push(vehicle);
  if (plate) parts.push(String(plate));
  return parts.join(' · ') || 'Motocicleta';
}

function reservationLinkServicesSummary_(mainId, additionalIds) {
  var ids = [mainId].concat(reservationLinkNormalizeAdditionalIds_(additionalIds));
  var names = [];
  ids.forEach(function(id) {
    var s = dbFindById_('SERVICIOS', id);
    if (s && names.indexOf(s.nombre) < 0) names.push(s.nombre);
  });
  return names.join(' + ');
}

function reservationLinkEstimatedTotal_(mainId, additionalIds, categoryId, at) {
  var total = servicePrice_(mainId, categoryId, at);
  reservationLinkNormalizeAdditionalIds_(additionalIds).forEach(function(id) {
    total += servicePrice_(id, categoryId, at);
  });
  return money_(total);
}

function reservationLinkMoneyText_(value) {
  var n = Math.round(asNumber_(value, 0));
  return '$' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function reservationLinkConfirmationMessage_(booking) {
  var moto = booking.moto_id ? dbFindById_('MOTOS', booking.moto_id) : null;
  var adds = dbFilter_('AGENDA_ADICIONALES', function(r) {
    return r.reserva_id === booking.reserva_id && r.estado !== 'INACTIVO';
  }).map(function(r) { return r.servicio_id; });
  var serviceText = reservationLinkServicesSummary_(booking.servicio_principal_id, adds) || 'Servicio GMS';
  var total = reservationLinkEstimatedTotal_(
    booking.servicio_principal_id,
    adds,
    booking.categoria_cilindrada_id || (moto && moto.categoria_cilindrada_id) || '',
    booking.fecha_inicio
  );
  var firstName = cleanText_(booking.nombre_contacto || '');
  if (firstName.indexOf(' ') > 0) firstName = firstName.split(/\s+/)[0];
  var lines = [
    '✅ *RESERVA CONFIRMADA*',
    '*GARAJE MOTO SPA* 🏍️',
    '',
    'Hola ' + (firstName || '👋') + (firstName ? ' 👋' : ''),
    'Tu reserva quedó registrada correctamente.',
    '',
    '🔥 *Servicio:* ' + serviceText,
    '🏍️ *Moto:* ' + reservationLinkMotoText_(moto, booking),
    '📅 *Fecha:* ' + reservationLinkFormatDateEs_(booking.fecha_inicio),
    '🕗 *Hora:* ' + reservationLinkFormatTimeEs_(booking.fecha_inicio),
    '⏱️ *Tiempo estimado:* ' + asNumber_(booking.duracion_min, 0) + ' min',
    total > 0 ? '💰 *Valor estimado:* ' + reservationLinkMoneyText_(total) : '',
    '',
    'Te esperamos para llevar tu moto *a otro nivel* ✌️',
    '📍 Calle 13 # 19–30, Las Américas · Pasto'
  ].filter(function(x) { return x !== ''; });

  return {
    text: lines.join('\n'),
    phone: reservationLinkPhoneForWhatsapp_(booking.telefono_contacto || ''),
    serviceText: serviceText,
    motoText: reservationLinkMotoText_(moto, booking),
    totalEstimated: total
  };
}

function createPrivateReservationLink_(p, ctx) {
  requireFields_(p, ['cliente_id', 'moto_id', 'servicio_principal_id']);
  var cm = reservationLinkClientMoto_(p.cliente_id, p.moto_id);
  var checked = reservationLinkValidateServices_(p.servicio_principal_id, p.adicionales || []);
  var ttl = Math.round(asNumber_(p.ttl_min, GMS_RESERVA_LINK_DEFAULT_TTL_MIN_));
  ttl = Math.max(GMS_RESERVA_LINK_MIN_TTL_MIN_, Math.min(GMS_RESERVA_LINK_MAX_TTL_MIN_, ttl));

  var now = now_();
  var expires = new Date(now.getTime() + ttl * 60000);

  // Para evitar enlaces paralelos que puedan terminar en reservas duplicadas,
  // al emitir una nueva invitación para la misma moto anulamos las anteriores
  // que sigan activas. Las ya utilizadas se conservan como trazabilidad.
  dbFilter_('RESERVA_LINKS', function(r) {
    return r.estado === 'ACTIVO' &&
      String(r.cliente_id || '') === String(cm.client.cliente_id) &&
      String(r.moto_id || '') === String(cm.moto.moto_id);
  }).forEach(function(r) {
    try { dbUpdateById_('RESERVA_LINKS', r.reserva_link_id, { estado: 'ANULADO' }, ctx, r.version); }
    catch (_) {}
  });

  var rawToken = randomToken_(24);
  var record = dbInsert_('RESERVA_LINKS', {
    reserva_link_id: uuid_('RLK'),
    sede_id: ctx.sedeId || GMS.DEFAULT_SEDE_ID,
    token_hash: sha256Hex_(rawToken),
    cliente_id: cm.client.cliente_id,
    moto_id: cm.moto.moto_id,
    servicio_principal_id: checked.main.servicio_id,
    adicionales_json: JSON.stringify(checked.additionalIds),
    estado: 'ACTIVO',
    expira_at: expires,
    usado_at: '',
    reserva_id: '',
    ultimo_acceso_at: ''
  }, ctx);

  var url = reservationLinkWebAppUrl_() + '?r=' + encodeURIComponent(rawToken);
  var firstName = cleanText_(cm.client.nombre_completo || '');
  if (firstName.indexOf(' ') > 0) firstName = firstName.split(/\s+/)[0];
  var serviceText = reservationLinkServicesSummary_(checked.main.servicio_id, checked.additionalIds);
  var invitationText = [
    '🏍️ *GARAJE MOTO SPA*',
    'Hola ' + (firstName || '') + ' 👋',
    'Te compartimos tu enlace privado para elegir el horario de tu servicio:',
    '🔥 ' + serviceText,
    '',
    url,
    '',
    '⏱️ El enlace estará disponible durante ' + ttl + ' minutos y se puede usar una sola vez.',
    '*Tu moto a otro nivel.* ✌️'
  ].join('\n');

  audit_('BOOKINGS', 'CREATE_LINK', 'RESERVA_LINK', record.reserva_link_id,
    'Enlace privado de reserva generado para ' + cm.client.nombre_completo, null,
    { reserva_link_id: record.reserva_link_id, cliente_id: record.cliente_id, moto_id: record.moto_id, expira_at: expires }, ctx);

  return {
    reserva_link_id: record.reserva_link_id,
    link: url,
    expires_at: expires,
    ttl_min: ttl,
    estado: record.estado,
    cliente: cm.client.nombre_completo,
    telefono: cm.client.whatsapp || cm.client.celular || '',
    moto: reservationLinkMotoText_(cm.moto, {}),
    servicio: serviceText,
    invitation_text: invitationText,
    whatsapp_phone: reservationLinkPhoneForWhatsapp_(cm.client.whatsapp || cm.client.celular || '')
  };
}

function cancelPrivateReservationLink_(p, ctx) {
  requireFields_(p, ['reserva_link_id']);
  var row = dbFindById_('RESERVA_LINKS', p.reserva_link_id);
  if (!row) throw appError_('NOT_FOUND', 'RESERVATION_LINK_NOT_FOUND', 'Enlace no encontrado.');
  if (row.estado === 'UTILIZADO') throw appError_('BUSINESS_RULE', 'RESERVATION_LINK_ALREADY_USED', 'Este enlace ya fue utilizado para crear una reserva.');
  if (row.estado === 'ANULADO') return row;
  return dbUpdateById_('RESERVA_LINKS', row.reserva_link_id, { estado: 'ANULADO' }, ctx, row.version);
}

function listPrivateReservationLinks_(p, ctx) {
  var rows = dbReadAll_('RESERVA_LINKS').filter(function(r) {
    if (r.sede_id && ctx.sedeId && r.sede_id !== ctx.sedeId) return false;
    if (p && p.estado && r.estado !== p.estado) return false;
    return true;
  });
  rows.sort(function(a, b) { return new Date(b.created_at || 0) - new Date(a.created_at || 0); });
  return { items: rows.slice(0, Math.min(50, asNumber_((p || {}).limit, 20))), total: rows.length };
}

function getBookingConfirmationMessage_(p) {
  requireFields_(p, ['reserva_id']);
  var booking = dbFindById_('AGENDA', p.reserva_id);
  if (!booking) throw appError_('NOT_FOUND', 'BOOKING_NOT_FOUND', 'Reserva no encontrada.');
  var msg = reservationLinkConfirmationMessage_(booking);
  return {
    reserva: booking,
    message: msg.text,
    whatsapp_phone: msg.phone,
    service_text: msg.serviceText,
    moto_text: msg.motoText,
    total_estimated: msg.totalEstimated
  };
}

function reservationLinkFindByToken_(token, allowUsed) {
  token = cleanText_(token);
  if (!token || token.length < 20) {
    throw appError_('VALIDATION', 'RESERVATION_LINK_TOKEN_INVALID', 'El enlace de reserva no es válido.');
  }
  var hash = sha256Hex_(token);
  var row = dbFindOne_('RESERVA_LINKS', function(r) { return r.token_hash === hash; });
  if (!row) throw appError_('NOT_FOUND', 'RESERVATION_LINK_NOT_FOUND', 'Este enlace de reserva no existe o ya no está disponible.');

  var now = now_();
  if (row.estado === 'ACTIVO' && row.expira_at && new Date(row.expira_at).getTime() < now.getTime()) {
    try {
      row = dbUpdateById_('RESERVA_LINKS', row.reserva_link_id, { estado: 'EXPIRADO' }, reservationLinkSystemContext_('', row.sede_id), row.version);
    } catch (_) {}
  }
  if (!allowUsed && row.estado !== 'ACTIVO') {
    var code = row.estado === 'UTILIZADO' ? 'RESERVATION_LINK_USED' : 'RESERVATION_LINK_INACTIVE';
    var message = row.estado === 'UTILIZADO'
      ? 'Este enlace ya fue utilizado. Si necesitas otra reserva, solicita un nuevo enlace por WhatsApp.'
      : row.estado === 'EXPIRADO'
        ? 'Este enlace expiró. Solicita un nuevo enlace por WhatsApp.'
        : 'Este enlace ya no está activo. Solicita uno nuevo por WhatsApp.';
    throw appError_('BUSINESS_RULE', code, message);
  }
  return row;
}

function reservationLinkPublicSummary_(row) {
  var cm = reservationLinkClientMoto_(row.cliente_id, row.moto_id);
  var adds = reservationLinkParseJsonArray_(row.adicionales_json);
  var checked = reservationLinkValidateServices_(row.servicio_principal_id, adds);
  var categoryId = cm.moto.categoria_cilindrada_id || classifyCylinder_(cm.moto.cilindraje_cc);
  var total = reservationLinkEstimatedTotal_(checked.main.servicio_id, checked.additionalIds, categoryId, now_());
  var services = [checked.main].concat(checked.additionalIds.map(function(id) { return dbFindById_('SERVICIOS', id); }).filter(Boolean));
  return {
    reserva_link_id: row.reserva_link_id,
    estado: row.estado,
    expires_at: row.expira_at,
    cliente_nombre: cm.client.nombre_completo,
    moto: {
      moto_id: cm.moto.moto_id,
      placa: cm.moto.placa || '',
      marca: cm.moto.marca || '',
      linea_modelo: cm.moto.linea_modelo || '',
      cilindraje_cc: cm.moto.cilindraje_cc || '',
      categoria_cilindrada_id: categoryId
    },
    servicio_principal: {
      servicio_id: checked.main.servicio_id,
      nombre: checked.main.nombre,
      descripcion: checked.main.descripcion || '',
      duracion_total_min: checked.main.duracion_total_min || 0,
      precio: servicePrice_(checked.main.servicio_id, categoryId, now_())
    },
    adicionales: services.slice(1).map(function(s) {
      return {
        servicio_id: s.servicio_id,
        nombre: s.nombre,
        descripcion: s.descripcion || '',
        duracion_total_min: s.duracion_total_min || 0,
        precio: servicePrice_(s.servicio_id, categoryId, now_())
      };
    }),
    duracion_total_min: serviceDuration_(checked.main.servicio_id, checked.additionalIds),
    total_estimado: total,
    horizon_days: GMS_RESERVA_LINK_MAX_DAYS_
  };
}

/** Función pública llamada directamente desde la vista de invitación. */
function gmsPublicReservationLoad(token) {
  publicRateLimit_('reservationLink.load');
  var row = reservationLinkFindByToken_(token, false);
  try {
    dbUpdateById_('RESERVA_LINKS', row.reserva_link_id, { ultimo_acceso_at: now_() }, reservationLinkSystemContext_('', row.sede_id), row.version);
  } catch (_) {}
  // google.script.run no debe recibir objetos con Date crudos.
  // Convertimos recursivamente todos los Date a ISO antes de enviarlos al navegador.
  return jsonSafe_(reservationLinkPublicSummary_(row));
}

/** Función pública: consulta solo la disponibilidad asociada al token. */
function gmsPublicReservationAvailability(token, fecha) {
  publicRateLimit_('reservationLink.availability');
  var row = reservationLinkFindByToken_(token, false);
  var rawDate = cleanText_(fecha);
  var date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? new Date(rawDate + 'T12:00:00-05:00')
    : assertDate_(fecha);
  var todayKey = dateKey_(now_());
  var requestedKey = dateKey_(date);
  var maxKey = dateKey_(new Date(now_().getTime() + GMS_RESERVA_LINK_MAX_DAYS_ * 86400000));
  if (requestedKey < todayKey || requestedKey > maxKey) {
    throw appError_('VALIDATION', 'RESERVATION_LINK_DATE_RANGE', 'Selecciona una fecha dentro de los próximos ' + GMS_RESERVA_LINK_MAX_DAYS_ + ' días.');
  }

  var adds = reservationLinkParseJsonArray_(row.adicionales_json);
  var data = getAvailability_({
    fecha: date,
    sede_id: row.sede_id,
    servicio_id: row.servicio_principal_id,
    adicionales: adds
  }, reservationLinkSystemContext_('', row.sede_id));

  var nowLimit = now_().getTime() + 10 * 60000;
  data.slots = (data.slots || []).filter(function(slot) {
    return new Date(slot.inicio).getTime() >= nowLimit;
  });
  data.expires_at = row.expira_at;
  // Disponibilidad también contiene fechas/horas. Se entrega en formato serializable.
  return jsonSafe_(data);
}

/** Función pública: consume el token y crea una reserva CONFIRMADA. */
function gmsPublicReservationConfirm(token, fechaInicio, notasCliente) {
  publicRateLimit_('reservationLink.confirm');
  return withScriptLock_(function() {
    var row = reservationLinkFindByToken_(token, false);
    var cm = reservationLinkClientMoto_(row.cliente_id, row.moto_id);
    var adds = reservationLinkParseJsonArray_(row.adicionales_json);
    var checked = reservationLinkValidateServices_(row.servicio_principal_id, adds);
    var start = assertDate_(fechaInicio);
    if (start.getTime() < now_().getTime() + 5 * 60000) {
      throw appError_('BUSINESS_RULE', 'RESERVATION_LINK_SLOT_PAST', 'Ese horario ya no está disponible. Elige otro.');
    }

    var ctx = reservationLinkSystemContext_(uuid_('PUBBOOK'), row.sede_id);
    var result = createBooking_({
      sede_id: row.sede_id,
      canal_origen: 'LINK_PRIVADO',
      cliente_id: cm.client.cliente_id,
      moto_id: cm.moto.moto_id,
      nombre_contacto: cm.client.nombre_completo,
      telefono_contacto: cm.client.whatsapp || cm.client.celular,
      email_contacto: cm.client.correo || '',
      placa_contacto: cm.moto.placa || '',
      marca_contacto: cm.moto.marca || '',
      modelo_contacto: cm.moto.linea_modelo || '',
      cilindraje_contacto: cm.moto.cilindraje_cc || '',
      categoria_cilindrada_id: cm.moto.categoria_cilindrada_id || classifyCylinder_(cm.moto.cilindraje_cc),
      servicio_principal_id: checked.main.servicio_id,
      adicionales: checked.additionalIds,
      fecha_inicio: start,
      notas_cliente: cleanText_(notasCliente || ''),
      estado: 'CONFIRMADA',
      confirmada_at: now_(),
      observaciones_internas: 'Reserva confirmada por el cliente mediante enlace privado GMS.'
    }, ctx);

    var updatedLink = dbFindById_('RESERVA_LINKS', row.reserva_link_id);
    dbUpdateById_('RESERVA_LINKS', row.reserva_link_id, {
      estado: 'UTILIZADO',
      usado_at: now_(),
      reserva_id: result.reserva.reserva_id
    }, ctx, updatedLink.version);

    try {
      createNotificationUnique_({
        tipo: 'NUEVA_RESERVA_LINK',
        prioridad: 'ALTA',
        titulo: 'Nueva reserva confirmada',
        mensaje: cm.client.nombre_completo + ' eligió horario desde su enlace privado.',
        entidad_tipo: 'RESERVA',
        entidad_id: result.reserva.reserva_id,
        canal: 'IN_APP'
      }, ctx);
    } catch (_) {}

    cacheBump_('agenda');
    cacheBump_('dashboard');

    var message = reservationLinkConfirmationMessage_(result.reserva);
    // El objeto de reserva contiene Date. jsonSafe_ evita que google.script.run
    // lo convierta en null al devolver la respuesta al cliente.
    return jsonSafe_({
      reserva: result.reserva,
      cliente_nombre: cm.client.nombre_completo,
      moto_text: reservationLinkMotoText_(cm.moto, result.reserva),
      servicio_text: message.serviceText,
      total_estimado: message.totalEstimated,
      confirmation_message: message.text,
      whatsapp_phone: message.phone
    });
  }, 25000);
}
