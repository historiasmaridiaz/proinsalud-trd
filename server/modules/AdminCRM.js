/**
 * GMS CONTROL v1.2.6-R19
 * Limpieza administrativa segura de CRM + cuentas por cobrar informativas.
 * Las eliminaciones definitivas son exclusivas de Administrador y generan respaldo.
 */

function r19Backup_(type, ctx) {
  try {
    return createBackup_({ tipo: type }, ctx);
  } catch (ignore) {
    return null;
  }
}

function r19BackupId_(backup) {
  return backup && (backup.backup_id || backup.backupId || backup.id) || '';
}

function r19MembershipBlockingUses_(membershipId) {
  return dbReadAll_('MEMBRESIA_CONSUMOS').filter(function(row) {
    if (row.membresia_id !== membershipId || row.estado === 'REVERSADO' || !row.orden_id) return false;
    var order = dbFindById_('ORDENES', row.orden_id);
    return order && order.estado_orden !== 'CANCELADA';
  });
}

function r19DeleteMembershipNoBackup_(membership, ctx) {
  if (!membership) return { deleted: false };

  var blocking = r19MembershipBlockingUses_(membership.membresia_id);
  if (blocking.length) {
    throw appError_(
      'BUSINESS_RULE',
      'MEMBERSHIP_HAS_ACTIVE_USES',
      'Hay una membresía usada en una orden activa. Elimina primero la orden de prueba relacionada o conserva el historial.'
    );
  }

  var saleId = membership.venta_origen_id || '';
  var payments = saleId ? dbReadAll_('PAGOS').filter(function(row) { return row.venta_id === saleId; }) : [];
  var paymentIds = {};
  payments.forEach(function(row) { paymentIds[row.pago_id] = true; });

  if (saleId) {
    dbDeleteWhere_('MOVIMIENTOS_CAJA', function(row) {
      return (row.origen_tipo === 'PAGO' && !!paymentIds[row.origen_id]) ||
             (row.origen_tipo === 'VENTA' && row.origen_id === saleId);
    });
    dbDeleteWhere_('CUENTAS_COBRAR', function(row) { return row.venta_id === saleId; });
    dbDeleteWhere_('PAGOS', function(row) { return row.venta_id === saleId; });
    dbDeleteWhere_('VENTA_DETALLE', function(row) { return row.venta_id === saleId; });
    dbDeleteById_('VENTAS', saleId);
  }

  dbDeleteWhere_('BENEFICIO_APLICACIONES', function(row) { return row.membresia_id === membership.membresia_id; });
  dbDeleteWhere_('MEMBRESIA_CONSUMOS', function(row) { return row.membresia_id === membership.membresia_id; });
  dbDeleteById_('MEMBRESIAS', membership.membresia_id);

  return {
    deleted: true,
    membresia_id: membership.membresia_id,
    venta_eliminada_id: saleId,
    pagos_eliminados: payments.length
  };
}

function deleteClientPermanent_(p, ctx) {
  requireFields_(p, ['cliente_id']);
  requireAdminPermanentDeletion_(ctx);

  var client = dbFindById_('CLIENTES', p.cliente_id);
  if (!client) return { deleted: true, cliente_id: p.cliente_id };

  // Órdenes y ventas reales son historia operativa. No se borran desde Clientes.
  // Las membresías sí se pueden purgar porque tienen su propia cadena financiera controlada.
  var orders = dbReadAll_('ORDENES').filter(function(row) { return row.cliente_id === client.cliente_id; });
  if (orders.length) {
    throw appError_(
      'BUSINESS_RULE',
      'CLIENT_HAS_ORDERS',
      'Este cliente tiene órdenes registradas. Si son pruebas, elimínalas definitivamente desde Órdenes y luego vuelve a eliminar el cliente.'
    );
  }

  var memberships = dbReadAll_('MEMBRESIAS').filter(function(row) { return row.cliente_id === client.cliente_id; });
  var membershipSaleIds = {};
  memberships.forEach(function(row) {
    if (row.venta_origen_id) membershipSaleIds[row.venta_origen_id] = true;
    if (r19MembershipBlockingUses_(row.membresia_id).length) {
      throw appError_(
        'BUSINESS_RULE',
        'CLIENT_MEMBERSHIP_HAS_ACTIVE_USE',
        'El cliente tiene una membresía consumida en una orden activa. Elimina primero la orden de prueba relacionada.'
      );
    }
  });

  var otherSales = dbReadAll_('VENTAS').filter(function(row) {
    return row.cliente_id === client.cliente_id && !membershipSaleIds[row.venta_id];
  });
  if (otherSales.length) {
    throw appError_(
      'BUSINESS_RULE',
      'CLIENT_HAS_SALES',
      'Este cliente tiene ventas reales registradas. Elimina primero las operaciones de prueba relacionadas antes de borrar el cliente.'
    );
  }

  var backup = r19Backup_('PRE_DELETE_CLIENT_R19', ctx);

  return transactional_('CLIENT_DELETE_PERMANENT', 'CLIENTS', ctx, 'CLIENTE', client.cliente_id, function() {
    memberships.forEach(function(membership) {
      r19DeleteMembershipNoBackup_(dbFindById_('MEMBRESIAS', membership.membresia_id), ctx);
    });

    var reservations = dbReadAll_('AGENDA').filter(function(row) { return row.cliente_id === client.cliente_id; });
    var reservationIds = {};
    reservations.forEach(function(row) { reservationIds[row.reserva_id] = true; });
    dbDeleteWhere_('AGENDA_ADICIONALES', function(row) { return !!reservationIds[row.reserva_id]; });
    dbDeleteWhere_('BENEFICIO_APLICACIONES', function(row) { return row.cliente_id === client.cliente_id; });
    dbDeleteWhere_('AGENDA', function(row) { return row.cliente_id === client.cliente_id; });

    var motos = dbReadAll_('MOTOS').filter(function(row) { return row.cliente_id === client.cliente_id; });
    var motoIds = {};
    motos.forEach(function(row) { motoIds[row.moto_id] = true; });
    dbDeleteWhere_('RECOMENDACIONES_MOTO', function(row) { return !!motoIds[row.moto_id]; });
    dbDeleteWhere_('ADJUNTOS', function(row) {
      return (row.entidad_tipo === 'CLIENTE' && row.entidad_id === client.cliente_id) ||
             (row.entidad_tipo === 'MOTO' && !!motoIds[row.entidad_id]);
    });
    dbDeleteWhere_('MOTOS', function(row) { return row.cliente_id === client.cliente_id; });

    dbDeleteWhere_('CLIENTE_ALIANZAS', function(row) { return row.cliente_id === client.cliente_id; });
    dbDeleteWhere_('FIDELIZACION_MOV', function(row) { return row.cliente_id === client.cliente_id; });
    dbDeleteWhere_('CLIENTE_METRICAS', function(row) { return row.cliente_id === client.cliente_id; });
    dbDeleteById_('CLIENTES', client.cliente_id);

    audit_('CLIENTS', 'DELETE_PERMANENT', 'CLIENTE', client.cliente_id,
      'Cliente eliminado definitivamente por Administrador junto con membresías y vínculos CRM de prueba',
      client, null, ctx, 'WARN');

    ['clients', 'memberships', 'alliances', 'dashboard', 'analytics'].forEach(function(ns) { cacheBump_(ns); });

    return {
      deleted: true,
      cliente_id: client.cliente_id,
      membresias_eliminadas: memberships.length,
      alianzas_desvinculadas: true,
      motos_eliminadas: motos.length,
      reservas_eliminadas: reservations.length,
      backupId: r19BackupId_(backup)
    };
  });
}

function deleteMembershipPlanPermanent_(p, ctx) {
  requireFields_(p, ['plan_id']);
  requireAdminPermanentDeletion_(ctx);

  var plan = dbFindById_('PLANES_MEMBRESIA', p.plan_id);
  if (!plan) return { deleted: true, plan_id: p.plan_id };

  var memberships = dbReadAll_('MEMBRESIAS').filter(function(row) { return row.plan_id === plan.plan_id; });
  memberships.forEach(function(row) {
    if (r19MembershipBlockingUses_(row.membresia_id).length) {
      throw appError_(
        'BUSINESS_RULE',
        'PLAN_HAS_ACTIVE_USE',
        'El plan tiene una membresía usada en una orden activa. Elimina primero esa orden de prueba o conserva el plan como histórico.'
      );
    }
  });

  var backup = r19Backup_('PRE_DELETE_MEMBERSHIP_PLAN_R19', ctx);

  return transactional_('MEMBERSHIP_PLAN_DELETE_PERMANENT', 'MEMBERSHIPS', ctx, 'PLAN_MEMBRESIA', plan.plan_id, function() {
    memberships.forEach(function(row) {
      r19DeleteMembershipNoBackup_(dbFindById_('MEMBRESIAS', row.membresia_id), ctx);
    });
    dbDeleteWhere_('PLAN_MEMBRESIA_BENEFICIOS', function(row) { return row.plan_id === plan.plan_id; });
    dbDeleteById_('PLANES_MEMBRESIA', plan.plan_id);

    audit_('MEMBERSHIPS', 'DELETE_PLAN_PERMANENT', 'PLAN_MEMBRESIA', plan.plan_id,
      'Plan eliminado definitivamente por Administrador', plan, null, ctx, 'WARN');
    ['memberships', 'clients', 'dashboard', 'analytics'].forEach(function(ns) { cacheBump_(ns); });

    return {
      deleted: true,
      plan_id: plan.plan_id,
      membresias_eliminadas: memberships.length,
      backupId: r19BackupId_(backup)
    };
  });
}

function deleteAlliancePermanent_(p, ctx) {
  requireFields_(p, ['alianza_id']);
  requireAdminPermanentDeletion_(ctx);

  var alliance = dbFindById_('ALIANZAS', p.alianza_id);
  if (!alliance) return { deleted: true, alianza_id: p.alianza_id };
  var backup = r19Backup_('PRE_DELETE_ALLIANCE_R19', ctx);

  return transactional_('ALLIANCE_DELETE_PERMANENT', 'MEMBERSHIPS', ctx, 'ALIANZA', alliance.alianza_id, function() {
    var links = dbReadAll_('CLIENTE_ALIANZAS').filter(function(row) { return row.alianza_id === alliance.alianza_id; });
    var benefits = dbReadAll_('ALIANZA_BENEFICIOS').filter(function(row) { return row.alianza_id === alliance.alianza_id; });

    dbDeleteWhere_('CLIENTE_ALIANZAS', function(row) { return row.alianza_id === alliance.alianza_id; });
    dbDeleteWhere_('BENEFICIO_APLICACIONES', function(row) { return row.alianza_id === alliance.alianza_id; });
    dbDeleteWhere_('ALIANZA_BENEFICIOS', function(row) { return row.alianza_id === alliance.alianza_id; });
    dbDeleteById_('ALIANZAS', alliance.alianza_id);

    audit_('MEMBERSHIPS', 'DELETE_ALLIANCE_PERMANENT', 'ALIANZA', alliance.alianza_id,
      'Alianza eliminada definitivamente por Administrador', alliance, null, ctx, 'WARN');
    ['alliances', 'clients', 'dashboard', 'analytics'].forEach(function(ns) { cacheBump_(ns); });

    return {
      deleted: true,
      alianza_id: alliance.alianza_id,
      vinculos_eliminados: links.length,
      beneficios_eliminados: benefits.length,
      backupId: r19BackupId_(backup)
    };
  });
}

function deleteClientAlliancePermanent_(p, ctx) {
  requireFields_(p, ['cliente_alianza_id']);
  requireAdminPermanentDeletion_(ctx);

  var link = dbFindById_('CLIENTE_ALIANZAS', p.cliente_alianza_id);
  if (!link) return { deleted: true, cliente_alianza_id: p.cliente_alianza_id };
  var backup = r19Backup_('PRE_DELETE_CLIENT_ALLIANCE_R19', ctx);

  dbDeleteWhere_('BENEFICIO_APLICACIONES', function(row) {
    return row.cliente_id === link.cliente_id && row.alianza_id === link.alianza_id && row.estado !== 'APLICADO';
  });
  dbDeleteById_('CLIENTE_ALIANZAS', link.cliente_alianza_id);

  audit_('MEMBERSHIPS', 'DELETE_CLIENT_ALLIANCE_PERMANENT', 'CLIENTE_ALIANZA', link.cliente_alianza_id,
    'Vínculo cliente-alianza eliminado definitivamente por Administrador', link, null, ctx, 'WARN');
  ['alliances', 'clients'].forEach(function(ns) { cacheBump_(ns); });

  return {
    deleted: true,
    cliente_alianza_id: link.cliente_alianza_id,
    backupId: r19BackupId_(backup)
  };
}

function r19ReceivableDaysLate_(row) {
  if (!row || !row.fecha_vencimiento) return 0;
  var due = row.fecha_vencimiento instanceof Date ? row.fecha_vencimiento : new Date(row.fecha_vencimiento);
  if (isNaN(due.getTime())) return 0;
  var now = new Date();
  var diff = Math.floor((now.getTime() - due.getTime()) / 86400000);
  return Math.max(0, diff);
}

function listReceivables_(p, ctx) {
  p = p || {};
  var page = Math.max(1, Number(p.page || 1));
  var pageSize = Math.max(1, Math.min(200, Number(p.pageSize || 100)));

  var rows = dbReadAll_('CUENTAS_COBRAR').filter(function(row) {
    return Number(row.saldo_cache || 0) > 0 && ['PENDIENTE', 'PARCIAL'].indexOf(String(row.estado || '').toUpperCase()) >= 0;
  });

  var saleIds = {};
  var clientIds = {};
  rows.forEach(function(row) {
    if (row.venta_id) saleIds[row.venta_id] = true;
    if (row.cliente_id) clientIds[row.cliente_id] = true;
  });
  var sales = {};
  dbReadAll_('VENTAS').forEach(function(row) { if (saleIds[row.venta_id]) sales[row.venta_id] = row; });
  var clients = {};
  dbReadAll_('CLIENTES').forEach(function(row) { if (clientIds[row.cliente_id]) clients[row.cliente_id] = row; });

  rows = rows.map(function(row) {
    var sale = sales[row.venta_id] || {};
    var client = clients[row.cliente_id] || {};
    return Object.assign({}, row, {
      cliente_nombre: client.nombre_completo || 'Cliente',
      numero_venta: sale.numero_venta || row.venta_id || '—',
      dias_mora_cache: r19ReceivableDaysLate_(row)
    });
  }).sort(function(a, b) {
    var da = a.fecha_vencimiento instanceof Date ? a.fecha_vencimiento.getTime() : new Date(a.fecha_vencimiento || 0).getTime();
    var db = b.fecha_vencimiento instanceof Date ? b.fecha_vencimiento.getTime() : new Date(b.fecha_vencimiento || 0).getTime();
    return da - db;
  });

  var total = rows.length;
  var start = (page - 1) * pageSize;
  return {
    items: rows.slice(start, start + pageSize),
    page: page,
    pageSize: pageSize,
    total: total,
    totalPages: Math.max(1, Math.ceil(total / pageSize))
  };
}

function getReceivable_(p, ctx) {
  requireFields_(p, ['cxc_id']);
  var data = listReceivables_({ page: 1, pageSize: 200 }, ctx);
  var row = (data.items || []).filter(function(item) { return item.cxc_id === p.cxc_id; })[0];
  if (!row) throw appError_('NOT_FOUND', 'RECEIVABLE_NOT_FOUND', 'La cuenta por cobrar no tiene saldo pendiente o no existe.');
  return row;
}
