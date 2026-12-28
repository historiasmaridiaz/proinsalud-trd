/**
 * GMS CONTROL v1.1.0
 * Flujo operativo rápido.
 *
 * La operación diaria prioriza pocos toques. El flujo detallado por etapas
 * continúa disponible, pero deja de ser obligatorio.
 */

function quickReceiveBooking_(p, ctx) {
  requireFields_(p, ['reserva_id']);

  var booking = dbFindById_('AGENDA', p.reserva_id);
  if (!booking) {
    throw appError_('NOT_FOUND', 'BOOKING_NOT_FOUND', 'Reserva no encontrada.');
  }

  if (['CANCELADA', 'NO_ASISTIO', 'COMPLETADA'].indexOf(booking.estado) >= 0) {
    throw appError_('BUSINESS_RULE', 'BOOKING_NOT_RECEIVABLE', 'Esta reserva no puede recibirse.');
  }

  if (booking.orden_id) {
    return getOrderCheckout_({ orden_id: booking.orden_id }, Object.assign({}, ctx, { isSystem: true }));
  }

  if (dateKey_(booking.fecha_inicio) > dateKey_(now_())) {
    throw appError_('BUSINESS_RULE', 'BOOKING_FUTURE', 'La reserva todavía no corresponde al día de atención.');
  }

  return transactional_(
    'QUICK_RECEIVE_BOOKING',
    'OPERATIONS',
    ctx,
    'RESERVA',
    booking.reserva_id,
    function() {
      booking = dbFindById_('AGENDA', booking.reserva_id);

      if (!booking.orden_id && booking.estado !== 'LLEGO') {
        booking = dbUpdateById_(
          'AGENDA',
          booking.reserva_id,
          {
            estado: 'LLEGO',
            llegada_at: now_()
          },
          ctx,
          p.version || booking.version
        );
      }

      var workspace = createOrderFromBooking_(
        {
          reserva_id: booking.reserva_id,
          cliente_id: p.cliente_id || booking.cliente_id || '',
          moto_id: p.moto_id || booking.moto_id || '',
          marca: p.marca || booking.marca_contacto || '',
          linea_modelo: p.linea_modelo || booking.modelo_contacto || '',
          cilindraje_cc: p.cilindraje_cc || booking.cilindraje_contacto || '',
          kilometraje_recepcion: p.kilometraje_recepcion || '',
          operario_principal_id: p.operario_principal_id || (ctx.user && ctx.user.personal_id) || ''
        },
        ctx
      );

      audit_(
        'OPERATIONS',
        'QUICK_RECEIVE',
        'RESERVA',
        booking.reserva_id,
        'Motocicleta recibida mediante flujo rápido',
        null,
        { orden_id: workspace.orden && workspace.orden.orden_id },
        ctx
      );

      return workspace;
    }
  );
}

function quickInspection_(p, ctx) {
  requireFields_(p, ['orden_id']);

  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) {
    throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  }

  if (['ENTREGADA', 'CANCELADA'].indexOf(order.estado_orden) >= 0) {
    throw appError_('BUSINESS_RULE', 'ORDER_NOT_EDITABLE', 'La orden ya no admite inspección.');
  }

  var hasNovelty = asBool_(p.hay_novedad);
  if (hasNovelty && !cleanText_(p.observaciones)) {
    throw appError_('VALIDATION', 'INSPECTION_NOTE_REQUIRED', 'Describe brevemente la novedad encontrada.');
  }

  var existing = dbFindOne_('INSPECCIONES', function(row) {
    return row.orden_id === order.orden_id && row.estado !== 'ANULADA';
  });

  var payload = {
    estado_general: hasNovelty ? 'CON_NOVEDADES' : 'SIN_NOVEDADES',
    kilometraje: p.kilometraje || order.kilometraje_recepcion || '',
    nivel_combustible: p.nivel_combustible || '',
    observaciones: hasNovelty ? cleanText_(p.observaciones) : '',
    aceptacion_requerida: false,
    aceptado_cliente: true,
    aceptante_nombre: '',
    aceptante_documento: '',
    aceptado_at: now_(),
    inspector_usuario_id: ctx.usuarioId,
    finalizada_at: now_(),
    estado: 'COMPLETADA'
  };

  var inspection;

  if (existing) {
    inspection = dbUpdateById_(
      'INSPECCIONES',
      existing.inspeccion_id,
      payload,
      ctx,
      existing.version
    );
  } else {
    inspection = dbInsert_(
      'INSPECCIONES',
      Object.assign(
        {
          inspeccion_id: uuid_('INSP'),
          orden_id: order.orden_id,
          cliente_id: order.cliente_id,
          moto_id: order.moto_id,
          checklist_version: 'RAPIDA-1',
          iniciada_at: now_()
        },
        payload
      ),
      ctx
    );
  }

  order = dbFindById_('ORDENES', order.orden_id);
  dbUpdateById_(
    'ORDENES',
    order.orden_id,
    { etapa_actual: 'INSPECCION' },
    ctx,
    order.version
  );

  audit_(
    'INSPECTION',
    'QUICK_COMPLETE',
    'ORDEN',
    order.orden_id,
    hasNovelty ? 'Inspección rápida con novedades' : 'Inspección rápida sin novedades',
    null,
    inspection,
    ctx
  );

  return inspection;
}

function ensureQuickInspection_(orderId, ctx) {
  var completed = dbFindOne_('INSPECCIONES', function(row) {
    return row.orden_id === orderId && row.estado === 'COMPLETADA';
  });

  if (completed) {
    return completed;
  }

  return quickInspection_(
    {
      orden_id: orderId,
      hay_novedad: false,
      observaciones: ''
    },
    ctx
  );
}

function closeActiveProcess_(orderId, ctx) {
  var active = dbFindOne_('PROCESO', function(row) {
    return row.orden_id === orderId && row.estado === 'ACTIVA';
  });

  if (!active) {
    return null;
  }

  var end = now_();
  var gross = Math.max(
    0,
    Math.round((end.getTime() - new Date(active.inicio_at).getTime()) / 60000)
  );

  return dbUpdateById_(
    'PROCESO',
    active.proceso_id,
    {
      fin_at: end,
      duracion_bruta_min: gross,
      duracion_productiva_min: Math.max(0, gross - asNumber_(active.pausa_min, 0)),
      finalizado_por: ctx.usuarioId,
      estado: 'COMPLETADA'
    },
    ctx
  );
}

function quickStartWork_(p, ctx) {
  requireFields_(p, ['orden_id']);

  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) {
    throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  }

  if (['ENTREGADA', 'CANCELADA', 'LISTA_ENTREGA'].indexOf(order.estado_orden) >= 0) {
    throw appError_('BUSINESS_RULE', 'ORDER_NOT_STARTABLE', 'La orden no puede iniciar trabajo.');
  }

  return transactional_(
    'QUICK_START_WORK',
    'OPERATIONS',
    ctx,
    'ORDEN',
    order.orden_id,
    function() {
      ensureQuickInspection_(order.orden_id, ctx);
      closeActiveProcess_(order.orden_id, ctx);

      order = dbFindById_('ORDENES', order.orden_id);

      var process = dbInsert_(
        'PROCESO',
        {
          proceso_id: uuid_('PRC'),
          orden_id: order.orden_id,
          secuencia: dbFilter_('PROCESO', function(row) {
            return row.orden_id === order.orden_id;
          }).length + 1,
          etapa_codigo: 'TRABAJO',
          zona_id: p.zona_id || '',
          operario_id: p.operario_id || order.operario_principal_id || '',
          inicio_at: now_(),
          pausa_min: 0,
          motivo: p.motivo || '',
          iniciado_por: ctx.usuarioId,
          estado: 'ACTIVA'
        },
        ctx
      );

      var updated = dbUpdateById_(
        'ORDENES',
        order.orden_id,
        {
          estado_orden: 'EN_PROCESO',
          etapa_actual: 'TRABAJO',
          started_at: order.started_at || now_()
        },
        ctx,
        order.version
      );

      audit_(
        'OPERATIONS',
        'QUICK_START',
        'ORDEN',
        order.orden_id,
        'Trabajo iniciado mediante flujo rápido',
        order,
        updated,
        ctx
      );

      return {
        orden: updated,
        proceso: process
      };
    }
  );
}

function quickFinishWork_(p, ctx) {
  requireFields_(p, ['orden_id']);

  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) {
    throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  }

  if (order.estado_orden !== 'EN_PROCESO') {
    throw appError_('BUSINESS_RULE', 'ORDER_NOT_IN_PROGRESS', 'La orden no está en proceso.');
  }

  return transactional_(
    'QUICK_FINISH_WORK',
    'OPERATIONS',
    ctx,
    'ORDEN',
    order.orden_id,
    function() {
      var process = closeActiveProcess_(order.orden_id, ctx);
      order = dbFindById_('ORDENES', order.orden_id);

      var updated = dbUpdateById_(
        'ORDENES',
        order.orden_id,
        {
          etapa_actual: 'CONTROL_CALIDAD'
        },
        ctx,
        order.version
      );

      audit_(
        'OPERATIONS',
        'QUICK_FINISH',
        'ORDEN',
        order.orden_id,
        'Trabajo finalizado; pendiente revisión final',
        order,
        updated,
        ctx
      );

      return {
        orden: updated,
        proceso: process,
        tiempo_real_min: process ? asNumber_(process.duracion_bruta_min, 0) : 0
      };
    }
  );
}

function quickApproveQuality_(p, ctx) {
  requireFields_(p, ['orden_id']);

  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) {
    throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  }

  if (order.estado_orden === 'ENTREGADA') {
    throw appError_('BUSINESS_RULE', 'ORDER_ALREADY_DELIVERED', 'La motocicleta ya fue entregada.');
  }

  var existing = dbFindOne_('CALIDAD', function(row) {
    return row.orden_id === order.orden_id &&
      row.resultado === 'APROBADO' &&
      row.estado === 'COMPLETADA';
  });

  if (existing) {
    if (order.estado_orden !== 'LISTA_ENTREGA') {
      order = dbFindById_('ORDENES', order.orden_id);
      dbUpdateById_(
        'ORDENES',
        order.orden_id,
        {
          etapa_actual: 'LISTA_ENTREGA',
          estado_orden: 'LISTA_ENTREGA',
          completed_at: order.completed_at || now_()
        },
        ctx,
        order.version
      );
    }
    return existing;
  }

  return transactional_(
    'QUICK_APPROVE_QUALITY',
    'OPERATIONS',
    ctx,
    'ORDEN',
    order.orden_id,
    function() {
      closeActiveProcess_(order.orden_id, ctx);

      var rounds = dbFilter_('CALIDAD', function(row) {
        return row.orden_id === order.orden_id;
      });

      var quality = dbInsert_(
        'CALIDAD',
        {
          calidad_id: uuid_('CAL'),
          orden_id: order.orden_id,
          checklist_version: 'RAPIDA-1',
          inspector_usuario_id: ctx.usuarioId,
          resultado: 'APROBADO',
          motivo_correccion: '',
          ronda_numero: rounds.length + 1,
          iniciada_at: now_(),
          finalizada_at: now_(),
          estado: 'COMPLETADA'
        },
        ctx
      );

      order = dbFindById_('ORDENES', order.orden_id);
      var updated = dbUpdateById_(
        'ORDENES',
        order.orden_id,
        {
          etapa_actual: 'LISTA_ENTREGA',
          estado_orden: 'LISTA_ENTREGA',
          completed_at: now_()
        },
        ctx,
        order.version
      );

      audit_(
        'QUALITY',
        'QUICK_APPROVE',
        'ORDEN',
        order.orden_id,
        'Revisión final rápida aprobada',
        null,
        quality,
        ctx
      );

      return {
        calidad: quality,
        orden: updated
      };
    }
  );
}

function quickReturnToWork_(p, ctx) {
  requireFields_(p, ['orden_id', 'motivo']);

  var order = dbFindById_('ORDENES', p.orden_id);
  if (!order) {
    throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  }

  var rounds = dbFilter_('CALIDAD', function(row) {
    return row.orden_id === order.orden_id;
  });

  dbInsert_(
    'CALIDAD',
    {
      calidad_id: uuid_('CAL'),
      orden_id: order.orden_id,
      checklist_version: 'RAPIDA-1',
      inspector_usuario_id: ctx.usuarioId,
      resultado: 'REQUIERE_CORRECCION',
      motivo_correccion: cleanText_(p.motivo),
      ronda_numero: rounds.length + 1,
      iniciada_at: now_(),
      finalizada_at: now_(),
      estado: 'COMPLETADA'
    },
    ctx
  );

  return quickStartWork_(
    {
      orden_id: order.orden_id,
      motivo: 'Corrección: ' + cleanText_(p.motivo)
    },
    ctx
  );
}

/**
 * Retorna en una sola llamada la agenda del día seleccionada y las órdenes
 * activas del tablero rápido. Evita que el frontend haga varias consultas
 * independientes para construir la pantalla principal de operación.
 */
function quickOperationsBoard_(p, ctx) {
  p = p || {};

  var selected = p.fecha
    ? assertDate_(p.fecha, 'fecha')
    : now_();
  var from = startOfDay_(selected);
  var to = endOfDay_(selected);
  var allowedStates = ['PENDIENTE', 'CONFIRMADA', 'EN_ESPERA', 'LLEGO'];

  var bookings = dbDateRange_('AGENDA', 'fecha_inicio', from, to).filter(function(row) {
    return row.sede_id === ctx.sedeId &&
      allowedStates.indexOf(row.estado) >= 0 &&
      !row.orden_id;
  });

  var bookingIds = {};
  bookings.forEach(function(row) {
    bookingIds[row.reserva_id] = true;
  });

  var additionalRows = dbReadAll_('AGENDA_ADICIONALES').filter(function(row) {
    return bookingIds[row.reserva_id] && row.estado === 'ACTIVO';
  });

  var additionalByBooking = {};
  additionalRows.forEach(function(row) {
    if (!additionalByBooking[row.reserva_id]) {
      additionalByBooking[row.reserva_id] = [];
    }
    additionalByBooking[row.reserva_id].push(row);
  });

  var motoIds = unique_(bookings.map(function(row) {
    return row.moto_id;
  }).filter(Boolean));
  var motos = {};
  dbFindManyByIds_('MOTOS', motoIds).forEach(function(row) {
    motos[row.moto_id] = row;
  });

  var clientIds = bookings.map(function(row) {
    return row.cliente_id;
  }).filter(Boolean);
  Object.keys(motos).forEach(function(id) {
    if (motos[id].cliente_id) {
      clientIds.push(motos[id].cliente_id);
    }
  });
  clientIds = unique_(clientIds);

  var clients = {};
  dbFindManyByIds_('CLIENTES', clientIds).forEach(function(row) {
    clients[row.cliente_id] = row;
  });

  var serviceIds = [];
  bookings.forEach(function(row) {
    if (row.servicio_principal_id) {
      serviceIds.push(row.servicio_principal_id);
    }
  });
  additionalRows.forEach(function(row) {
    if (row.servicio_id) {
      serviceIds.push(row.servicio_id);
    }
  });
  serviceIds = unique_(serviceIds);

  var services = {};
  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    services[row.servicio_id] = row;
  });

  var priceRows = dbReadAll_('SERVICIO_PRECIOS').filter(function(row) {
    return asBool_(row.activo);
  });

  function resolvePrice(serviceId, categoryId, at) {
    var atDate = at ? new Date(at) : now_();
    var matches = priceRows.filter(function(row) {
      return row.servicio_id === serviceId &&
        (!row.categoria_cilindrada_id || row.categoria_cilindrada_id === categoryId) &&
        (!row.fecha_desde || new Date(row.fecha_desde) <= atDate) &&
        (!row.fecha_hasta || new Date(row.fecha_hasta) >= atDate);
    });

    matches.sort(function(a, b) {
      return new Date(b.fecha_desde || 0) - new Date(a.fecha_desde || 0);
    });

    if (matches.length) {
      return money_(matches[0].precio);
    }

    return services[serviceId]
      ? money_(services[serviceId].precio_base)
      : 0;
  }

  var bookingDtos = bookings.map(function(row) {
    var moto = row.moto_id ? motos[row.moto_id] : null;
    var client = row.cliente_id ? clients[row.cliente_id] : null;
    if (!client && moto && moto.cliente_id) {
      client = clients[moto.cliente_id] || null;
    }

    var categoryId = row.categoria_cilindrada_id ||
      (moto && moto.categoria_cilindrada_id) || '';
    var principal = services[row.servicio_principal_id] || {};
    var adds = additionalByBooking[row.reserva_id] || [];
    var estimated = resolvePrice(row.servicio_principal_id, categoryId, row.fecha_inicio);

    adds.forEach(function(add) {
      estimated += resolvePrice(add.servicio_id, categoryId, row.fecha_inicio) * asNumber_(add.cantidad, 1);
    });

    return {
      reserva_id: row.reserva_id,
      version: row.version,
      estado: row.estado,
      fecha_inicio: row.fecha_inicio,
      fecha_fin_estimada: row.fecha_fin_estimada,
      duracion_min: row.duracion_min,
      cliente_id: row.cliente_id || (client && client.cliente_id) || '',
      moto_id: row.moto_id || (moto && moto.moto_id) || '',
      cliente: (client && client.nombre_completo) || row.nombre_contacto || 'Cliente',
      telefono: (client && (client.celular || client.whatsapp)) || row.telefono_contacto || '',
      placa: (moto && moto.placa) || row.placa_contacto || '',
      moto: moto
        ? cleanText_((moto.marca || '') + ' ' + (moto.linea_modelo || ''))
        : cleanText_((row.marca_contacto || '') + ' ' + (row.modelo_contacto || '')),
      cilindraje_cc: (moto && moto.cilindraje_cc) || row.cilindraje_contacto || '',
      categoria_cilindrada_id: categoryId,
      servicio_principal_id: row.servicio_principal_id,
      servicio: principal.nombre || row.servicio_principal_id,
      adicionales_count: adds.length,
      total_estimado: estimated,
      canal_origen: row.canal_origen || ''
    };
  });

  bookingDtos.sort(function(a, b) {
    return new Date(a.fecha_inicio) - new Date(b.fecha_inicio);
  });

  return {
    fecha: dateKey_(selected),
    reservas: bookingDtos,
    ordenes: getProcessBoard_({}, ctx)
  };
}

/**
 * Buscador especializado para Llegada directa. Una búsqueda por placa,
 * nombre o celular devuelve motocicletas listas para seleccionar. Si el
 * cliente no tiene moto registrada, también devuelve una opción de cliente
 * para registrar una moto nueva sin salir del flujo.
 */
function quickArrivalSearch_(p, ctx) {
  var q = cleanText_(p && p.q);
  if (normalizeSearch_(q).length < 2) {
    return { items: [] };
  }

  var hits = globalSearch_({ q: q }, ctx);
  var clientHitIds = [];
  var motoHitIds = [];

  hits.forEach(function(hit) {
    if (hit.entidad_tipo === 'CLIENTE') {
      clientHitIds.push(hit.entidad_id);
    } else if (hit.entidad_tipo === 'MOTO') {
      motoHitIds.push(hit.entidad_id);
    }
  });

  clientHitIds = unique_(clientHitIds);
  motoHitIds = unique_(motoHitIds);

  var clientMotos = clientHitIds.length
    ? dbRowsByFieldValues_('MOTOS', 'cliente_id', clientHitIds).filter(function(row) {
        return row.estado !== 'INACTIVO';
      })
    : [];

  clientMotos.forEach(function(row) {
    motoHitIds.push(row.moto_id);
  });
  motoHitIds = unique_(motoHitIds);

  var motos = dbFindManyByIds_('MOTOS', motoHitIds).filter(function(row) {
    return row.estado !== 'INACTIVO';
  });

  var allClientIds = clientHitIds.slice();
  motos.forEach(function(row) {
    if (row.cliente_id) {
      allClientIds.push(row.cliente_id);
    }
  });
  allClientIds = unique_(allClientIds);

  var clientMap = {};
  dbFindManyByIds_('CLIENTES', allClientIds).forEach(function(row) {
    if (row.estado !== 'INACTIVO') {
      clientMap[row.cliente_id] = row;
    }
  });

  var items = motos.map(function(moto) {
    var client = clientMap[moto.cliente_id] || {};
    return {
      tipo: 'MOTO',
      cliente_id: moto.cliente_id,
      moto_id: moto.moto_id,
      cliente: client.nombre_completo || 'Cliente',
      telefono: client.celular || client.whatsapp || '',
      placa: moto.placa || '',
      marca: moto.marca || '',
      linea_modelo: moto.linea_modelo || '',
      cilindraje_cc: moto.cilindraje_cc || '',
      categoria_cilindrada_id: moto.categoria_cilindrada_id || '',
      label: (moto.placa || 'Sin placa') + ' · ' + cleanText_((moto.marca || '') + ' ' + (moto.linea_modelo || '')),
      secondary: (client.nombre_completo || 'Cliente') + (client.celular ? ' · ' + client.celular : '')
    };
  });

  var clientsWithMotos = {};
  motos.forEach(function(moto) {
    clientsWithMotos[moto.cliente_id] = true;
  });

  clientHitIds.forEach(function(clientId) {
    if (!clientsWithMotos[clientId] && clientMap[clientId]) {
      var client = clientMap[clientId];
      items.push({
        tipo: 'CLIENTE',
        cliente_id: client.cliente_id,
        moto_id: '',
        cliente: client.nombre_completo || 'Cliente',
        telefono: client.celular || client.whatsapp || '',
        placa: '',
        marca: '',
        linea_modelo: '',
        cilindraje_cc: '',
        categoria_cilindrada_id: '',
        label: client.nombre_completo || 'Cliente',
        secondary: (client.celular || '') + ' · Registrar motocicleta'
      });
    }
  });

  return { items: items.slice(0, 20) };
}

/**
 * Crea una llegada directa en una sola acción. Puede usar una motocicleta
 * existente, registrar una nueva moto para un cliente existente o crear
 * cliente + moto cuando ambos son nuevos.
 */
function quickDirectArrival_(p, ctx) {
  requireFields_(p, ['servicio_principal_id']);

  var clientId = p.cliente_id || '';
  var motoId = p.moto_id || '';
  var client = null;
  var moto = null;

  if (motoId) {
    moto = dbFindById_('MOTOS', motoId);
    if (!moto || moto.estado === 'INACTIVO') {
      throw appError_('NOT_FOUND', 'MOTO_NOT_FOUND', 'Motocicleta no encontrada.');
    }
    clientId = moto.cliente_id;
  }

  if (clientId) {
    client = dbFindById_('CLIENTES', clientId);
    if (!client || client.estado === 'INACTIVO') {
      throw appError_('NOT_FOUND', 'CLIENT_NOT_FOUND', 'Cliente no encontrado.');
    }
  }

  if (!clientId) {
    requireFields_(p, ['nombre_completo', 'celular']);
    client = createClient_(
      {
        nombre_completo: p.nombre_completo,
        celular: p.celular,
        whatsapp: p.whatsapp || p.celular,
        fuente_captacion: p.fuente_captacion || 'DIRECTO'
      },
      Object.assign({}, ctx, { isSystem: true })
    );
    clientId = client.cliente_id;
  }

  if (!motoId) {
    requireFields_(p, ['marca', 'linea_modelo', 'cilindraje_cc']);
    moto = createMoto_(
      {
        cliente_id: clientId,
        placa: p.placa || '',
        marca: p.marca,
        linea_modelo: p.linea_modelo,
        cilindraje_cc: p.cilindraje_cc,
        color: p.color || ''
      },
      Object.assign({}, ctx, { isSystem: true })
    );
    motoId = moto.moto_id;
  }

  return createOrder_(
    {
      cliente_id: clientId,
      moto_id: motoId,
      servicio_principal_id: p.servicio_principal_id,
      adicionales: p.adicionales || [],
      fuente: 'DIRECTA',
      recepcion_at: now_(),
      kilometraje_recepcion: p.kilometraje_recepcion || '',
      operario_principal_id: p.operario_principal_id || (ctx.user && ctx.user.personal_id) || '',
      prioridad: p.prioridad || 'NORMAL',
      observaciones_cliente: p.observaciones_cliente || ''
    },
    ctx
  );
}

