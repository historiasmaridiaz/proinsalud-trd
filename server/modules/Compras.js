/**
 * GMS CONTROL v1.2.6-R2
 * Compras de inventario con presentaciones variables por compra.
 *
 * Principios:
 * - El producto define la unidad de control (L, ML, UNIDAD, etc.).
 * - Cada compra define cuántos envases se compran y cuánto contiene cada envase.
 * - GMS convierte automáticamente la presentación a la unidad de control del producto.
 * - Impuestos adicionales, envío y otros costos se distribuyen proporcionalmente.
 * - El costo que entra al Kardex es el costo real por unidad base, ya con costos adicionales.
 */

function purchaseSupplierMap_(rows) {
  var ids = unique_((rows || []).map(function(r) { return r.proveedor_id; }).filter(Boolean));
  var map = {};
  if (ids.length) {
    dbFindManyByIds_('PROVEEDORES', ids).forEach(function(row) {
      map[row.proveedor_id] = row;
    });
  }
  return map;
}

function purchaseAccountMap_(rows) {
  var ids = unique_((rows || []).map(function(r) { return r.cuenta_dinero_id; }).filter(Boolean));
  var map = {};
  if (ids.length) {
    dbFindManyByIds_('CUENTAS_DINERO', ids).forEach(function(row) {
      map[row.cuenta_dinero_id] = row;
    });
  }
  return map;
}

function listPurchases_(p, ctx) {
  var data = dbList_('COMPRAS', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: Object.assign({ sede_id: ctx.sedeId }, p.filters || {}),
    sortBy: 'fecha_compra',
    sortDir: 'desc'
  });

  var suppliers = purchaseSupplierMap_(data.items || []);
  var accounts = purchaseAccountMap_(data.items || []);

  data.items = (data.items || []).map(function(row) {
    return Object.assign({}, row, {
      proveedor_nombre: (suppliers[row.proveedor_id] || {}).nombre || row.proveedor_id || '—',
      cuenta_dinero_nombre: (accounts[row.cuenta_dinero_id] || {}).nombre || row.metodo_pago_codigo || '—'
    });
  });

  return data;
}

function getPurchase_(p, ctx) {
  requireFields_(p, ['compra_id']);
  var purchase = dbFindById_('COMPRAS', p.compra_id);
  if (!purchase || purchase.sede_id !== ctx.sedeId) {
    throw appError_('NOT_FOUND', 'PURCHASE_NOT_FOUND', 'Compra no encontrada.');
  }

  var supplier = purchase.proveedor_id ? dbFindById_('PROVEEDORES', purchase.proveedor_id) : null;
  var account = purchase.cuenta_dinero_id ? dbFindById_('CUENTAS_DINERO', purchase.cuenta_dinero_id) : null;
  // HISTORIAL: una compra anulada debe conservar todas sus líneas.
  // No filtramos por estado ACTIVO porque al anular una compra las líneas pasan
  // a ANULADO precisamente para dejar trazabilidad sin volver a ingresarlas al stock.
  var details = dbFilter_('COMPRA_DETALLE', function(row) {
    return row.compra_id === purchase.compra_id;
  });

  var productIds = unique_(details.map(function(row) { return row.producto_id; }).filter(Boolean));
  var productMap = {};
  dbFindManyByIds_('PRODUCTOS', productIds).forEach(function(row) {
    productMap[row.producto_id] = row;
  });

  details = details.map(function(row) {
    var product = productMap[row.producto_id] || {};
    return Object.assign({}, row, {
      producto_nombre: product.nombre || row.producto_id || 'Producto histórico',
      producto_sku: product.sku || '',
      producto_unidad_base: product.unidad_base || '',
      producto_estado: product.estado || 'HISTORICO'
    });
  });

  return {
    compra: Object.assign({}, purchase, {
      proveedor_nombre: supplier ? supplier.nombre : (purchase.proveedor_id || '—'),
      cuenta_dinero_nombre: account ? account.nombre : (purchase.metodo_pago_codigo || '—')
    }),
    items: details
  };
}

function purchaseNormalizeItems_(items) {
  if (!Array.isArray(items) || !items.length) {
    throw appError_('VALIDATION', 'PURCHASE_ITEMS_REQUIRED', 'Agrega al menos un producto a la compra.');
  }

  return items.map(function(item) {
    if (!item.producto_id) {
      throw appError_('VALIDATION', 'PURCHASE_PRODUCT_REQUIRED', 'Selecciona un producto.');
    }

    var product = dbFindById_('PRODUCTOS', item.producto_id);
    if (!product) {
      throw appError_('NOT_FOUND', 'PRODUCT_NOT_FOUND', 'Uno de los productos ya no existe.');
    }

    var packages = assertPositive_(item.cantidad_compra, 'cantidad_compra');
    var contentQty = assertPositive_(
      item.contenido_por_envase !== undefined && item.contenido_por_envase !== ''
        ? item.contenido_por_envase
        : (item.factor_conversion || 1),
      'contenido_por_envase'
    );

    var contentUnit = normalizeInventoryUnit_(
      item.contenido_unidad || product.unidad_base || 'UNIDAD'
    );
    var baseUnit = normalizeInventoryUnit_(product.unidad_base || 'UNIDAD');

    var basePerPackage = inventoryConvertQuantity_(contentQty, contentUnit, baseUnit);
    if (!(basePerPackage > 0)) {
      throw appError_('VALIDATION', 'PURCHASE_CONTENT_INVALID', 'El contenido por envase debe ser mayor que cero.');
    }

    var packageCost = Math.max(0, asNumber_(item.costo_unitario_compra, 0));
    var subtotal = money_(packages * packageCost);
    var presentationName = cleanText_(item.presentacion_nombre || item.unidad_compra) || 'Envase';

    return {
      producto_id: product.producto_id,
      cantidad_compra: packages,
      unidad_compra: presentationName,
      factor_conversion: basePerPackage,
      cantidad_base: packages * basePerPackage,
      costo_unitario_compra: packageCost,
      costo_unitario_base: 0,
      subtotal: subtotal,
      impuesto: 0,
      total: subtotal,
      presentacion_nombre: presentationName,
      contenido_por_envase: contentQty,
      contenido_unidad: contentUnit,
      envio_asignado: 0,
      otros_costos_asignados: 0
    };
  });
}

function purchaseExtraInput_(p, items) {
  var hasHeaderTax = p.impuesto_total !== undefined && p.impuesto_total !== '';
  var legacyTax = (items || []).reduce(function(total, item) {
    return total + Math.max(0, money_(item.impuesto || 0));
  }, 0);

  return {
    impuesto_total: Math.max(0, money_(hasHeaderTax ? p.impuesto_total : legacyTax)),
    envio_total: Math.max(0, money_(p.envio_total || 0)),
    otros_costos_total: Math.max(0, money_(p.otros_costos_total || 0))
  };
}

function purchaseAllocateAmount_(items, amount, fieldName) {
  amount = Math.max(0, money_(amount || 0));
  if (!items.length) return;

  var subtotal = items.reduce(function(total, item) {
    return total + Math.max(0, money_(item.subtotal));
  }, 0);
  var quantity = items.reduce(function(total, item) {
    return total + Math.max(0, asNumber_(item.cantidad_base, 0));
  }, 0);
  var allocated = 0;

  items.forEach(function(item, index) {
    var share;
    if (subtotal > 0) {
      share = Math.max(0, money_(item.subtotal)) / subtotal;
    } else if (quantity > 0) {
      share = Math.max(0, asNumber_(item.cantidad_base, 0)) / quantity;
    } else {
      share = 1 / items.length;
    }

    var remaining = Math.max(0, money_(amount - allocated));
    var value = index === items.length - 1
      ? remaining
      : Math.min(remaining, Math.max(0, money_(amount * share)));

    item[fieldName] = value;
    allocated = money_(allocated + value);
  });
}

function purchaseApplyAdditionalCosts_(items, p) {
  var extras = purchaseExtraInput_(p, p.items || []);

  purchaseAllocateAmount_(items, extras.impuesto_total, 'impuesto');
  purchaseAllocateAmount_(items, extras.envio_total, 'envio_asignado');
  purchaseAllocateAmount_(items, extras.otros_costos_total, 'otros_costos_asignados');

  items.forEach(function(item) {
    item.total = money_(
      money_(item.subtotal) +
      money_(item.impuesto) +
      money_(item.envio_asignado) +
      money_(item.otros_costos_asignados)
    );
    item.costo_unitario_base = asNumber_(item.cantidad_base, 0) > 0
      ? item.total / asNumber_(item.cantidad_base, 0)
      : 0;
  });

  return extras;
}


/**
 * Convierte fechas de calendario usando explícitamente America/Bogota.
 * Una cadena YYYY-MM-DD se guarda al mediodía local para preservar el día
 * sin importar la zona horaria del proyecto, del navegador o de Google Sheets.
 */
function purchaseDateColombia_(value) {
  if (value instanceof Date) return value;
  var text = String(value || '').trim();
  if (!text) return now_();

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return Utilities.parseDate(text + ' 12:00:00', 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) {
    return Utilities.parseDate(text.replace('T', ' ') + ':00', 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(text)) {
    return Utilities.parseDate(text.replace('T', ' '), 'America/Bogota', 'yyyy-MM-dd HH:mm:ss');
  }

  return assertDate_(value);
}

function purchaseHeaderPayload_(p, items, extras, ctx) {
  var account = resolveMoneyAccount_(p.cuenta_dinero_id, p.metodo_pago_codigo, ctx);
  var subtotal = items.reduce(function(total, item) {
    return total + money_(item.subtotal);
  }, 0);

  extras = extras || { impuesto_total: 0, envio_total: 0, otros_costos_total: 0 };
  var total = money_(
    subtotal +
    money_(extras.impuesto_total) +
    money_(extras.envio_total) +
    money_(extras.otros_costos_total)
  );

  return {
    proveedor_id: p.proveedor_id || '',
    fecha_compra: p.fecha_compra ? purchaseDateColombia_(p.fecha_compra) : now_(),
    subtotal: subtotal,
    impuesto_total: money_(extras.impuesto_total),
    total: total,
    metodo_pago_codigo: account.metodo_pago_codigo || financeMethodCode_(p.metodo_pago_codigo),
    cuenta_dinero_id: account.cuenta_dinero_id,
    comprobante_adjunto_id: p.comprobante_adjunto_id || '',
    observaciones: p.observaciones || '',
    envio_total: money_(extras.envio_total),
    otros_costos_total: money_(extras.otros_costos_total),
    numero_comprobante: cleanText_(p.numero_comprobante)
  };
}

function insertPurchaseDetails_(purchaseId, items, ctx) {
  return dbInsertMany_('COMPRA_DETALLE', items.map(function(item) {
    return Object.assign({
      compra_detalle_id: uuid_('CDT'),
      compra_id: purchaseId,
      inventario_mov_id: '',
      estado: 'ACTIVO'
    }, item);
  }), ctx);
}

function createPurchase_(p, ctx) {
  requireFields_(p, ['proveedor_id']);
  var items = purchaseNormalizeItems_(p.items);
  var extras = purchaseApplyAdditionalCosts_(items, p);
  var header = purchaseHeaderPayload_(p, items, extras, ctx);

  return transactional_('PURCHASE_CREATE', 'PURCHASES', ctx, 'COMPRA', '', function() {
    var purchase = dbInsert_('COMPRAS', Object.assign({
      compra_id: nextVisibleId_('COM'),
      numero_compra: '',
      sede_id: ctx.sedeId,
      estado: 'BORRADOR',
      request_id: ctx.requestId || ''
    }, header), ctx);

    purchase = dbUpdateById_(
      'COMPRAS',
      purchase.compra_id,
      { numero_compra: purchase.compra_id },
      ctx,
      purchase.version
    );

    insertPurchaseDetails_(purchase.compra_id, items, ctx);
    audit_('PURCHASES', 'CREATE', 'COMPRA', purchase.compra_id, 'Compra creada como borrador', null, purchase, ctx);
    cacheBump_('analytics');
    cacheBump_('finance');
    return purchase;
  });
}

function updatePurchase_(p, ctx) {
  requireFields_(p, ['compra_id']);
  var purchase = dbFindById_('COMPRAS', p.compra_id);
  if (!purchase || purchase.sede_id !== ctx.sedeId) {
    throw appError_('NOT_FOUND', 'PURCHASE_NOT_FOUND', 'Compra no encontrada.');
  }
  if (purchase.estado !== 'BORRADOR') {
    throw appError_('BUSINESS_RULE', 'PURCHASE_NOT_DRAFT', 'Solo puedes editar una compra en borrador.');
  }

  var items = purchaseNormalizeItems_(p.items);
  var extras = purchaseApplyAdditionalCosts_(items, p);
  var header = purchaseHeaderPayload_(p, items, extras, ctx);

  return transactional_('PURCHASE_UPDATE', 'PURCHASES', ctx, 'COMPRA', purchase.compra_id, function() {
    var updated = dbUpdateById_(
      'COMPRAS',
      purchase.compra_id,
      header,
      ctx,
      p.version || purchase.version
    );

    dbDeleteWhere_('COMPRA_DETALLE', function(row) {
      return row.compra_id === purchase.compra_id;
    });
    insertPurchaseDetails_(purchase.compra_id, items, ctx);

    audit_('PURCHASES', 'UPDATE', 'COMPRA', purchase.compra_id, 'Compra borrador actualizada', purchase, updated, ctx);
    cacheBump_('analytics');
    cacheBump_('finance');
    return updated;
  });
}

function confirmPurchase_(p, ctx) {
  requireFields_(p, ['compra_id']);
  var purchase = dbFindById_('COMPRAS', p.compra_id);
  if (!purchase || purchase.sede_id !== ctx.sedeId) {
    throw appError_('NOT_FOUND', 'PURCHASE_NOT_FOUND', 'Compra no encontrada.');
  }
  if (purchase.estado === 'CONFIRMADA') return purchase;
  if (purchase.estado !== 'BORRADOR') {
    throw appError_('BUSINESS_RULE', 'PURCHASE_CANNOT_CONFIRM', 'La compra no puede confirmarse en su estado actual.');
  }

  var details = dbFilter_('COMPRA_DETALLE', function(row) {
    return row.compra_id === purchase.compra_id && row.estado === 'ACTIVO';
  });
  if (!details.length) {
    throw appError_('VALIDATION', 'PURCHASE_ITEMS_REQUIRED', 'La compra no tiene productos.');
  }

  return transactional_('PURCHASE_CONFIRM', 'PURCHASES', ctx, 'COMPRA', purchase.compra_id, function() {
    details.forEach(function(detail) {
      var movement = inventoryMove_({
        producto_id: detail.producto_id,
        tipo_mov: 'COMPRA',
        referencia_tipo: 'COMPRA',
        referencia_id: purchase.compra_id,
        cantidad_entrada: asNumber_(detail.cantidad_base, 0),
        cantidad_salida: 0,
        costo_unitario: asNumber_(detail.costo_unitario_base, 0),
        motivo: 'Compra ' + (purchase.numero_compra || purchase.compra_id)
      }, ctx);

      dbUpdateById_(
        'COMPRA_DETALLE',
        detail.compra_detalle_id,
        { inventario_mov_id: movement.inventario_mov_id },
        ctx
      );
    });

    var current = dbFindById_('COMPRAS', purchase.compra_id);
    var updated = dbUpdateById_('COMPRAS', purchase.compra_id, {
      estado: 'CONFIRMADA',
      confirmada_at: now_(),
      confirmada_por: ctx.usuarioId
    }, ctx, current.version);

    audit_('PURCHASES', 'CONFIRM', 'COMPRA', purchase.compra_id, 'Compra confirmada e inventario actualizado', purchase, updated, ctx);
    cacheBump_('inventory');
    cacheBump_('analytics');
    cacheBump_('finance');
    cacheBump_('dashboard');
    return updated;
  });
}

function voidPurchase_(p, ctx) {
  requireFields_(p, ['compra_id', 'motivo']);
  var purchase = dbFindById_('COMPRAS', p.compra_id);
  if (!purchase || purchase.sede_id !== ctx.sedeId) {
    throw appError_('NOT_FOUND', 'PURCHASE_NOT_FOUND', 'Compra no encontrada.');
  }
  if (purchase.estado === 'ANULADA') return purchase;

  return transactional_('PURCHASE_VOID', 'PURCHASES', ctx, 'COMPRA', purchase.compra_id, function() {
    if (purchase.estado === 'CONFIRMADA') {
      var details = dbFilter_('COMPRA_DETALLE', function(row) {
        return row.compra_id === purchase.compra_id && row.estado === 'ACTIVO';
      });

      details.forEach(function(detail) {
        var qty = asNumber_(detail.cantidad_base, 0);
        var product = dbFindById_('PRODUCTOS', detail.producto_id);
        if (product && asNumber_(product.stock_actual_cache, 0) + 0.000001 < qty) {
          throw appError_(
            'BUSINESS_RULE',
            'PURCHASE_REVERSAL_STOCK_INSUFFICIENT',
            'No se puede anular la compra porque parte de ese inventario ya no está disponible. Corrige primero el inventario mediante conteo físico.'
          );
        }
      });

      details.forEach(function(detail) {
        var reversal = inventoryMove_({
          producto_id: detail.producto_id,
          tipo_mov: 'REVERSA_COMPRA',
          referencia_tipo: 'COMPRA',
          referencia_id: purchase.compra_id,
          cantidad_entrada: 0,
          cantidad_salida: asNumber_(detail.cantidad_base, 0),
          costo_unitario: asNumber_(detail.costo_unitario_base, 0),
          motivo: 'Anulación compra ' + (purchase.numero_compra || purchase.compra_id),
          reversa_mov_id: detail.inventario_mov_id || ''
        }, ctx);

        dbUpdateById_(
          'COMPRA_DETALLE',
          detail.compra_detalle_id,
          { estado: 'ANULADO', inventario_mov_id: reversal.inventario_mov_id },
          ctx
        );
      });
    } else {
      dbFilter_('COMPRA_DETALLE', function(row) {
        return row.compra_id === purchase.compra_id && row.estado === 'ACTIVO';
      }).forEach(function(detail) {
        dbUpdateById_('COMPRA_DETALLE', detail.compra_detalle_id, { estado: 'ANULADO' }, ctx);
      });
    }

    var current = dbFindById_('COMPRAS', purchase.compra_id);
    var updated = dbUpdateById_('COMPRAS', purchase.compra_id, {
      estado: 'ANULADA',
      anulada_at: now_(),
      anulada_por: ctx.usuarioId,
      observaciones: [purchase.observaciones || '', 'ANULACIÓN: ' + p.motivo].filter(Boolean).join(' | ')
    }, ctx, current.version);

    audit_('PURCHASES', 'VOID', 'COMPRA', purchase.compra_id, 'Compra anulada: ' + p.motivo, purchase, updated, ctx, 'WARN');
    cacheBump_('inventory');
    cacheBump_('analytics');
    cacheBump_('finance');
    cacheBump_('dashboard');
    return updated;
  });
}

function deletePurchaseError_(p, ctx) {
  requireFields_(p, ['compra_id']);
  requireAdminPermanentDeletion_(ctx);

  var purchase = dbFindById_('COMPRAS', p.compra_id);
  if (!purchase) return { deleted: true };

  // Solo un BORRADOR, que nunca afectó inventario ni finanzas, puede borrarse físicamente.
  // Una compra CONFIRMADA se anula; una compra ANULADA se conserva como historial permanente.
  if (purchase.estado !== 'BORRADOR') {
    throw appError_(
      'BUSINESS_RULE',
      'PURCHASE_HISTORY_IMMUTABLE',
      purchase.estado === 'CONFIRMADA'
        ? 'Una compra confirmada debe anularse para revertir inventario y finanzas. No se elimina del historial.'
        : 'Una compra anulada forma parte del historial y no puede eliminarse definitivamente.'
    );
  }

  dbDeleteWhere_('COMPRA_DETALLE', function(row) {
    return row.compra_id === purchase.compra_id;
  });
  dbDeleteById_('COMPRAS', purchase.compra_id);

  audit_('PURCHASES', 'DELETE_ERROR', 'COMPRA', purchase.compra_id, 'Compra creada por error eliminada definitivamente', purchase, null, ctx, 'WARN');
  cacheBump_('inventory');
  cacheBump_('analytics');
    cacheBump_('finance');
  return { deleted: true, compra_id: purchase.compra_id };
}
