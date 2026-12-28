function loyaltyStatus_(p) {
  requireFields_(p, ['cliente_id']);
  var mov = dbRowsByFieldValues_('FIDELIZACION_MOV', 'cliente_id', p.cliente_id).filter(function(x) {
    return x.estado === 'CONFIRMADO' && (!x.vence_at || new Date(x.vence_at) >= now_());
  });
  var points = mov.reduce(function(a, x) {
    return a + asNumber_(x.puntos_delta, 0);
  }, 0), visits = mov.reduce(function(a, x) {
    return a + asNumber_(x.visitas_delta, 0);
  }, 0);
  var rewards = dbFilter_('FIDELIZACION_REGLAS', function(r) {
    if (!asBool_(r.activo) || asNumber_(r.umbral, 0) <= 0) return false;
    return (r.tipo === 'PUNTOS' && points >= asNumber_(r.umbral)) || (r.tipo === 'VISITAS' && visits >= asNumber_(r.umbral));
  }).map(function(r) {
    return {
      regla_id: r.regla_id,
      nombre: r.nombre,
      recompensa_tipo: r.recompensa_tipo,
      servicio_id: r.servicio_id,
      descuento_pct: r.descuento_pct,
      umbral: r.umbral,
      tipo: r.tipo
    };
  });
  return {
    cliente_id: p.cliente_id,
    puntos: points,
    visitas: visits,
    recompensas: rewards
  };
}

function earnLoyaltyOnDelivery_(orderId, ctx) {
  var o = dbFindById_('ORDENES', orderId);
  if (!o) return;
  var exists = dbFindOne_('FIDELIZACION_MOV', function(x) {
    return x.orden_id === orderId && x.tipo_mov === 'ACUMULACION' && x.estado === 'CONFIRMADO';
  });
  if (exists) return exists;
  var rules = dbFilter_('FIDELIZACION_REGLAS', function(r) {
    return asBool_(r.activo) && r.evento_acumulacion === 'ENTREGA';
  }), points = 0, visits = 1;
  rules.forEach(function(r) {
    points += asNumber_(r.puntos_otorga, 0);
    visits += asNumber_(r.visitas_otorga, 0);
  });
  var st = loyaltyStatus_({
    cliente_id: o.cliente_id
  }), row = dbInsert_('FIDELIZACION_MOV', {
    fidelizacion_mov_id: uuid_('FDM'),
    cliente_id: o.cliente_id,
    regla_id: '',
    orden_id: orderId,
    tipo_mov: 'ACUMULACION',
    puntos_delta: points,
    visitas_delta: visits,
    recompensa_descripcion: 'Visita completada',
    vence_at: '',
    saldo_puntos_resultante: st.puntos + points,
    saldo_visitas_resultante: st.visitas + visits,
    usuario_id: ctx.usuarioId,
    motivo: 'Entrega completada',
    estado: 'CONFIRMADO'
  }, ctx);
  return row;
}

function redeemLoyalty_(p, ctx) {
  requireFields_(p, ['cliente_id']);
  var st = loyaltyStatus_(p), rule = p.regla_id ? dbFindById_('FIDELIZACION_REGLAS', p.regla_id) : null, pts = rule && rule.tipo === 'PUNTOS' ? asNumber_(rule.umbral) : asNumber_(p.puntos, 0),
  vis = rule && rule.tipo === 'VISITAS' ? asNumber_(rule.umbral) : 0;
  if (pts <= 0 && vis <= 0) throw appError_('VALIDATION', 'LOYALTY_REWARD_REQUIRED', 'Selecciona una recompensa válida.');
  if (st.puntos < pts || st.visitas < vis) throw appError_('BUSINESS_RULE', 'LOYALTY_INSUFFICIENT', 'Saldo de fidelización insuficiente.');
  return transactional_('LOYALTY_REDEEM', 'LOYALTY', ctx, 'CLIENTE', p.cliente_id, function() {
    st = loyaltyStatus_(p);
    if (st.puntos < pts || st.visitas < vis) throw appError_('BUSINESS_RULE', 'LOYALTY_INSUFFICIENT', 'Saldo de fidelización insuficiente.');
    return dbInsert_('FIDELIZACION_MOV', {
      fidelizacion_mov_id: uuid_('FDM'),
      cliente_id: p.cliente_id,
      regla_id: p.regla_id || '',
      orden_id: p.orden_id || '',
      tipo_mov: 'REDENCION',
      puntos_delta: -pts,
      visitas_delta: -vis,
      recompensa_descripcion: (rule && rule.nombre) || p.recompensa_descripcion || 'Recompensa',
      vence_at: '',
      saldo_puntos_resultante: st.puntos - pts,
      saldo_visitas_resultante: st.visitas - vis,
      usuario_id: ctx.usuarioId,
      motivo: p.motivo || 'Redención',
      estado: 'CONFIRMADO'
    }, ctx);
  });
}
