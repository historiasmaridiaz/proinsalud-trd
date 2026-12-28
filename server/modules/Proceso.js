function orderStageSequence_(orderId) {
  var ids = dbFilter_('ORDEN_DETALLE', function(x) {
    return x.orden_id === orderId && x.estado === 'ACTIVO';
  }).map(function(x) {
    return x.servicio_id;
  }), present = {
  };
  ids.forEach(function(id) {
    dbFilter_('SERVICIO_ETAPAS', function(x) {
      return x.servicio_id === id && asBool_(x.activo);
    }).forEach(function(s) {
      present[s.etapa_codigo] = true;
    });
  });
  return ['PRELAVADO', 'LAVADO', 'DETAILING', 'ACABADOS'].filter(function(s) {
    return present[s];
  });
}

function getProcessBoard_(p, ctx) {
  var active = dbRowsByFieldValues_('ORDENES', 'estado_orden', ['ABIERTA', 'EN_PROCESO', 'LISTA_ENTREGA']).filter(function(o) {
    return o.sede_id === ctx.sedeId;
  }), motos = {
  }, clients = {
  };
  dbFindManyByIds_('MOTOS', unique_(active.map(function(o) {
    return o.moto_id;
  }))).forEach(function(x) {
    motos[x.moto_id] = x;
  });
  dbFindManyByIds_('CLIENTES', unique_(active.map(function(o) {
    return o.cliente_id;
  }))).forEach(function(x) {
    clients[x.cliente_id] = x;
  });
  return active.map(function(o) {
    var m = motos[o.moto_id], c = clients[o.cliente_id];
    return {
      orden_id: o.orden_id,
      numero_orden: o.numero_orden,
      cliente: c && c.nombre_completo,
      placa: m && m.placa,
      moto: m && ((m.marca || '') + ' ' + (m.linea_modelo || '')),
      etapa_actual: o.etapa_actual,
      estado_orden: o.estado_orden,
      operario_principal_id: o.operario_principal_id,
      started_at: o.started_at
    };
  });
}

function changeOrderStage_(p, ctx) {
  requireFields_(p, ['orden_id', 'etapa']);
  var o = dbFindById_('ORDENES', p.orden_id);
  if (!o) throw appError_('NOT_FOUND', 'ORDER_NOT_FOUND', 'Orden no encontrada.');
  var seq = orderStageSequence_(o.orden_id), target = p.etapa, currentStage = o.etapa_actual || 'RECIBIDA';
  if (p.correction) {
    if (seq.indexOf(target) < 0) throw appError_('BUSINESS_RULE', 'STAGE_NOT_ALLOWED', 'Etapa de corrección inválida.');
  } else if (target === 'LISTA_ENTREGA') {
    throw appError_('BUSINESS_RULE', 'QC_REQUIRED', 'La lista para entrega se habilita únicamente al aprobar calidad.');
  } else if (target === 'CONTROL_CALIDAD') {
    if (!seq.length || currentStage !== seq[seq.length - 1]) throw appError_('BUSINESS_RULE', 'STAGE_SEQUENCE', 'Completa las etapas productivas antes del control de calidad.');
  } else {
    var targetIdx = seq.indexOf(target);
    if (targetIdx < 0) throw appError_('BUSINESS_RULE', 'STAGE_NOT_ALLOWED', 'La etapa no corresponde a los servicios de esta orden.');
    var currentIdx = seq.indexOf(currentStage);
    if (currentIdx < 0 && targetIdx !== 0) throw appError_('BUSINESS_RULE', 'STAGE_SEQUENCE', 'Debes iniciar por ' + seq[0] + '.');
    if (currentIdx >= 0 && targetIdx !== currentIdx + 1) throw appError_('BUSINESS_RULE', 'STAGE_SEQUENCE', 'La siguiente etapa válida es ' + (seq[currentIdx + 1] || 'CONTROL_CALIDAD') + '.');
  }
  var current = dbFindOne_('PROCESO', function(x) {
    return x.orden_id === o.orden_id && x.estado === 'ACTIVA';
  });
  if (current) dbUpdateById_('PROCESO', current.proceso_id, {
    fin_at: now_(),
    duracion_bruta_min: Math.round((Date.now() - new Date(current.inicio_at).getTime()) / 60000),
    duracion_productiva_min: Math.max(0, Math.round((Date.now() - new Date(current.inicio_at).getTime()) / 60000) - asNumber_(current.pausa_min, 0)),
    finalizado_por: ctx.usuarioId,
    estado: 'COMPLETADA'
  }, ctx);
  var row = dbInsert_('PROCESO', {
    proceso_id: uuid_('PRC'),
    orden_id: o.orden_id,
    secuencia: dbFilter_('PROCESO', function(x) {
      return x.orden_id === o.orden_id;
    }).length + 1,
    etapa_codigo: target,
    zona_id: p.zona_id || '',
    operario_id: p.operario_id || o.operario_principal_id,
    inicio_at: now_(),
    pausa_min: 0,
    iniciado_por: ctx.usuarioId,
    estado: 'ACTIVA'
  }, ctx);
  var status = target === 'LISTA_ENTREGA' ? 'LISTA_ENTREGA' : 'EN_PROCESO';
  dbUpdateById_('ORDENES', o.orden_id, {
    etapa_actual: target,
    estado_orden: status,
    started_at: o.started_at || now_(),
    completed_at: target === 'LISTA_ENTREGA' ? now_() : o.completed_at
  }, ctx, o.version);
  audit_('PROCESS', 'STAGE_CHANGED', 'ORDEN', o.orden_id, 'Cambio de etapa a ' + target, null, row, ctx);
  return row;
}
