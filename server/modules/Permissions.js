var PERMISSION_MAP = {
  'clients.list': ['CLIENTS', 'VIEW'],
  'clients.get': ['CLIENTS', 'VIEW'],
  'clients.profile': ['CLIENTS', 'VIEW'],
  'clients.create': ['CLIENTS', 'CREATE'],
  'clients.update': ['CLIENTS', 'EDIT'],
  'clients.deactivate': ['CLIENTS', 'DEACTIVATE'],
  'motos.list': ['MOTOS', 'VIEW'],
  'motos.get': ['MOTOS', 'VIEW'],
  'motos.create': ['MOTOS', 'CREATE'],
  'motos.update': ['MOTOS', 'EDIT'],
  'services.list': ['SERVICES', 'VIEW'],
  'services.get': ['SERVICES', 'VIEW'],
  'services.create': ['SERVICES', 'CREATE'],
  'services.update': ['SERVICES', 'EDIT'],
  'services.price': ['SERVICES', 'PRICE_CHANGE'],
  'services.stages': ['SERVICES', 'EDIT'],
  'services.inputs': ['SERVICES', 'EDIT'],
  'bookings.list': ['BOOKINGS', 'VIEW'],
  'bookings.availability': ['BOOKINGS', 'VIEW'],
  'bookings.create': ['BOOKINGS', 'CREATE'],
  'bookings.confirm': ['BOOKINGS', 'EDIT'],
  'bookings.reschedule': ['BOOKINGS', 'EDIT'],
  'bookings.cancel': ['BOOKINGS', 'CANCEL'],
  'bookings.arrive': ['BOOKINGS', 'EDIT'],
  'orders.list': ['ORDERS', 'VIEW'],
  'orders.getWorkspace': ['ORDERS', 'VIEW'],
  'orders.create': ['ORDERS', 'CREATE'],
  'orders.createFromBooking': ['ORDERS', 'CREATE'],
  'orders.addService': ['ORDERS', 'EDIT'],
  'orders.start': ['ORDERS', 'EDIT'],
  'orders.finish': ['ORDERS', 'EDIT'],
  'inspection.get': ['INSPECTION', 'VIEW'],
  'inspection.save': ['INSPECTION', 'EDIT'],
  'inspection.complete': ['INSPECTION', 'EDIT'],
  'process.board': ['PROCESS', 'VIEW'],
  'process.changeStage': ['PROCESS', 'EDIT'],
  'quality.get': ['QUALITY', 'VIEW'],
  'quality.save': ['QUALITY', 'EDIT'],
  'quality.complete': ['QUALITY', 'APPROVE'],
  'sales.list': ['SALES', 'VIEW'],
  'sales.create': ['SALES', 'CREATE'],
  'sales.void': ['SALES', 'VOID'],
  'payments.create': ['PAYMENTS', 'CHARGE'],
  'payments.refund': ['PAYMENTS', 'REFUND'],
  'payments.list': ['PAYMENTS', 'VIEW'],
  'cash.current': ['CASH', 'VIEW'],
  'cash.open': ['CASH', 'OPEN'],
  'cash.close': ['CASH', 'CLOSE'],
  'cash.movements': ['CASH', 'VIEW'],
  'cash.adjust': ['CASH', 'ADJUST'],
  'expenses.list': ['EXPENSES', 'VIEW'],
  'expenses.create': ['EXPENSES', 'CREATE'],
  'expenses.void': ['EXPENSES', 'VOID'],
  'inventory.list': ['INVENTORY', 'VIEW'],
  'inventory.movements': ['INVENTORY', 'VIEW'],
  'inventory.adjust': ['INVENTORY', 'ADJUST'],
  'products.create': ['INVENTORY', 'EDIT'],
  'products.update': ['INVENTORY', 'EDIT'],
  'purchases.list': ['PURCHASES', 'VIEW'],
  'purchases.create': ['PURCHASES', 'CREATE'],
  'purchases.update': ['PURCHASES', 'EDIT'],
  'purchases.confirm': ['PURCHASES', 'APPROVE'],
  'purchases.void': ['PURCHASES', 'VOID'],
  'suppliers.list': ['SUPPLIERS', 'VIEW'],
  'suppliers.create': ['SUPPLIERS', 'CREATE'],
  'suppliers.update': ['SUPPLIERS', 'EDIT'],
  'memberships.list': ['MEMBERSHIPS', 'VIEW'],
  'memberships.create': ['MEMBERSHIPS', 'CREATE'],
  'memberships.consume': ['MEMBERSHIPS', 'EDIT'],
  'memberships.renew': ['MEMBERSHIPS', 'EDIT'],
  'memberships.cancel': ['MEMBERSHIPS', 'CANCEL'],
  'loyalty.status': ['LOYALTY', 'VIEW'],
  'loyalty.redeem': ['LOYALTY', 'EDIT'],
  'staff.list': ['STAFF', 'VIEW'],
  'staff.create': ['STAFF', 'CREATE'],
  'staff.update': ['STAFF', 'EDIT'],
  'commissions.list': ['COMMISSIONS', 'VIEW'],
  'delivery.create': ['DELIVERY', 'CREATE'],
  'search.global': ['SEARCH', 'VIEW'],
  'dashboard.get': ['DASHBOARD', 'VIEW'],
  'reports.run': ['REPORTS', 'VIEW'],
  'notifications.list': ['NOTIFICATIONS', 'VIEW'],
  'notifications.read': ['NOTIFICATIONS', 'EDIT'],
  'config.list': ['CONFIG', 'VIEW'],
  'config.update': ['CONFIG', 'EDIT'],
  'admin.health': ['ADMIN', 'VIEW'],
  'admin.backup': ['ADMIN', 'BACKUP']
};
function getRolePermissions_(rolId) {
  var key = cacheVKey_('roles', rolId), c = cacheGet_('roles', key);
  if (c) return c;
  var p = {
  };
  dbFilter_('ROL_PERMISOS', function(r) {
    return r.rol_id === rolId && asBool_(r.permitido);
  }).forEach(function(r) {
    p[r.modulo + ':' + r.accion] = true;
  });
  cachePut_('roles', key, p, 1200);
  return p;
}

function requirePermission_(ctx, module, action) {
  if (ctx && ctx.isSystem) return true;
  var p = (ctx && ctx.permissions) || {
  };
  if (p['*:*'] || p[module + ':*'] || p[module + ':' + action]) return true;
  throw appError_('PERMISSION', 'PERMISSION_DENIED', 'No tienes permiso para realizar esta acción.');
}

function permissionForAction_(action) {
  return PERMISSION_MAP[action] || extraPermissionForAction_(action) || ['ADMIN', 'EXECUTE'];
}


/** Permisos efectivos v1.2.4: rol base + ajustes individuales por usuario. */
function getUserPermissions_(usuarioId, rolId) {
  var ck = cacheVKey_('roles', 'user:' + usuarioId + ':' + rolId), cached = cacheGet_('roles', ck);
  if (cached) return cached;
  var rolePermissions = getRolePermissions_(rolId);
  var role = dbFindById_('ROLES', rolId);
  if (role && role.codigo === 'ADMINISTRADOR') return rolePermissions;
  var out = Object.assign({}, rolePermissions);
  dbFilter_('USUARIO_PERMISOS', function(r) { return r.usuario_id === usuarioId; }).forEach(function(r) {
    var key = r.modulo + ':' + r.accion;
    if (asBool_(r.permitido)) out[key] = true;
    else delete out[key];
  });
  cachePut_('roles', ck, out, 1200);
  return out;
}
