function listCommissions_(p) {
  return dbList_('COMISIONES', {
    page: p.page,
    pageSize: p.pageSize,
    filters: p.filters || {
    },
    sortBy: 'generado_at',
    sortDir: 'desc'
  });
}

function generateCommissionsForOrder_(orderId, ventaId, ctx) {
  var lines = dbFilter_('ORDEN_DETALLE', function(x) {
    return x.orden_id === orderId && x.estado === 'ACTIVO';
  }), out = [];
  lines.forEach(function(l) {
    var person = l.operario_id || ((dbFindById_('ORDENES', orderId) || {
    }).operario_principal_id);
    if (!person) return;
    var staff = dbFindById_('PERSONAL', person);
    if (!staff || !asBool_(staff.comision_habilitada)) return;
    var rules = dbFilter_('COMISION_REGLAS', function(r) {
      return asBool_(r.activo) && (!r.servicio_id || r.servicio_id === l.servicio_id) && (!r.personal_id || r.personal_id === person) && (!r.cargo || r.cargo === staff.cargo);
    }).sort(function(a, b) {
      return asNumber_(b.prioridad) - asNumber_(a.prioridad);
    });
    if (!rules.length) return;
    var r = rules[0], base = money_(l.total_linea), val = r.tipo === 'PORCENTAJE' ? Math.round(base * asNumber_(r.valor) / 100) : money_(r.valor);
    out.push(dbInsert_('COMISIONES', {
      comision_id: uuid_('CMS'),
      personal_id: person,
      orden_id: orderId,
      orden_detalle_id: l.orden_detalle_id,
      venta_id: ventaId || '',
      comision_regla_id: r.comision_regla_id,
      base_calculo: base,
      valor_comision: val,
      generado_at: now_(),
      estado: 'PENDIENTE',
      observaciones: ''
    }, ctx));
  });
  return out;
}

