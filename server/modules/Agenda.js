function serviceDuration_(serviceId, additionalIds) {
  var service = dbFindById_('SERVICIOS', serviceId);

  if (!service) {
    throw appError_(
      'NOT_FOUND',
      'SERVICE_NOT_FOUND',
      'Servicio no encontrado.'
    );
  }

  var duration = asNumber_(service.duracion_total_min, 60);

  (additionalIds || []).forEach(function(id) {
    var additional = dbFindById_('SERVICIOS', id);
    if (additional) {
      duration += asNumber_(additional.duracion_total_min, 0);
    }
  });

  return duration;
}

/**
 * Conserva exactamente la fecha elegida en un <input type="date">.
 * new Date('2026-09-06') se interpreta como UTC y puede retroceder un día
 * en America/Bogota; por eso las fechas sin hora se manejan explícitamente.
 */
function agendaDateKey_(value) {
  if (typeof value === 'string') {
    var text = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return text;
    }
  }

  var date = value instanceof Date ? value : new Date(value);
  if (isNaN(date.getTime())) {
    throw appError_(
      'VALIDATION',
      'INVALID_DATE',
      'La fecha seleccionada no es válida.'
    );
  }

  return dateKey_(date);
}

function agendaDateValue_(value) {
  return new Date(agendaDateKey_(value) + 'T12:00:00-05:00');
}

function workingSchedule_(sedeId, dateValue) {
  var date = agendaDateValue_(dateValue);
  var day = Number(Utilities.formatDate(date, GMS.TZ, 'u'));

  return dbFindOne_('HORARIOS', function(row) {
    return row.sede_id === sedeId &&
      asNumber_(row.dia_semana_num) === day &&
      asBool_(row.habilitado) &&
      row.estado !== 'INACTIVO';
  });
}

function scheduleBounds_(dateValue, schedule) {
  var key = agendaDateKey_(dateValue);

  return {
    start: new Date(key + 'T' + timeHHmm_(schedule.hora_apertura, '08:00') + ':00-05:00'),
    end: new Date(key + 'T' + timeHHmm_(schedule.hora_cierre, '18:00') + ':00-05:00')
  };
}

function isWithinSchedule_(start, end, schedule) {
  if (!schedule) return false;

  var bounds = scheduleBounds_(start, schedule);

  return start >= bounds.start &&
    end <= bounds.end &&
    end > start;
}

function getAvailability_(p, ctx) {
  requireFields_(p, ['fecha', 'servicio_id']);

  var sid = p.sede_id || ctx.sedeId || GMS.DEFAULT_SEDE_ID;
  var selectedKey = agendaDateKey_(p.fecha);
  var date = agendaDateValue_(selectedKey);
  var todayKey = dateKey_(now_());
  var service = dbFindById_('SERVICIOS', p.servicio_id);

  if (!service || service.estado !== 'ACTIVO') {
    throw appError_(
      'NOT_FOUND',
      'SERVICE_NOT_FOUND',
      'Servicio no disponible.'
    );
  }

  var additionalIds = (p.adicionales || []).map(function(item) {
    return typeof item === 'string' ? item : item.servicio_id;
  });

  var duration = p.duracion_min
    ? Math.max(15, Math.min(600, asNumber_(p.duracion_min, 0)))
    : serviceDuration_(p.servicio_id, additionalIds);

  if (selectedKey < todayKey) {
    return {
      fecha: selectedKey,
      duracion_min: duration,
      slots: [],
      reason: 'PAST_DATE',
      message: 'No se pueden crear reservas en una fecha anterior a hoy.'
    };
  }

  var schedule = workingSchedule_(sid, date);

  if (!schedule) {
    return {
      fecha: selectedKey,
      duracion_min: duration,
      slots: [],
      reason: 'CLOSED_DAY',
      message: 'El negocio no tiene horario habilitado para este día.'
    };
  }

  var bounds = scheduleBounds_(date, schedule);
  var interval = Math.max(
    15,
    asNumber_(getConfig_('AGENDA', 'intervalo_min', sid, 30), 30)
  );

  var dayA = new Date(selectedKey + 'T00:00:00-05:00');
  var dayB = new Date(selectedKey + 'T23:59:59-05:00');

  var active = [
    'PENDIENTE',
    'CONFIRMADA',
    'EN_ESPERA',
    'LLEGO',
    'EN_SERVICIO'
  ];

  var bookings = dbDateRange_(
    'AGENDA',
    'fecha_inicio',
    dayA,
    dayB
  ).filter(function(row) {
    return row.sede_id === sid &&
      active.indexOf(row.estado) >= 0;
  });

  /*
   * Resolvemos las zonas una sola vez. No hacemos dbFindById_ por cada
   * horario candidato, lo que mantiene la consulta rápida con historial.
   */
  var serviceIds = unique_(bookings.map(function(row) {
    return row.servicio_principal_id;
  }).filter(Boolean));

  var serviceZoneMap = {};
  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    serviceZoneMap[row.servicio_id] = row.zona_principal_id || '';
  });

  bookings = bookings.map(function(row) {
    var copy = Object.assign({}, row);
    copy._zona_id = serviceZoneMap[row.servicio_principal_id] || '';
    return copy;
  });

  var blocks = dbReadAll_('BLOQUEOS_AGENDA').filter(function(row) {
    return row.sede_id === sid &&
      row.estado !== 'INACTIVO' &&
      asBool_(row.bloquea_reservas) &&
      row.fecha_inicio &&
      new Date(row.fecha_inicio) <= dayB &&
      new Date(row.fecha_fin) >= dayA;
  });

  var zone = service.zona_principal_id
    ? dbFindById_('ZONAS_TRABAJO', service.zona_principal_id)
    : null;

  var slots = [];
  var current = now_();

  for (
    var t = bounds.start.getTime();
    t + duration * 60000 <= bounds.end.getTime();
    t += interval * 60000
  ) {
    var start = new Date(t);
    var end = new Date(t + duration * 60000);

    /*
     * Si la reserva es para hoy, no mostramos horas que ya pasaron.
     */
    if (
      selectedKey === todayKey &&
      start.getTime() <= current.getTime()
    ) {
      continue;
    }

    if (
      slotAvailableWithData_(
        start,
        end,
        service.zona_principal_id,
        p.operario_id,
        asNumber_(schedule.max_motos_simultaneas, 1),
        zone,
        bookings,
        blocks,
        ''
      )
    ) {
      slots.push({
        inicio: toIso_(start),
        fin: toIso_(end)
      });
    }
  }

  var message = '';
  var reason = '';

  if (!slots.length) {
    reason = 'NO_SLOTS';
    message =
      'No hay un bloque libre de ' +
      duration +
      ' min entre ' +
      timeHHmm_(schedule.hora_apertura, '') +
      ' y ' +
      timeHHmm_(schedule.hora_cierre, '') +
      '. Prueba otra duración u otra fecha.';
  }

  return {
    fecha: selectedKey,
    duracion_min: duration,
    horario_apertura: timeHHmm_(schedule.hora_apertura, ''),
    horario_cierre: timeHHmm_(schedule.hora_cierre, ''),
    capacidad: asNumber_(schedule.max_motos_simultaneas, 1),
    slots: slots,
    reason: reason,
    message: message
  };
}

function slotAvailableWithData_(
  a,
  b,
  zonaId,
  operarioId,
  maxMotos,
  zone,
  bookings,
  blocks,
  excludeReservaId
) {
  if (
    blocks.some(function(row) {
      return overlaps_(a, b, row.fecha_inicio, row.fecha_fin) &&
        (!row.zona_id || !zonaId || row.zona_id === zonaId) &&
        (!row.operario_id || !operarioId || row.operario_id === operarioId);
    })
  ) {
    return false;
  }

  var overlapping = bookings.filter(function(row) {
    if (excludeReservaId && row.reserva_id === excludeReservaId) {
      return false;
    }

    return overlaps_(a, b, row.fecha_inicio, row.fecha_fin_estimada);
  });

  if (overlapping.length >= maxMotos) {
    return false;
  }

  if (
    operarioId &&
    overlapping.some(function(row) {
      return row.operario_id === operarioId;
    })
  ) {
    return false;
  }

  if (zonaId) {
    var cap = zone
      ? asNumber_(zone.capacidad_simultanea, 1)
      : 1;

    var same = overlapping.filter(function(row) {
      if (row._zona_id !== undefined) {
        return row._zona_id === zonaId;
      }

      var service = dbFindById_(
        'SERVICIOS',
        row.servicio_principal_id
      );

      return service &&
        service.zona_principal_id === zonaId;
    });

    if (same.length >= cap) {
      return false;
    }
  }

  return true;
}

function isSlotAvailable_(
  sid,
  a,
  b,
  zonaId,
  operarioId,
  maxMotos,
  excludeReservaId
) {
  var active = [
    'PENDIENTE',
    'CONFIRMADA',
    'EN_ESPERA',
    'LLEGO',
    'EN_SERVICIO'
  ];

  var bookings = dbReadAll_('AGENDA').filter(function(row) {
    return row.sede_id === sid &&
      active.indexOf(row.estado) >= 0 &&
      (!excludeReservaId || row.reserva_id !== excludeReservaId) &&
      overlaps_(a, b, row.fecha_inicio, row.fecha_fin_estimada);
  });

  var blocks = dbReadAll_('BLOQUEOS_AGENDA').filter(function(row) {
    return row.sede_id === sid &&
      row.estado !== 'INACTIVO' &&
      asBool_(row.bloquea_reservas) &&
      overlaps_(a, b, row.fecha_inicio, row.fecha_fin);
  });

  var zone = zonaId
    ? dbFindById_('ZONAS_TRABAJO', zonaId)
    : null;

  return slotAvailableWithData_(
    a,
    b,
    zonaId,
    operarioId,
    maxMotos,
    zone,
    bookings,
    blocks,
    excludeReservaId || ''
  );
}

function listBookings_(p, ctx) {
  var filters = Object.assign(
    {
      sede_id: ctx.sedeId
    },
    p.filters || {}
  );

  var rows = (p.desde || p.hasta)
    ? dbDateRange_(
        'AGENDA',
        'fecha_inicio',
        p.desde || new Date(0),
        p.hasta || new Date('2100-01-01')
      )
    : dbReadAll_('AGENDA');

  rows = rows.filter(function(row) {
    // La Agenda operativa muestra compromisos activos. Las canceladas se
    // eliminan cuando no tienen impacto financiero y las no-asistencias se
    // conservan solo para analítica/historial, sin ensuciar el día a día.
    if (!asBool_(p.incluir_historial) && (row.estado === 'CANCELADA' || row.estado === 'NO_ASISTIO')) return false;
    if (!asBool_(p.incluir_canceladas) && row.estado === 'CANCELADA') return false;
    return Object.keys(filters).every(function(key) {
      return !filters[key] ||
        String(row[key]) === String(filters[key]);
    });
  });

  rows.sort(function(a, b) {
    return new Date(a.fecha_inicio) - new Date(b.fecha_inicio);
  });

  return {
    items: rows,
    total: rows.length
  };
}

/**
 * Completa automáticamente la identidad de la reserva cuando viene del panel
 * administrativo. La reserva pública puede seguir siendo solo de contacto y
 * no llena el CRM hasta que el cliente llegue.
 */
function resolveBookingContact_(p, ctx) {
  var result = Object.assign({}, p);
  var client = null;
  var moto = null;

  if (result.moto_id) {
    moto = dbFindById_('MOTOS', result.moto_id);

    if (!moto || moto.estado === 'INACTIVO') {
      throw appError_(
        'NOT_FOUND',
        'MOTO_NOT_FOUND',
        'La motocicleta seleccionada no está disponible.'
      );
    }

    client = dbFindById_('CLIENTES', moto.cliente_id);

    if (!client || client.estado === 'INACTIVO') {
      throw appError_(
        'NOT_FOUND',
        'CLIENT_NOT_FOUND',
        'El cliente de la motocicleta no está disponible.'
      );
    }
  } else if (result.cliente_id) {
    client = dbFindById_('CLIENTES', result.cliente_id);

    if (!client || client.estado === 'INACTIVO') {
      throw appError_(
        'NOT_FOUND',
        'CLIENT_NOT_FOUND',
        'El cliente seleccionado no está disponible.'
      );
    }
  }

  /*
   * Solo el flujo interno que marca registrar_cliente crea/actualiza CRM.
   * El portal público conserva su comportamiento de contacto temporal.
   */
  if (!client && asBool_(result.registrar_cliente)) {
    var normalizedPhone = normalizePhone_(
      result.telefono_contacto || result.celular || ''
    );

    if (normalizedPhone) {
      client = dbFindOne_('CLIENTES', function(row) {
        return row.estado !== 'INACTIVO' &&
          (
            normalizePhone_(row.celular) === normalizedPhone ||
            normalizePhone_(row.whatsapp) === normalizedPhone
          );
      });
    }

    if (!client) {
      client = createClient_(
        {
          nombre_completo: result.nombre_contacto || result.nombre_completo,
          celular: normalizedPhone,
          whatsapp: result.whatsapp || normalizedPhone,
          correo: result.email_contacto || result.correo || '',
          fuente_captacion: result.fuente_captacion || 'RESERVA'
        },
        Object.assign({}, ctx, { isSystem: true })
      );
    }

    result.cliente_id = client.cliente_id;
  }

  var wantsNewMoto =
    asBool_(result.registrar_moto) ||
    (
      client &&
      !moto &&
      cleanText_(result.marca_contacto || result.marca) &&
      cleanText_(result.modelo_contacto || result.linea_modelo) &&
      asNumber_(result.cilindraje_contacto || result.cilindraje_cc, 0) > 0
    );

  if (client && !moto && wantsNewMoto) {
    moto = createMoto_(
      {
        cliente_id: client.cliente_id,
        placa: result.placa_contacto || result.placa || '',
        marca: result.marca_contacto || result.marca,
        linea_modelo: result.modelo_contacto || result.linea_modelo,
        cilindraje_cc: result.cilindraje_contacto || result.cilindraje_cc,
        color: result.color || ''
      },
      Object.assign({}, ctx, { isSystem: true })
    );

    result.moto_id = moto.moto_id;
  }

  if (client) {
    result.cliente_id = client.cliente_id;
    result.nombre_contacto = client.nombre_completo || result.nombre_contacto || '';
    result.telefono_contacto =
      client.celular ||
      client.whatsapp ||
      result.telefono_contacto ||
      '';
    result.email_contacto = client.correo || result.email_contacto || '';
  }

  if (moto) {
    result.moto_id = moto.moto_id;
    result.placa_contacto = moto.placa || '';
    result.marca_contacto = moto.marca || '';
    result.modelo_contacto = moto.linea_modelo || '';
    result.cilindraje_contacto = moto.cilindraje_cc || '';
    result.categoria_cilindrada_id = moto.categoria_cilindrada_id || '';
  }

  delete result.registrar_cliente;
  delete result.registrar_moto;
  delete result.nombre_completo;
  delete result.celular;
  delete result.whatsapp;
  delete result.correo;
  delete result.placa;
  delete result.marca;
  delete result.linea_modelo;
  delete result.cilindraje_cc;
  delete result.color;

  return result;
}

function createBooking_(p, ctx) {
  requireFields_(p, ['servicio_principal_id', 'fecha_inicio']);

  p = resolveBookingContact_(p, ctx);

  requireFields_(p, ['nombre_contacto', 'telefono_contacto']);

  var service = dbFindById_(
    'SERVICIOS',
    p.servicio_principal_id
  );

  if (!service || service.estado !== 'ACTIVO') {
    throw appError_(
      'NOT_FOUND',
      'SERVICE_NOT_FOUND',
      'Servicio no disponible.'
    );
  }

  var duration = p.duracion_min
    ? Math.max(15, Math.min(600, asNumber_(p.duracion_min, 0)))
    : serviceDuration_(
        p.servicio_principal_id,
        (p.adicionales || []).map(function(item) {
          return typeof item === 'string'
            ? item
            : item.servicio_id;
        })
      );

  var start = assertDate_(p.fecha_inicio);
  var end = new Date(start.getTime() + duration * 60000);
  var sid = p.sede_id || ctx.sedeId || GMS.DEFAULT_SEDE_ID;

  return transactional_(
    'BOOKING_CREATE',
    'BOOKINGS',
    ctx,
    'RESERVA',
    '',
    function() {
      var schedule = workingSchedule_(sid, start);

      if (
        !schedule ||
        !isWithinSchedule_(start, end, schedule) ||
        !isSlotAvailable_(
          sid,
          start,
          end,
          service.zona_principal_id,
          p.operario_id,
          asNumber_(schedule.max_motos_simultaneas, 1),
          ''
        )
      ) {
        throw appError_(
          'BUSINESS_RULE',
          'BOOKING_SLOT_UNAVAILABLE',
          'El horario seleccionado ya no está disponible.'
        );
      }

      var token = randomToken_(16);

      var bookingPayload = Object.assign({}, p, {
        reserva_id: nextVisibleId_('RES'),
        sede_id: sid,
        canal_origen: p.canal_origen || 'RECEPCION',
        nombre_contacto: cleanText_(p.nombre_contacto),
        telefono_contacto: normalizePhone_(p.telefono_contacto),
        email_contacto: normalizeEmail_(p.email_contacto),
        placa_contacto: normalizePlate_(p.placa_contacto),
        fecha_inicio: start,
        fecha_fin_estimada: end,
        duracion_min: duration,
        estado: 'PENDIENTE',
        codigo_consulta:
          'R' +
          String(Math.floor(Math.random() * 900000) + 100000),
        token_consulta_hash: sha256Hex_(token)
      });

      var booking = dbInsert_(
        'AGENDA',
        bookingPayload,
        ctx
      );

      var adds = (p.adicionales || []).map(function(item) {
        var id = typeof item === 'string'
          ? item
          : item.servicio_id;

        return {
          reserva_detalle_id: uuid_('RAD'),
          reserva_id: booking.reserva_id,
          servicio_id: id,
          tipo_item: 'ADICIONAL',
          cantidad: 1,
          precio_estimado: servicePrice_(
            id,
            p.categoria_cilindrada_id,
            start
          ),
          duracion_adicional_min: asNumber_(
            (dbFindById_('SERVICIOS', id) || {}).duracion_total_min,
            0
          ),
          estado: 'ACTIVO'
        };
      });

      dbInsertMany_('AGENDA_ADICIONALES', adds, ctx);

      dispatchDomainEvent_(
        'BOOKING_CREATED',
        booking,
        ctx
      );

      audit_(
        'BOOKINGS',
        'CREATE',
        'RESERVA',
        booking.reserva_id,
        'Reserva creada',
        null,
        booking,
        ctx
      );

      return {
        reserva: booking,
        token_consulta: token
      };
    }
  );
}

function confirmBooking_(p, ctx) {
  requireFields_(p, ['reserva_id']);

  return updateBookingStatus_(
    p.reserva_id,
    'CONFIRMADA',
    {
      confirmada_at: now_()
    },
    p.version,
    ctx
  );
}

function arriveBooking_(p, ctx) {
  requireFields_(p, ['reserva_id']);

  return updateBookingStatus_(
    p.reserva_id,
    'LLEGO',
    {
      llegada_at: now_()
    },
    p.version,
    ctx
  );
}

function cancelBooking_(p, ctx) {
  requireFields_(p, ['reserva_id']);
  // En el flujo simplificado una reserva sin impacto financiero se elimina
  // por completo para no llenar la Agenda de anulaciones operativas.
  return deleteBookingError_(p, ctx);
}

function deleteBookingError_(p, ctx) {
  requireFields_(p, ['reserva_id']);
  requirePermission_(ctx, 'BOOKINGS', 'CANCEL');
  var booking = dbFindById_('AGENDA', p.reserva_id);
  if (!booking) return { deleted: true };

  var order = booking.orden_id ? dbFindById_('ORDENES', booking.orden_id) : null;
  if (!order) {
    var linkedOrders = dbRowsByFieldValues_('ORDENES', 'reserva_id', booking.reserva_id);
    order = linkedOrders.length ? linkedOrders[0] : null;
  }

  if (order) {
    var sales = dbRowsByFieldValues_('VENTAS', 'orden_id', order.orden_id);
    var saleIds = sales.map(function(row) { return row.venta_id; });
    var payments = saleIds.length ? dbRowsByFieldValues_('PAGOS', 'venta_id', saleIds).filter(function(row) {
      return row.estado === 'CONFIRMADO' && row.tipo === 'PAGO' && money_(row.monto) > 0;
    }) : [];
    if (payments.length || sales.some(function(row) { return money_(row.monto_pagado_cache) > 0; })) {
      throw appError_('BUSINESS_RULE', 'BOOKING_HAS_PAYMENTS', 'La reserva tiene una orden con pagos y no puede eliminarse.');
    }
    // Si ya llegó a convertirse en orden, la eliminación segura la maneja el
    // flujo de orden para borrar todas sus dependencias.
    return deleteOrderError_({ orden_id: order.orden_id }, ctx);
  }

  return withScriptLock_(function() {
    dbDeleteWhere_('AGENDA_ADICIONALES', function(row) {
      return row.reserva_id === booking.reserva_id;
    });
    dbDeleteById_('AGENDA', booking.reserva_id);
    cacheBump_('agenda');
    cacheBump_('dashboard');
    audit_('BOOKINGS', 'DELETE_ERROR', 'RESERVA', booking.reserva_id, 'Reserva eliminada sin impacto financiero.', booking, null, ctx, 'WARN');
    return { deleted: true, reserva_id: booking.reserva_id };
  }, 20000);
}

function updateBookingStatus_(id, status, patch, version, ctx) {
  var booking = dbFindById_('AGENDA', id);

  if (!booking) {
    throw appError_(
      'NOT_FOUND',
      'BOOKING_NOT_FOUND',
      'Reserva no encontrada.'
    );
  }

  var updated = dbUpdateById_(
    'AGENDA',
    id,
    Object.assign(
      {
        estado: status
      },
      patch || {}
    ),
    ctx,
    version
  );

  dispatchDomainEvent_(
    'BOOKING_UPDATED',
    updated,
    ctx
  );

  return updated;
}

function rescheduleBooking_(p, ctx) {
  requireFields_(
    p,
    [
      'reserva_id',
      'fecha_inicio'
    ]
  );

  var r = dbFindById_(
    'AGENDA',
    p.reserva_id
  );

  if (!r) {
    throw appError_(
      'NOT_FOUND',
      'BOOKING_NOT_FOUND',
      'Reserva no encontrada.'
    );
  }

  var a = assertDate_(p.fecha_inicio);
  var b = new Date(
    a.getTime() +
    asNumber_(r.duracion_min, 60) * 60000
  );

  var service = dbFindById_(
    'SERVICIOS',
    r.servicio_principal_id
  );

  return transactional_(
    'BOOKING_RESCHEDULE',
    'BOOKINGS',
    ctx,
    'RESERVA',
    r.reserva_id,
    function() {
      var schedule = workingSchedule_(
        r.sede_id,
        a
      );

      if (
        !schedule ||
        !isWithinSchedule_(a, b, schedule) ||
        !isSlotAvailable_(
          r.sede_id,
          a,
          b,
          service && service.zona_principal_id,
          r.operario_id,
          asNumber_(schedule.max_motos_simultaneas, 1),
          r.reserva_id
        )
      ) {
        throw appError_(
          'BUSINESS_RULE',
          'BOOKING_SLOT_UNAVAILABLE',
          'El horario seleccionado ya no está disponible.'
        );
      }

      return dbUpdateById_(
        'AGENDA',
        r.reserva_id,
        {
          fecha_inicio: a,
          fecha_fin_estimada: b
        },
        ctx,
        p.version
      );
    }
  );
}

function noShowBooking_(p, ctx) {
  requireFields_(p, ['reserva_id']);

  return updateBookingStatus_(
    p.reserva_id,
    'NO_ASISTIO',
    {
      no_show_at: now_()
    },
    p.version,
    ctx
  );
}
