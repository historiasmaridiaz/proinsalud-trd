function runBackendSelfTests() {
  var results = [];

  function test(name, fn) {
    try {
      fn();
      results.push({
        name: name,
        ok: true
      });
    } catch (error) {
      results.push({
        name: name,
        ok: false,
        error: error && error.message ? error.message : String(error)
      });
    }
  }

  function versionAtLeast_(current, minimum) {
    var a = String(current || '0').split('.').map(function(v) { return parseInt(v, 10) || 0; });
    var b = String(minimum || '0').split('.').map(function(v) { return parseInt(v, 10) || 0; });
    var len = Math.max(a.length, b.length);
    for (var i = 0; i < len; i++) {
      var av = a[i] || 0;
      var bv = b[i] || 0;
      if (av > bv) return true;
      if (av < bv) return false;
    }
    return true;
  }

  test('schema_66', function() {
    var total = schemaNames_().length;

    if (total !== 66) {
      throw new Error(
        'Se esperaban 66 tablas y actualmente existen ' + total + '.'
      );
    }
  });

  test('schema_headers_unique', function() {
    schemaNames_().forEach(function(tableName) {
      var headers = schemaTable_(tableName).headers;

      if (unique_(headers).length !== headers.length) {
        throw new Error(
          'Se encontraron encabezados duplicados en la tabla ' + tableName + '.'
        );
      }
    });
  });

  test('permission_routes', function() {
    Object.keys(API_HANDLERS).forEach(function(action) {
      /*
       * auth.changePassword y app.bootstrap son rutas autenticadas
       * gestionadas expresamente por Api.gs y no requieren un permiso
       * de rol adicional.
       */
      if (
        action === 'auth.changePassword' ||
        action === 'app.bootstrap'
      ) {
        return;
      }

      var permission = permissionForAction_(action);

      if (!permission || permission.length !== 2) {
        throw new Error(
          'La acción ' + action + ' no tiene una definición de permiso válida.'
        );
      }
    });
  });

  test('daily_flow_routes', function() {
    [
      'operations.quickBoard',
      'operations.searchArrival',
      'operations.directArrival',
      'bookings.searchContact'
    ].forEach(function(action) {
      if (!extraApiHandler_(action)) {
        throw new Error('Falta handler para ' + action + '.');
      }

      var permission = permissionForAction_(action);
      if (!permission || permission.length !== 2) {
        throw new Error('Permiso inválido para ' + action + '.');
      }
    });
  });

  test('agenda_configuration', function() {
    var schedules = dbReadAll_('HORARIOS').filter(function(row) {
      return row.sede_id === GMS.DEFAULT_SEDE_ID &&
        asBool_(row.habilitado) &&
        row.estado !== 'INACTIVO';
    });

    if (schedules.length !== 7) {
      throw new Error(
        'Se esperaban 7 días activos en HORARIOS y existen ' +
        schedules.length +
        '.'
      );
    }

    schedules.forEach(function(row) {
      var open = timeHHmm_(row.hora_apertura, '');
      var close = timeHHmm_(row.hora_cierre, '');

      if (!open || !close || timeMinutes_(open) >= timeMinutes_(close)) {
        throw new Error(
          'Horario inválido para ' +
          (row.dia_semana_nombre || row.dia_semana_num) +
          '.'
        );
      }

      if (asNumber_(row.max_motos_simultaneas, 0) < 1) {
        throw new Error(
          'La capacidad debe ser mínimo 1 para ' +
          (row.dia_semana_nombre || row.dia_semana_num) +
          '.'
        );
      }
    });
  });

  test('service_prices', function() {
    var serviceHeaders = schemaTable_('SERVICIOS').headers;
    var priceHeaders = schemaTable_('SERVICIO_PRECIOS').headers;

    ['servicio_id', 'codigo', 'nombre', 'permite_precio_cilindrada', 'precio_base', 'estado'].forEach(function(header) {
      if (serviceHeaders.indexOf(header) < 0) {
        throw new Error('Falta ' + header + ' en SERVICIOS.');
      }
    });

    ['servicio_precio_id', 'servicio_id', 'categoria_cilindrada_id', 'precio', 'activo'].forEach(function(header) {
      if (priceHeaders.indexOf(header) < 0) {
        throw new Error('Falta ' + header + ' en SERVICIO_PRECIOS.');
      }
    });

    var activeServices = dbReadAll_('SERVICIOS').filter(function(row) {
      return String(row.estado || '').toUpperCase() !== 'INACTIVO';
    });

    if (!activeServices.length) {
      throw new Error('No existen servicios activos configurados.');
    }

    var activePrices = dbReadAll_('SERVICIO_PRECIOS').filter(function(row) {
      return asBool_(row.activo);
    });

    activeServices.forEach(function(service) {
      if (!asBool_(service.permite_precio_cilindrada)) return;

      var hasPrice = activePrices.some(function(row) {
        return String(row.servicio_id || '') === String(service.servicio_id || '');
      });

      if (!hasPrice) {
        throw new Error(
          'El servicio activo "' + (service.nombre || service.codigo || service.servicio_id) +
          '" usa precios por cilindrada pero no tiene tarifas activas.'
        );
      }
    });
  });

  test('inventory_efficiency_mode', function() {
    var mode = String(getConfig_('INVENTARIO', 'modo_consumo', GMS.DEFAULT_SEDE_ID, ''));
    if (mode !== 'CONTEO_PROMEDIO') {
      throw new Error('El inventario no está configurado en modo CONTEO_PROMEDIO.');
    }
    if (!schemaTable_('INVENTARIO_CONTEOS')) {
      throw new Error('Falta el esquema INVENTARIO_CONTEOS.');
    }
  });

  test('inventory_service_costing', function() {
    var serviceInputHeaders = schemaTable_('SERVICIO_INSUMOS').headers;
    var countHeaders = schemaTable_('INVENTARIO_CONTEOS').headers;

    if (serviceInputHeaders.indexOf('peso_consumo') < 0) {
      throw new Error('Falta peso_consumo en SERVICIO_INSUMOS.');
    }

    [
      'costo_consumo_periodo',
      'ventas_servicios_asociados',
      'margen_contribucion_estimado',
      'servicios_resumen_json'
    ].forEach(function(header) {
      if (countHeaders.indexOf(header) < 0) {
        throw new Error('Falta ' + header + ' en INVENTARIO_CONTEOS.');
      }
    });

    if (!extraApiHandler_('products.get')) {
      throw new Error('Falta la ruta products.get.');
    }
  });

  test('safe_deletion_v123', function() {
    if (typeof deleteOrderError_ !== 'function') throw new Error('Falta eliminación definitiva de órdenes.');
    if (typeof requireAdminPermanentDeletion_ !== 'function') throw new Error('Falta protección administrativa de eliminación definitiva.');
    if (typeof deleteBookingError_ !== 'function') throw new Error('Falta eliminación segura de reservas.');
    if (typeof cleanupGMSCancelledUnpaidErrorsV123 !== 'function') throw new Error('Falta limpieza opcional de pruebas canceladas.');
    return true;
  });

  test('performance_v122', function() {
    if (!versionAtLeast_(GMS.APP_VERSION, '1.2.2')) {
      throw new Error('La versión de aplicación debe ser 1.2.2 o superior.');
    }
    if (typeof dbColumnValues_ !== 'function') {
      throw new Error('Falta cache de columnas dbColumnValues_.');
    }
    if (typeof enrichOrdersForList_ !== 'function') {
      throw new Error('Falta paginación optimizada de órdenes.');
    }
  });

  test('simplified_fast_routes', function() {
    ['orders.getCheckout', 'orders.checkout', 'orders.deleteError', 'bookings.deleteError'].forEach(function(action) {
      if (!extraApiHandler_(action)) {
        throw new Error('Falta handler rápido para ' + action + '.');
      }
      var permission = permissionForAction_(action);
      if (!permission || permission.length !== 2) {
        throw new Error('Permiso inválido para ' + action + '.');
      }
    });
  });

  test('decision_center_routes', function() {
    ['analytics.get', 'clients.directory'].forEach(function(action) {
      if (!extraApiHandler_(action)) {
        throw new Error('Falta handler para ' + action + '.');
      }
      var permission = permissionForAction_(action);
      if (!permission || permission.length !== 2) {
        throw new Error('Permiso inválido para ' + action + '.');
      }
    });

    if (!versionAtLeast_(GMS.APP_VERSION, '1.2.3')) {
      throw new Error('Se requiere APP_VERSION 1.2.3 o superior y existe ' + GMS.APP_VERSION + '.');
    }
    if (!versionAtLeast_(GMS.SCHEMA_VERSION, '1.2.0')) {
      throw new Error('Se requiere SCHEMA_VERSION 1.2.0 o superior y existe ' + GMS.SCHEMA_VERSION + '.');
    }
  });

  test('user_access_v124', function() {
    var table = schemaTable_('USUARIO_PERMISOS');
    if (!table || table.name !== 'USUARIO_PERMISOS') {
      throw new Error('Falta el esquema USUARIO_PERMISOS.');
    }
    if (typeof getUserPermissions_ !== 'function') {
      throw new Error('Falta getUserPermissions_.');
    }
    if (typeof setUserAccess_ !== 'function') {
      throw new Error('Falta setUserAccess_.');
    }
  });

  test('simple_timing_v124', function() {
    if (typeof startOrder_ !== 'function') {
      throw new Error('Falta startOrder_.');
    }
    if (typeof finishOrder_ !== 'function') {
      throw new Error('Falta finishOrder_.');
    }
    if (!PERMISSION_MAP['orders.finish']) {
      throw new Error('Falta permiso orders.finish.');
    }
  });

  test('admin_purge_v124', function() {
    if (typeof adminPurgeOrder_ !== 'function') {
      throw new Error('Falta adminPurgeOrder_.');
    }
    if (!extraApiHandler_('orders.adminPurge')) {
      throw new Error('Falta handler orders.adminPurge.');
    }
  });
  test('financial_monthly_v125', function() {
    ['CUENTAS_DINERO', 'TRANSFERENCIAS_DINERO'].forEach(function(tableName) {
      if (!schemaTable_(tableName)) throw new Error('Falta el esquema ' + tableName + '.');
    });
    ['PAGOS', 'MOVIMIENTOS_CAJA', 'GASTOS', 'COMPRAS'].forEach(function(tableName) {
      if (schemaTable_(tableName).headers.indexOf('cuenta_dinero_id') < 0) {
        throw new Error('Falta cuenta_dinero_id en ' + tableName + '.');
      }
    });
    [
      'finance.accounts.list', 'finance.accounts.summary', 'finance.accounts.save',
      'finance.transfers.list', 'finance.transfers.create', 'finance.transfers.void',
      'expenses.update', 'expenses.deleteError', 'purchases.get', 'purchases.deleteError'
    ].forEach(function(action) {
      if (!extraApiHandler_(action)) throw new Error('Falta handler ' + action + '.');
      var permission = permissionForAction_(action);
      if (!permission || permission.length !== 2) throw new Error('Permiso inválido para ' + action + '.');
    });
    ['listPurchases_', 'getPurchase_', 'createPurchase_', 'updatePurchase_', 'confirmPurchase_', 'voidPurchase_', 'moneyAccountsSummary_'].forEach(function(name) {
      if (typeof this[name] !== 'function') {
        // Apps Script no expone siempre globales mediante this en V8; se valida abajo explícitamente.
      }
    });
    if (typeof listPurchases_ !== 'function' || typeof getPurchase_ !== 'function' || typeof createPurchase_ !== 'function' || typeof updatePurchase_ !== 'function' || typeof confirmPurchase_ !== 'function' || typeof voidPurchase_ !== 'function') {
      throw new Error('Falta una función operativa del módulo Compras.');
    }
    if (typeof moneyAccountsSummary_ !== 'function') throw new Error('Falta moneyAccountsSummary_.');
    var p = analyticsPeriod_({ preset: 'MONTH', month: '2026-09' });
    if (p.preset !== 'MONTH' || p.start.getFullYear() !== 2026 || p.start.getMonth() !== 8) {
      throw new Error('El selector mensual de Analítica no resolvió septiembre de 2026.');
    }
    if (!versionAtLeast_(GMS.APP_VERSION, '1.2.5') || !versionAtLeast_(GMS.SCHEMA_VERSION, '1.2.2')) {
      throw new Error('Se requiere v1.2.5 / esquema 1.2.2 o superior.');
    }
  });

  test('inventory_optimized_v126', function() {
    var headers = schemaTable_('PRODUCTOS').headers;
    [
      'descripcion',
      'presentacion_cantidad',
      'presentacion_unidad',
      'costo_presentacion_referencia',
      'promedio_consumo_cache',
      'rendimiento_estimado_cache',
      'costo_consumo_promedio_cache',
      'ultimo_conteo_at'
    ].forEach(function(header) {
      if (headers.indexOf(header) < 0) {
        throw new Error('Falta ' + header + ' en PRODUCTOS.');
      }
    });

    if (typeof inventoryUnitCatalog_ !== 'function' || typeof inventoryConvertQuantity_ !== 'function') {
      throw new Error('Falta el catálogo/conversión de unidades de inventario.');
    }

    var units = inventoryUnitCatalog_();
    ['L', 'ML', 'KG', 'G', 'UNIDAD'].forEach(function(code) {
      if (!units[code]) throw new Error('Falta la unidad de inventario ' + code + '.');
    });

    if (typeof recordInventoryCount_ !== 'function') {
      throw new Error('Falta recordInventoryCount_.');
    }
    if (typeof deleteProductError_ !== 'function') {
      throw new Error('Falta deleteProductError_.');
    }

    ['products.get', 'products.deleteError', 'inventory.counts', 'inventory.count'].forEach(function(action) {
      if (!extraApiHandler_(action)) throw new Error('Falta handler ' + action + '.');
      var permission = permissionForAction_(action);
      if (!permission || permission.length !== 2) throw new Error('Permiso inválido para ' + action + '.');
    });

    if (!versionAtLeast_(GMS.APP_VERSION, '1.2.6') || !versionAtLeast_(GMS.SCHEMA_VERSION, '1.2.3')) {
      throw new Error('Se requiere v1.2.6 / esquema 1.2.3 o superior.');
    }
  });

  test('health', function() {
    var health = runSystemHealthCheck_({
      isSystem: true,
      usuarioId: 'SYSTEM',
      sedeId: GMS.DEFAULT_SEDE_ID
    });

    if (!health.ok) {
      throw new Error(
        (health.issues || []).join('; ') ||
        'El Health Check reportó una inconsistencia.'
      );
    }
  });

  var output = {
    ok: results.every(function(result) {
      return result.ok;
    }),
    results: results,
    executedAt: toIso_(now_()),
    schemaVersion: GMS.SCHEMA_VERSION,
    appVersion: GMS.APP_VERSION
  };

  console.log(
    'GMS_SELF_TEST_RESULT=' + JSON.stringify(output)
  );

  return output;
}


/**
 * Alias corto para que sea fácil localizar la prueba
 * en el selector de funciones del editor de Apps Script.
 */
function testGMS() {
  return runBackendSelfTests();
}
