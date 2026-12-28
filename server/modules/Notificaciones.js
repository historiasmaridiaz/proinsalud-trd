function createNotificationUnique_(p, ctx) {
  var exists = dbFindOne_('NOTIFICACIONES', function(n) {
    return n.tipo === p.tipo && n.entidad_tipo === p.entidad_tipo && n.entidad_id === p.entidad_id && ['NUEVA', 'LEIDA'].indexOf(n.estado) >= 0;
  });
  if (exists) return exists;
  return dbInsert_('NOTIFICACIONES', Object.assign({
    notificacion_id: uuid_('NOT'),
    usuario_id: '',
    rol_id: '',
    cliente_id: '',
    sede_id: (ctx && ctx.sedeId) || GMS.DEFAULT_SEDE_ID,
    prioridad: 'MEDIA',
    canal: 'IN_APP',
    programada_at: '',
    generada_at: now_(),
    leida_at: '',
    resuelta_at: '',
    estado: 'NUEVA'
  }, p), ctx || {
  });
}

function listNotifications_(p, ctx) {
  var filters = {
    sede_id: ctx.sedeId
  };
  if (p.estado) filters.estado = p.estado;
  var out = dbList_('NOTIFICACIONES', {
    page: p.page,
    pageSize: p.pageSize,
    filters: filters,
    sortBy: 'generada_at',
    sortDir: 'desc'
  });
  out.items = out.items.filter(function(n) {
    return !n.usuario_id || n.usuario_id === ctx.usuarioId || !n.rol_id || n.rol_id === ctx.rolId;
  });
  return out;
}

function readNotification_(p, ctx) {
  requireFields_(p, ['notificacion_id']);
  var n = dbFindById_('NOTIFICACIONES', p.notificacion_id);
  if (!n) throw appError_('NOT_FOUND', 'NOTIFICATION_NOT_FOUND', 'Notificación no encontrada.');
  return dbUpdateById_('NOTIFICACIONES', n.notificacion_id, {
    estado: 'LEIDA',
    leida_at: now_()
  }, ctx);
}

function generateOperationalNotifications_() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID
  }, now = now_();
  dbFilter_('AGENDA', function(r) {
    return ['PENDIENTE', 'CONFIRMADA'].indexOf(r.estado) >= 0 && new Date(r.fecha_inicio) >= now && new Date(r.fecha_inicio) <= new Date(now.getTime() + 3600000);
  }).forEach(function(r) {
    createNotificationUnique_({
      tipo: 'RESERVA_PROXIMA',
      prioridad: 'MEDIA',
      titulo: 'Reserva próxima',
      mensaje: r.nombre_contacto + ' tiene reserva próximamente',
      entidad_tipo: 'RESERVA',
      entidad_id: r.reserva_id,
      canal: 'IN_APP'
    }, ctx);
  });
  dbFilter_('ORDENES', function(o) {
    return o.estado_orden === 'LISTA_ENTREGA';
  }).forEach(function(o) {
    createNotificationUnique_({
      tipo: 'MOTO_LISTA',
      prioridad: 'ALTA',
      titulo: 'Moto lista para entrega',
      mensaje: o.numero_orden + ' está lista para entrega',
      entidad_tipo: 'ORDEN',
      entidad_id: o.orden_id,
      canal: 'IN_APP'
    }, ctx);
  });
}

function generateDailyNotifications_() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID
  }, days = asNumber_(getConfig_('MEMBRESIAS', 'dias_alerta_vencimiento', null, 7), 7), limit = new Date(Date.now() + days * 86400000);
  dbFilter_('MEMBRESIAS', function(m) {
    return m.estado === 'ACTIVA' && new Date(m.fecha_vencimiento) <= limit;
  }).forEach(function(m) {
    createNotificationUnique_({
      cliente_id: m.cliente_id,
      tipo: 'MEMBRESIA_VENCE',
      prioridad: 'MEDIA',
      titulo: 'Membresía próxima a vencer',
      mensaje: 'La membresía ' + m.membresia_id + ' vence pronto',
      entidad_tipo: 'MEMBRESIA',
      entidad_id: m.membresia_id,
      canal: 'IN_APP'
    }, ctx);
  });
  dbFilter_('PRODUCTOS', function(p) {
    return p.estado === 'ACTIVO' && asNumber_(p.stock_actual_cache) <= asNumber_(p.stock_min, 0);
  }).forEach(function(p) {
    createNotificationUnique_({
      tipo: 'STOCK_BAJO',
      prioridad: 'MEDIA',
      titulo: 'Stock bajo',
      mensaje: p.nombre + ' está en stock mínimo',
      entidad_tipo: 'PRODUCTO',
      entidad_id: p.producto_id,
      canal: 'IN_APP'
    }, ctx);
  });
  refreshMembershipStates_(ctx);
  refreshReceivables_(ctx);
  var today = Utilities.formatDate(now_(), GMS.TZ, 'MM-dd');
  dbReadAll_('CLIENTES').filter(function(c) {
    return c.estado === 'ACTIVO' && c.fecha_nacimiento && Utilities.formatDate(new Date(c.fecha_nacimiento), GMS.TZ, 'MM-dd') === today;
  }).forEach(function(c) {
    createNotificationUnique_({
      cliente_id: c.cliente_id,
      tipo: 'CUMPLEANOS',
      prioridad: 'BAJA',
      titulo: 'Cumpleaños de cliente',
      mensaje: 'Hoy cumple años ' + c.nombre_completo,
      entidad_tipo: 'CLIENTE',
      entidad_id: c.cliente_id,
      canal: 'IN_APP'
    }, ctx);
  });
  dbReadAll_('CLIENTE_METRICAS').filter(function(m) {
    return m.estado === 'ACTIVO' && asNumber_(m.recencia_dias) >= 30;
  }).forEach(function(m) {
    var c = dbFindById_('CLIENTES', m.cliente_id), rec = asNumber_(m.recencia_dias);
    [30, 60, 90].filter(function(t) {
      return rec >= t;
    }).forEach(function(t) {
      createNotificationUnique_({
        cliente_id: m.cliente_id,
        tipo: 'CLIENTE_INACTIVO_' + t,
        prioridad: 'BAJA',
        titulo: 'Cliente sin regresar',
        mensaje: (c ? c.nombre_completo : m.cliente_id) + ' supera ' + t + ' días sin visita',
        entidad_tipo: 'CLIENTE',
        entidad_id: m.cliente_id,
        canal: 'IN_APP'
      }, ctx);
    });
  });
}
