/**
 * GMS CONTROL v1.2.6
 * Unidades de inventario y presentación simplificada.
 * La existencia se guarda siempre en la unidad base del producto, mientras
 * que el usuario puede registrar presentaciones y conteos en unidades compatibles.
 */
function inventoryUnitCatalog_() {
  return {
    L: { code: 'L', label: 'Litros', dimension: 'VOLUMEN', base: 'L', factor: 1 },
    ML: { code: 'ML', label: 'Mililitros', dimension: 'VOLUMEN', base: 'L', factor: 0.001 },
    GAL_US: { code: 'GAL_US', label: 'Galón US', dimension: 'VOLUMEN', base: 'L', factor: 3.785411784 },
    GAL_IMP: { code: 'GAL_IMP', label: 'Galón imperial', dimension: 'VOLUMEN', base: 'L', factor: 4.54609 },
    OZ_FL: { code: 'OZ_FL', label: 'Onza líquida', dimension: 'VOLUMEN', base: 'L', factor: 0.0295735295625 },

    KG: { code: 'KG', label: 'Kilogramos', dimension: 'MASA', base: 'KG', factor: 1 },
    G: { code: 'G', label: 'Gramos', dimension: 'MASA', base: 'KG', factor: 0.001 },
    MG: { code: 'MG', label: 'Miligramos', dimension: 'MASA', base: 'KG', factor: 0.000001 },

    M: { code: 'M', label: 'Metros', dimension: 'LONGITUD', base: 'M', factor: 1 },
    CM: { code: 'CM', label: 'Centímetros', dimension: 'LONGITUD', base: 'M', factor: 0.01 },
    MM: { code: 'MM', label: 'Milímetros', dimension: 'LONGITUD', base: 'M', factor: 0.001 },

    UNIDAD: { code: 'UNIDAD', label: 'Unidades', dimension: 'UNIDAD', base: 'UNIDAD', factor: 1 },
    APLICACION: { code: 'APLICACION', label: 'Aplicaciones', dimension: 'APLICACION', base: 'APLICACION', factor: 1 },
    DOSIS: { code: 'DOSIS', label: 'Dosis', dimension: 'DOSIS', base: 'DOSIS', factor: 1 },
    PAR: { code: 'PAR', label: 'Pares', dimension: 'PAR', base: 'PAR', factor: 1 },
    PAQUETE: { code: 'PAQUETE', label: 'Paquetes', dimension: 'PAQUETE', base: 'PAQUETE', factor: 1 },
    CAJA: { code: 'CAJA', label: 'Cajas', dimension: 'CAJA', base: 'CAJA', factor: 1 },
    ROLLO: { code: 'ROLLO', label: 'Rollos', dimension: 'ROLLO', base: 'ROLLO', factor: 1 }
  };
}

function normalizeInventoryUnit_(value) {
  var raw = normalizeSearch_(value || '')
    .replace(/[.]/g, '')
    .replace(/\s+/g, '_');

  var aliases = {
    LITRO: 'L', LITROS: 'L', LT: 'L', LTS: 'L',
    MILILITRO: 'ML', MILILITROS: 'ML', CC: 'ML',
    GALON: 'GAL_US', GALONES: 'GAL_US', GALON_US: 'GAL_US',
    GALON_IMPERIAL: 'GAL_IMP',
    ONZA_LIQUIDA: 'OZ_FL', ONZAS_LIQUIDAS: 'OZ_FL',
    KILO: 'KG', KILOS: 'KG', KILOGRAMO: 'KG', KILOGRAMOS: 'KG',
    GRAMO: 'G', GRAMOS: 'G',
    MILIGRAMO: 'MG', MILIGRAMOS: 'MG',
    METRO: 'M', METROS: 'M',
    CENTIMETRO: 'CM', CENTIMETROS: 'CM',
    MILIMETRO: 'MM', MILIMETROS: 'MM',
    UN: 'UNIDAD', UND: 'UNIDAD', UNDAD: 'UNIDAD', UNIDADES: 'UNIDAD',
    APLICACION: 'APLICACION', APLICACIONES: 'APLICACION', APLIC: 'APLICACION',
    DOSIS: 'DOSIS',
    PARES: 'PAR',
    PACK: 'PAQUETE', PAQUETES: 'PAQUETE',
    CAJAS: 'CAJA',
    ROLLOS: 'ROLLO'
  };

  return aliases[raw] || raw;
}

function inventoryUnitInfo_(value) {
  var code = normalizeInventoryUnit_(value);
  return inventoryUnitCatalog_()[code] || null;
}

function inventoryConvertQuantity_(quantity, fromUnit, toUnit) {
  var qty = asNumber_(quantity, NaN);
  if (!isFinite(qty)) {
    throw appError_('VALIDATION', 'INVALID_INVENTORY_QUANTITY', 'La cantidad ingresada no es válida.');
  }

  var fromCode = normalizeInventoryUnit_(fromUnit);
  var toCode = normalizeInventoryUnit_(toUnit);
  if (fromCode === toCode) return qty;

  var from = inventoryUnitInfo_(fromCode);
  var to = inventoryUnitInfo_(toCode);

  if (!from || !to) {
    throw appError_(
      'VALIDATION',
      'INVENTORY_UNIT_NOT_COMPATIBLE',
      'La unidad seleccionada no es compatible con la unidad configurada para este producto.'
    );
  }

  if (from.dimension !== to.dimension) {
    throw appError_(
      'VALIDATION',
      'INVENTORY_UNIT_NOT_COMPATIBLE',
      'No se puede convertir ' + from.label + ' a ' + to.label + '.'
    );
  }

  return qty * from.factor / to.factor;
}

function inventoryPresentationData_(payload, existing) {
  payload = payload || {};
  existing = existing || {};

  var presentationUnit = normalizeInventoryUnit_(
    payload.presentacion_unidad ||
    existing.presentacion_unidad ||
    existing.unidad_base ||
    'UNIDAD'
  );

  var presentationQty = asNumber_(
    payload.presentacion_cantidad,
    asNumber_(existing.presentacion_cantidad, 0)
  );

  if (!(presentationQty > 0)) {
    var currentFactor = asNumber_(existing.factor_conversion, 1);
    presentationQty = currentFactor > 0 ? currentFactor : 1;
  }

  var unitInfo = inventoryUnitInfo_(presentationUnit);
  var baseUnit = existing.unidad_base || (unitInfo ? unitInfo.base : presentationUnit);
  var factor = inventoryConvertQuantity_(presentationQty, presentationUnit, baseUnit);

  if (!(factor > 0)) {
    throw appError_(
      'VALIDATION',
      'INVALID_PRESENTATION',
      'La cantidad de la presentación debe ser mayor que cero.'
    );
  }

  var presentationCost = Math.max(
    0,
    asNumber_(
      payload.costo_presentacion_referencia,
      asNumber_(existing.costo_presentacion_referencia, 0)
    )
  );

  var unitCost = presentationCost > 0
    ? presentationCost / factor
    : Math.max(0, asNumber_(existing.ultimo_costo, 0));

  return {
    presentacion_cantidad: presentationQty,
    presentacion_unidad: presentationUnit,
    costo_presentacion_referencia: presentationCost,
    unidad_base: baseUnit,
    unidad_compra: 'Presentación ' + presentationQty + ' ' + presentationUnit,
    factor_conversion: factor,
    costo_unitario_base: unitCost
  };
}

function generateProductSku_(name) {
  var stem = normalizeSearch_(name || 'PRODUCTO')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'PRODUCTO';

  var candidate = stem;
  var n = 1;
  while (dbFindOne_('PRODUCTOS', function(row) {
    return String(row.sku || '').toUpperCase() === candidate;
  })) {
    n += 1;
    candidate = stem + '-' + String(n).padStart(2, '0');
  }
  return candidate;
}

function inventoryProductHasHistory_(productId) {
  var movements = dbFilter_('INVENTARIO_MOV', function(row) {
    return row.producto_id === productId &&
      row.estado === 'CONFIRMADO' &&
      String(row.tipo_mov || '').toUpperCase() !== 'SALDO_INICIAL';
  });

  var counts = dbFilter_('INVENTARIO_CONTEOS', function(row) {
    return row.producto_id === productId;
  });

  var purchaseLines = dbFilter_('COMPRA_DETALLE', function(row) {
    return row.producto_id === productId;
  });

  var orderInputs = dbFilter_('ORDEN_INSUMOS', function(row) {
    return row.producto_id === productId;
  });

  return {
    hasHistory: !!(movements.length || counts.length || purchaseLines.length || orderInputs.length),
    movements: movements.length,
    counts: counts.length,
    purchaseLines: purchaseLines.length,
    orderInputs: orderInputs.length
  };
}

function inventoryCountEndDate_(value) {
  if (!value) return now_();

  var selected = assertDate_(value);
  var todayKey = dateKey_(now_());
  var selectedKey = dateKey_(selected);

  if (selectedKey > todayKey) {
    throw appError_(
      'VALIDATION',
      'INVENTORY_COUNT_FUTURE_DATE',
      'La fecha del conteo no puede estar en el futuro.'
    );
  }

  return selectedKey === todayKey ? now_() : endOfDay_(selected);
}

function listInventory_(p) {
  var out = dbList_('PRODUCTOS', {
    page: p.page,
    pageSize: p.pageSize,
    search: p.search,
    filters: Object.assign({ estado: 'ACTIVO' }, p.filters || {}),
    sortBy: p.sortBy || 'nombre',
    sortDir: p.sortDir || 'asc'
  });

  var productIds = (out.items || []).map(function(row) {
    return row.producto_id;
  });

  if (!productIds.length) {
    return out;
  }

  var links = dbRowsByFieldValues_(
    'SERVICIO_INSUMOS',
    'producto_id',
    productIds
  ).filter(function(row) {
    return asBool_(row.activo);
  });

  var serviceIds = unique_(links.map(function(row) {
    return row.servicio_id;
  }).filter(Boolean));
  var serviceMap = {};

  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    serviceMap[row.servicio_id] = row;
  });

  var byProduct = {};
  links.forEach(function(row) {
    if (!byProduct[row.producto_id]) {
      byProduct[row.producto_id] = [];
    }
    byProduct[row.producto_id].push({
      servicio_id: row.servicio_id,
      nombre: (serviceMap[row.servicio_id] || {}).nombre || row.servicio_id,
      peso_consumo: Math.max(0.0001, asNumber_(row.peso_consumo, 1))
    });
  });

  out.items = (out.items || []).map(function(row) {
    return Object.assign({}, row, {
      servicios_vinculados: byProduct[row.producto_id] || []
    });
  });

  return out;
}

function listInventoryMovements_(p) {
  return dbList_('INVENTARIO_MOV', {
    page: p.page,
    pageSize: p.pageSize,
    filters: p.filters || {
    },
    sortBy: 'fecha_mov',
    sortDir: 'desc'
  });
}

function productServiceLinks_(productId) {
  return dbFilter_('SERVICIO_INSUMOS', function(row) {
    return row.producto_id === productId && asBool_(row.activo);
  });
}

function getProduct_(p) {
  requireFields_(p, ['producto_id']);
  var product = dbFindById_('PRODUCTOS', p.producto_id);
  if (!product) {
    throw appError_('NOT_FOUND', 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
  }

  var links = productServiceLinks_(product.producto_id);
  var serviceIds = links.map(function(row) {
    return row.servicio_id;
  });
  var serviceMap = {};
  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    serviceMap[row.servicio_id] = row;
  });

  return {
    producto: product,
    servicios_vinculados: links.map(function(row) {
      return {
        servicio_id: row.servicio_id,
        nombre: (serviceMap[row.servicio_id] || {}).nombre || row.servicio_id,
        peso_consumo: Math.max(0.0001, asNumber_(row.peso_consumo, 1))
      };
    })
  };
}

function setProductServiceLinks_(productId, serviceIds, ctx) {
  var product = dbFindById_('PRODUCTOS', productId);
  if (!product) {
    throw appError_('NOT_FOUND', 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
  }

  var wanted = unique_((serviceIds || []).filter(Boolean));
  var existing = productServiceLinks_(productId);

  existing.forEach(function(row) {
    dbUpdateById_(
      'SERVICIO_INSUMOS',
      row.servicio_insumo_id,
      { activo: false },
      ctx,
      row.version
    );
  });

  var rows = wanted.map(function(serviceId) {
    var service = dbFindById_('SERVICIOS', serviceId);
    if (!service || service.estado !== 'ACTIVO') {
      throw appError_(
        'VALIDATION',
        'SERVICE_INVALID_FOR_PRODUCT',
        'Uno de los servicios relacionados con el producto no es válido.'
      );
    }

    return {
      servicio_insumo_id: uuid_('SIN'),
      servicio_id: serviceId,
      producto_id: productId,
      categoria_cilindrada_id: '',
      cantidad_estandar: 0,
      unidad: product.unidad_base || '',
      factor_merma_pct: 0,
      descontar_automatico: false,
      activo: true,
      peso_consumo: 1
    };
  });

  if (rows.length) {
    dbInsertMany_('SERVICIO_INSUMOS', rows, ctx);
  }

  return rows;
}

function createProduct_(p, ctx) {
  requireFields_(p, ['nombre', 'unidad_base']);

  var sku = cleanText_(p.sku) || generateProductSku_(p.nombre);
  if (dbFindOne_('PRODUCTOS', function(x) {
    return String(x.sku || '').toUpperCase() === String(sku).toUpperCase();
  })) {
    throw appError_('CONFLICT', 'PRODUCT_DUPLICATE_SKU', 'Ya existe un producto con ese SKU.');
  }

  var unitCode = normalizeInventoryUnit_(p.unidad_base);
  if (!inventoryUnitInfo_(unitCode)) {
    throw appError_('VALIDATION', 'INVALID_INVENTORY_UNIT', 'Selecciona una unidad de control válida para el producto.');
  }

  var serviceIds = p.servicios_vinculados || [];
  var baseType = String(p.base_consumo_tipo || 'TODAS_MOTOS').toUpperCase();
  if (baseType === 'SERVICIO') baseType = 'SERVICIOS_VINCULADOS';
  if (['TODAS_MOTOS', 'SERVICIOS_VINCULADOS', 'MANUAL', 'SIN_PROMEDIO'].indexOf(baseType) < 0) {
    baseType = 'TODAS_MOTOS';
  }

  var usageType = String(cleanText_(p.tipo) || 'INSUMO_SERVICIO').toUpperCase();
  if (usageType === 'SOLO_EXISTENCIA' || usageType === 'VENTA') baseType = 'SIN_PROMEDIO';

  var payload = {
    producto_id: uuid_('PRD'),
    sku: sku,
    nombre: cleanText_(p.nombre),
    categoria: cleanText_(p.categoria) || 'Insumo',
    tipo: usageType,
    unidad_base: unitCode,
    unidad_compra: '',
    factor_conversion: 1,
    stock_actual_cache: 0,
    stock_min: Math.max(0, asNumber_(p.stock_min, 0)),
    stock_max: 0,
    costo_promedio_cache: 0,
    ultimo_costo: 0,
    proveedor_principal_id: p.proveedor_principal_id || '',
    ubicacion: '',
    controla_stock: true,
    permite_consumo_servicio: baseType !== 'SIN_PROMEDIO',
    estado: 'ACTIVO',
    base_consumo_tipo: baseType,
    base_consumo_servicio_id: '',
    promedio_consumo_cache: 0,
    rendimiento_estimado_cache: 0,
    costo_consumo_promedio_cache: 0,
    ultimo_conteo_at: '',
    descripcion: cleanText_(p.descripcion),
    presentacion_cantidad: '',
    presentacion_unidad: '',
    costo_presentacion_referencia: 0,
    marca_referencia: cleanText_(p.marca_referencia),
    precio_venta: Math.max(0, money_(p.precio_venta || 0)),
    venta_publico: false,
    stock_venta_asignado: 0,
    cantidad_base_por_unidad_venta: 1
  };

  var created = dbInsert_('PRODUCTOS', payload, ctx);

  if (serviceIds.length) {
    setProductServiceLinks_(created.producto_id, serviceIds, ctx);
  }

  var initialQty = Math.max(0, asNumber_(p.stock_inicial_cantidad, 0));
  if (initialQty > 0) {
    var initialUnit = p.stock_inicial_unidad || created.unidad_base;
    var initialBase = inventoryConvertQuantity_(initialQty, initialUnit, created.unidad_base);
    inventoryMove_({
      producto_id: created.producto_id,
      tipo_mov: 'SALDO_INICIAL',
      referencia_tipo: 'PRODUCTO_ALTA',
      referencia_id: created.producto_id,
      cantidad_entrada: initialBase,
      cantidad_salida: 0,
      costo_unitario: Math.max(0, asNumber_(p.stock_inicial_costo_unitario, 0)),
      motivo: 'Existencia inicial registrada al crear el producto'
    }, ctx);
  }

  audit_('INVENTORY', 'CREATE', 'PRODUCTO', created.producto_id, 'Producto creado', null, created, ctx);
  cacheBump_('inventory');
  cacheBump_('dashboard');
  cacheBump_('analytics');
  return getProduct_({ producto_id: created.producto_id });
}

function updateProduct_(p, ctx) {
  requireFields_(p, ['producto_id']);
  var before = dbFindById_('PRODUCTOS', p.producto_id);
  if (!before) {
    throw appError_('NOT_FOUND', 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
  }

  var serviceIds = p.servicios_vinculados;
  var baseType = String(p.base_consumo_tipo || before.base_consumo_tipo || 'TODAS_MOTOS').toUpperCase();
  if (baseType === 'SERVICIO') baseType = 'SERVICIOS_VINCULADOS';
  if (['TODAS_MOTOS', 'SERVICIOS_VINCULADOS', 'MANUAL', 'SIN_PROMEDIO'].indexOf(baseType) < 0) {
    baseType = before.base_consumo_tipo || 'TODAS_MOTOS';
  }

  var usageType = p.tipo !== undefined ? String(cleanText_(p.tipo) || 'INSUMO_SERVICIO').toUpperCase() : before.tipo;
  if (usageType === 'SOLO_EXISTENCIA' || usageType === 'VENTA') baseType = 'SIN_PROMEDIO';

  var nextUnit = before.unidad_base || 'UNIDAD';
  if (p.unidad_base !== undefined && p.unidad_base !== '') {
    nextUnit = normalizeInventoryUnit_(p.unidad_base);
    if (!inventoryUnitInfo_(nextUnit)) {
      throw appError_('VALIDATION', 'INVALID_INVENTORY_UNIT', 'Selecciona una unidad de control válida para el producto.');
    }
    if (normalizeInventoryUnit_(before.unidad_base) !== nextUnit) {
      var history = inventoryProductHasHistory_(before.producto_id);
      if (history.hasHistory) {
        throw appError_(
          'BUSINESS_RULE',
          'PRODUCT_UNIT_LOCKED',
          'La unidad de control no puede cambiarse porque el producto ya tiene compras, movimientos o conteos. Si se creó con una unidad incorrecta y aún es un registro de prueba, elimínalo y créalo nuevamente.'
        );
      }
    }
  }

  var requestedSaleAllocation = p.stock_venta_asignado !== undefined
    ? Math.max(0, asNumber_(p.stock_venta_asignado, 0))
    : Math.max(0, asNumber_(before.stock_venta_asignado, 0));
  var totalStock = Math.max(0, asNumber_(before.stock_actual_cache, 0));
  if (requestedSaleAllocation > totalStock + 0.000001) {
    throw appError_(
      'VALIDATION',
      'RETAIL_ALLOCATION_EXCEEDS_STOCK',
      'La cantidad destinada a venta no puede superar el stock total registrado (' + totalStock + ' ' + (before.unidad_base || '') + ').'
    );
  }

  var saleBasePerUnit = p.cantidad_base_por_unidad_venta !== undefined
    ? Math.max(0.000001, asNumber_(p.cantidad_base_por_unidad_venta, 1))
    : Math.max(0.000001, asNumber_(before.cantidad_base_por_unidad_venta, 1));

  var patch = {
    nombre: p.nombre !== undefined ? cleanText_(p.nombre) : before.nombre,
    categoria: p.categoria !== undefined ? cleanText_(p.categoria) : before.categoria,
    tipo: usageType,
    unidad_base: nextUnit,
    stock_min: p.stock_min !== undefined ? Math.max(0, asNumber_(p.stock_min, 0)) : before.stock_min,
    proveedor_principal_id: p.proveedor_principal_id !== undefined ? (p.proveedor_principal_id || '') : before.proveedor_principal_id,
    controla_stock: true,
    permite_consumo_servicio: baseType !== 'SIN_PROMEDIO',
    base_consumo_tipo: baseType,
    base_consumo_servicio_id: '',
    estado: p.estado || before.estado || 'ACTIVO',
    descripcion: p.descripcion !== undefined ? cleanText_(p.descripcion) : before.descripcion,
    marca_referencia: p.marca_referencia !== undefined ? cleanText_(p.marca_referencia) : before.marca_referencia,
    precio_venta: p.precio_venta !== undefined ? Math.max(0, money_(p.precio_venta || 0)) : Math.max(0, money_(before.precio_venta || 0)),
    stock_venta_asignado: requestedSaleAllocation,
    cantidad_base_por_unidad_venta: saleBasePerUnit,
    venta_publico: p.venta_publico !== undefined
      ? (asBool_(p.venta_publico)
          && Math.max(0, money_(p.precio_venta !== undefined ? p.precio_venta : before.precio_venta || 0)) > 0
          && requestedSaleAllocation > 0)
      : (asBool_(before.venta_publico) && requestedSaleAllocation > 0)
  };

  var updated = dbUpdateById_('PRODUCTOS', before.producto_id, patch, ctx, p.version);

  if (Array.isArray(serviceIds)) {
    setProductServiceLinks_(updated.producto_id, serviceIds, ctx);
  }

  audit_('INVENTORY', 'UPDATE', 'PRODUCTO', before.producto_id, 'Producto actualizado', before, updated, ctx);
  cacheBump_('inventory');
  cacheBump_('dashboard');
  cacheBump_('analytics');
  return getProduct_({ producto_id: updated.producto_id });
}


function inventoryMove_(p, ctx) {
  requireFields_(p, ['producto_id', 'tipo_mov']);

  var prod = dbFindById_('PRODUCTOS', p.producto_id);
  if (!prod) {
    throw appError_('NOT_FOUND', 'PRODUCT_NOT_FOUND', 'Producto no encontrado.');
  }

  var ent = asNumber_(p.cantidad_entrada, 0);
  var sal = asNumber_(p.cantidad_salida, 0);

  if (ent < 0 || sal < 0 || (!ent && !sal) || (ent && sal)) {
    throw appError_('VALIDATION', 'INVALID_STOCK_MOVEMENT', 'Movimiento de inventario inválido.');
  }

  var current = asNumber_(prod.stock_actual_cache, 0);
  var next = current + ent - sal;
  var allowNeg = asBool_(
    getConfig_('INVENTARIO', 'permitir_stock_negativo', ctx.sedeId, false)
  );

  if (next < -0.000001 && !allowNeg) {
    throw appError_('BUSINESS_RULE', 'STOCK_INSUFFICIENT', 'Stock insuficiente.');
  }
  if (Math.abs(next) < 0.000001) next = 0;

  var cost = asNumber_(p.costo_unitario, prod.costo_promedio_cache || 0);
  var avg = asNumber_(prod.costo_promedio_cache, 0);

  if (ent > 0) {
    var oldValue = current * avg;
    var newValue = ent * cost;
    avg = next > 0 ? (oldValue + newValue) / next : cost;
  } else if (sal > 0 && String(p.tipo_mov || '').toUpperCase() === 'REVERSA_COMPRA') {
    // Una reversa de compra debe deshacer también el valor que había entrado.
    // Las salidas normales (consumo/conteo) mantienen el costo promedio vigente.
    var remainingValue = (current * avg) - (sal * cost);
    avg = next > 0 ? Math.max(0, remainingValue / next) : 0;
  }

  var movementDate = p.fecha_mov
    ? (p.fecha_mov instanceof Date ? p.fecha_mov : assertDate_(p.fecha_mov))
    : now_();

  var movement = dbInsert_('INVENTARIO_MOV', {
    inventario_mov_id: uuid_('IMV'),
    sede_id: ctx.sedeId,
    producto_id: prod.producto_id,
    tipo_mov: p.tipo_mov,
    referencia_tipo: p.referencia_tipo || '',
    referencia_id: p.referencia_id || '',
    cantidad_entrada: ent,
    cantidad_salida: sal,
    costo_unitario: cost,
    valor_mov: (ent || sal) * cost,
    stock_resultante: next,
    costo_promedio_resultante: avg,
    motivo: p.motivo || '',
    usuario_id: ctx.usuarioId,
    fecha_mov: movementDate,
    request_id: ctx.requestId || '',
    reversa_mov_id: p.reversa_mov_id || '',
    estado: 'CONFIRMADO'
  }, ctx);

  var saleAllocation = Math.max(0, asNumber_(prod.stock_venta_asignado, 0));
  if (next >= 0 && saleAllocation > next) saleAllocation = next;

  dbUpdateById_('PRODUCTOS', prod.producto_id, {
    stock_actual_cache: next,
    costo_promedio_cache: avg,
    ultimo_costo: ent > 0 && cost > 0 ? cost : prod.ultimo_costo,
    stock_venta_asignado: saleAllocation
  }, ctx, prod.version);

  if (next <= asNumber_(prod.stock_min, 0)) {
    createNotificationUnique_({
      sede_id: ctx.sedeId,
      tipo: 'STOCK_BAJO',
      prioridad: 'MEDIA',
      titulo: 'Stock bajo',
      mensaje: prod.nombre + ' llegó a ' + next + ' ' + (prod.unidad_base || ''),
      entidad_tipo: 'PRODUCTO',
      entidad_id: prod.producto_id,
      canal: 'IN_APP'
    }, ctx);
  }

  cacheBump_('inventory');
  return movement;
}

function adjustInventory_(p, ctx) {
  requireFields_(p, ['producto_id', 'cantidad', 'motivo']);
  var qty = asNumber_(p.cantidad, 0);
  if (qty === 0) throw appError_('VALIDATION', 'INVALID_STOCK_ADJUSTMENT', 'La cantidad de ajuste no puede ser cero.');
  return transactional_('STOCK_ADJUST', 'INVENTORY', ctx, 'PRODUCTO', p.producto_id, function() {
    var m = inventoryMove_({
      producto_id: p.producto_id,
      tipo_mov: 'AJUSTE',
      cantidad_entrada: qty > 0 ? qty : 0,
      cantidad_salida: qty < 0 ? -qty : 0,
      costo_unitario: p.costo_unitario,
      motivo: p.motivo,
      referencia_tipo: 'AJUSTE',
      referencia_id: ''
    }, ctx);
    audit_('INVENTORY', 'STOCK_ADJUST', 'PRODUCTO', p.producto_id, 'Ajuste de inventario ' + qty, null, m, ctx, 'WARN');
    dispatchDomainEvent_('STOCK_ADJUSTED', m, ctx);
    return m;
  });
}

function consumeOrderInventory_(orderId, ctx) {
  var mode = String(
    getConfig_(
      'INVENTARIO',
      'modo_consumo',
      ctx && ctx.sedeId,
      'CONTEO_PROMEDIO'
    ) || 'CONTEO_PROMEDIO'
  ).toUpperCase();

  // En GMS CONTROL v1.1.0 el modo normal es CONTEO_PROMEDIO.
  // No descontamos ml/litros por cada moto: las compras aumentan stock y
  // los conteos físicos periódicos calculan el consumo real del período.
  if (mode !== 'POR_ORDEN') {
    return [];
  }

  var inputs = dbFilter_('ORDEN_INSUMOS', function(x) {
    return x.orden_id === orderId && x.estado === 'PENDIENTE';
  });

  return transactional_(
    'ORDER_CONSUME',
    'INVENTORY',
    ctx,
    'ORDEN',
    orderId,
    function() {
      return inputs.map(function(x) {
        var qty = x.cantidad_real !== ''
          ? asNumber_(x.cantidad_real)
          : asNumber_(x.cantidad_estandar);

        var m = inventoryMove_(
          {
            producto_id: x.producto_id,
            tipo_mov: 'CONSUMO',
            cantidad_salida: qty,
            costo_unitario: x.costo_unitario,
            referencia_tipo: 'ORDEN',
            referencia_id: orderId,
            motivo: 'Consumo servicio'
          },
          ctx
        );

        dbUpdateById_(
          'ORDEN_INSUMOS',
          x.orden_insumo_id,
          {
            cantidad_real: qty,
            confirmado_por: ctx.usuarioId,
            confirmado_at: now_(),
            inventario_mov_id: m.inventario_mov_id,
            estado: 'CONFIRMADO'
          },
          ctx
        );

        return m;
      });
    }
  );
}

function reconcileInventory_(ctx) {
  dbReadAll_('PRODUCTOS').forEach(function(p) {
    var mov = dbFilter_('INVENTARIO_MOV', function(m) {
      return m.producto_id === p.producto_id && m.estado === 'CONFIRMADO';
    }), stock = mov.reduce(function(a, m) {
      return a + asNumber_(m.cantidad_entrada) - asNumber_(m.cantidad_salida);
    }, 0);
    if (Math.abs(stock - asNumber_(p.stock_actual_cache, 0)) > 0.000001) dbUpdateById_('PRODUCTOS', p.producto_id, {
      stock_actual_cache: stock
    }, ctx, p.version);
  });
  return true;
}


/**
 * Devuelve el historial de conteos físicos de inventario.
 */
function listInventoryCounts_(p, ctx) {
  var filters = Object.assign(
    { sede_id: ctx.sedeId },
    p.filters || {}
  );

  return dbList_('INVENTARIO_CONTEOS', {
    page: p.page,
    pageSize: p.pageSize,
    filters: filters,
    sortBy: 'periodo_hasta',
    sortDir: 'desc'
  });
}

function inventoryPeriodStart_(product) {
  var counts = dbFilter_('INVENTARIO_CONTEOS', function(row) {
    return row.producto_id === product.producto_id;
  }).sort(function(a, b) {
    return new Date(b.periodo_hasta || b.created_at || 0) -
      new Date(a.periodo_hasta || a.created_at || 0);
  });

  if (counts.length) {
    return new Date(counts[0].periodo_hasta || counts[0].created_at);
  }

  var movements = dbFilter_('INVENTARIO_MOV', function(row) {
    return row.producto_id === product.producto_id &&
      row.estado === 'CONFIRMADO';
  }).sort(function(a, b) {
    return new Date(a.fecha_mov || a.created_at || 0) -
      new Date(b.fecha_mov || b.created_at || 0);
  });

  if (movements.length) {
    return new Date(movements[0].fecha_mov || movements[0].created_at);
  }

  return new Date(product.created_at || now_());
}


function inventorySalesContext_(start, end, sedeId) {
  /*
   * El consumo físico depende de motos realmente terminadas, no de si fueron
   * cobradas. Por eso la base se toma de ORDENES.completed_at.
   * Se conserva el nombre histórico de la función para compatibilidad.
   */
  var startMs = new Date(start).getTime();
  var endMs = new Date(end).getTime();
  var orders = dbReadAll_('ORDENES').filter(function(row) {
    if (row.sede_id !== (sedeId || GMS.DEFAULT_SEDE_ID)) return false;
    if (String(row.estado_orden || '').toUpperCase() === 'CANCELADA') return false;

    var completed = row.completed_at || row.delivered_at || '';
    if (!completed) return false;

    var ms = new Date(completed).getTime();
    return isFinite(ms) && ms >= startMs && ms <= endMs;
  });

  var orderIds = unique_(orders.map(function(row) {
    return row.orden_id;
  }).filter(Boolean));

  var lines = orderIds.length
    ? dbRowsByFieldValues_('ORDEN_DETALLE', 'orden_id', orderIds).filter(function(row) {
        return row.estado === 'ACTIVO';
      })
    : [];

  return {
    orders: orders,
    orderIds: orderIds,
    lines: lines
  };
}

function inventoryLinkedServiceContext_(product, start, end, sedeId) {
  var salesContext = inventorySalesContext_(start, end, sedeId);
  var links = productServiceLinks_(product.producto_id);
  var linkedMap = {};

  links.forEach(function(row) {
    linkedMap[row.servicio_id] = {
      servicio_id: row.servicio_id,
      peso: Math.max(0.0001, asNumber_(row.peso_consumo, 1))
    };
  });

  var serviceIds = Object.keys(linkedMap);
  var serviceMap = {};
  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    serviceMap[row.servicio_id] = row;
  });

  var agg = {};
  salesContext.lines.forEach(function(line) {
    var link = linkedMap[line.servicio_id];
    if (!link) return;

    if (!agg[line.servicio_id]) {
      agg[line.servicio_id] = {
        servicio_id: line.servicio_id,
        servicio: (serviceMap[line.servicio_id] || {}).nombre || line.descripcion_snapshot || line.servicio_id,
        cantidad: 0,
        peso: link.peso,
        unidades_ponderadas: 0,
        ventas: 0
      };
    }

    var qty = Math.max(1, asNumber_(line.cantidad, 1));
    agg[line.servicio_id].cantidad += qty;
    agg[line.servicio_id].unidades_ponderadas += qty * link.peso;
    agg[line.servicio_id].ventas += money_(line.total_linea);
  });

  var services = Object.keys(agg).map(function(key) {
    return agg[key];
  });

  return {
    baseUnits: services.reduce(function(total, row) {
      return total + row.unidades_ponderadas;
    }, 0),
    ventas: services.reduce(function(total, row) {
      return total + row.ventas;
    }, 0),
    services: services
  };
}

function inventoryAllMotosContext_(product, start, end, sedeId) {
  var salesContext = inventorySalesContext_(start, end, sedeId);
  var serviceIds = unique_(salesContext.lines.map(function(line) {
    return line.servicio_id;
  }).filter(Boolean));
  var serviceMap = {};
  dbFindManyByIds_('SERVICIOS', serviceIds).forEach(function(row) {
    serviceMap[row.servicio_id] = row;
  });

  var byOrder = {};
  salesContext.lines.forEach(function(line) {
    if (!byOrder[line.orden_id]) byOrder[line.orden_id] = [];
    byOrder[line.orden_id].push(line);
  });

  var agg = {};
  salesContext.orderIds.forEach(function(orderId) {
    var lines = byOrder[orderId] || [];
    var main = lines.filter(function(line) {
      return String(line.tipo_item || '').toUpperCase() === 'SERVICIO';
    });
    var chosen = main.length ? main : lines.slice(0, 1);

    chosen.forEach(function(line) {
      if (!agg[line.servicio_id]) {
        agg[line.servicio_id] = {
          servicio_id: line.servicio_id,
          servicio: (serviceMap[line.servicio_id] || {}).nombre || line.descripcion_snapshot || line.servicio_id,
          cantidad: 0,
          peso: 1,
          unidades_ponderadas: 0,
          ventas: 0
        };
      }
      agg[line.servicio_id].cantidad += 1;
      agg[line.servicio_id].unidades_ponderadas += 1;
      agg[line.servicio_id].ventas += money_(line.total_linea);
    });
  });

  return {
    baseUnits: salesContext.orderIds.length,
    ventas: Object.keys(agg).reduce(function(total, key) {
      return total + agg[key].ventas;
    }, 0),
    services: Object.keys(agg).map(function(key) {
      return agg[key];
    })
  };
}

function inventoryConsumptionContext_(product, start, end, manualUnits, sedeId) {
  var type = String(product.base_consumo_tipo || 'TODAS_MOTOS').toUpperCase();

  if (type === 'SIN_PROMEDIO') {
    return { baseUnits: 0, ventas: 0, services: [] };
  }

  if (type === 'MANUAL') {
    return {
      baseUnits: Math.max(0, asNumber_(manualUnits, 0)),
      ventas: 0,
      services: []
    };
  }

  if (type === 'SERVICIOS_VINCULADOS') {
    return inventoryLinkedServiceContext_(product, start, end, sedeId);
  }

  if (type === 'SERVICIO') {
    var legacy = Object.assign({}, product, {
      base_consumo_tipo: 'SERVICIOS_VINCULADOS'
    });
    var existing = productServiceLinks_(product.producto_id);
    if (!existing.length && product.base_consumo_servicio_id) {
      var salesContext = inventorySalesContext_(start, end, sedeId);
      var count = salesContext.lines.filter(function(line) {
        return line.servicio_id === product.base_consumo_servicio_id;
      }).reduce(function(total, line) {
        return total + Math.max(1, asNumber_(line.cantidad, 1));
      }, 0);
      var revenue = salesContext.lines.filter(function(line) {
        return line.servicio_id === product.base_consumo_servicio_id;
      }).reduce(function(total, line) {
        return total + money_(line.total_linea);
      }, 0);
      var service = dbFindById_('SERVICIOS', product.base_consumo_servicio_id) || {};
      return {
        baseUnits: count,
        ventas: revenue,
        services: count ? [{
          servicio_id: product.base_consumo_servicio_id,
          servicio: service.nombre || product.base_consumo_servicio_id,
          cantidad: count,
          peso: 1,
          unidades_ponderadas: count,
          ventas: revenue
        }] : []
      };
    }
    return inventoryLinkedServiceContext_(legacy, start, end, sedeId);
  }

  return inventoryAllMotosContext_(product, start, end, sedeId);
}

function inventoryConsumptionBase_(product, start, end, manualUnits, sedeId) {
  return inventoryConsumptionContext_(
    product,
    start,
    end,
    manualUnits,
    sedeId
  ).baseUnits;
}

function weightedInventoryAverage_(productId, currentConsumption, currentBase) {
  var historical = dbFilter_('INVENTARIO_CONTEOS', function(row) {
    return row.producto_id === productId &&
      asNumber_(row.base_unidades, 0) > 0 &&
      asNumber_(row.consumo_periodo, 0) >= 0;
  });

  var totalConsumption = Math.max(0, asNumber_(currentConsumption, 0));
  var totalBase = Math.max(0, asNumber_(currentBase, 0));

  historical.forEach(function(row) {
    totalConsumption += Math.max(0, asNumber_(row.consumo_periodo, 0));
    totalBase += Math.max(0, asNumber_(row.base_unidades, 0));
  });

  return totalBase > 0 ? totalConsumption / totalBase : 0;
}

/**
 * Registra un conteo real. Ejemplo:
 * sistema 20 L, conteo real 8 L -> salida reconciliada 12 L.
 * El promedio se calcula con las motos/servicios realizados desde el conteo
 * anterior y no requiere movimientos por cada orden.
 */
function recordInventoryCount_(p, ctx) {
  requireFields_(p, ['producto_id', 'conteo_real']);

  var entered = asNumber_(p.conteo_real, -1);
  if (entered < 0) {
    throw appError_(
      'VALIDATION',
      'INVALID_PHYSICAL_COUNT',
      'El conteo físico no puede ser negativo.'
    );
  }

  return transactional_(
    'INVENTORY_PHYSICAL_COUNT',
    'INVENTORY',
    ctx,
    'PRODUCTO',
    p.producto_id,
    function() {
      var product = dbFindById_('PRODUCTOS', p.producto_id);
      if (!product) {
        throw appError_(
          'NOT_FOUND',
          'PRODUCT_NOT_FOUND',
          'Producto no encontrado.'
        );
      }

      var countUnit = p.conteo_unidad || product.unidad_base;
      var real = inventoryConvertQuantity_(
        entered,
        countUnit,
        product.unidad_base
      );

      var end = inventoryCountEndDate_(p.fecha_conteo);
      var start = inventoryPeriodStart_(product);

      if (end.getTime() <= start.getTime()) {
        throw appError_(
          'BUSINESS_RULE',
          'COUNT_DATE_BEFORE_LAST_COUNT',
          'La fecha del nuevo conteo debe ser posterior al último conteo registrado.'
        );
      }

      var systemStock = asNumber_(product.stock_actual_cache, 0);
      var delta = real - systemStock;
      var consumption = Math.max(0, systemStock - real);

      var consumptionContext = inventoryConsumptionContext_(
        product,
        start,
        end,
        p.base_unidades,
        ctx.sedeId
      );

      var baseUnits = consumptionContext.baseUnits;
      var periodAverage = baseUnits > 0 ? consumption / baseUnits : 0;
      var weightedAverage = weightedInventoryAverage_(
        product.producto_id,
        consumption,
        baseUnits
      );

      var performance = weightedAverage > 0
        ? real / weightedAverage
        : 0;

      var unitCost = asNumber_(product.costo_promedio_cache, 0);
      var costPerBase = weightedAverage * unitCost;
      var consumedCost = consumption * unitCost;
      var associatedRevenue = money_(consumptionContext.ventas || 0);
      var estimatedContribution = associatedRevenue - consumedCost;
      var movement = null;

      var weightedTotal = Math.max(0, consumptionContext.services.reduce(function(total, row) {
        return total + asNumber_(row.unidades_ponderadas, 0);
      }, 0));

      var serviceSummary = consumptionContext.services.map(function(row) {
        var share = weightedTotal > 0
          ? asNumber_(row.unidades_ponderadas, 0) / weightedTotal
          : 0;
        var allocatedConsumption = consumption * share;
        var allocatedCost = consumedCost * share;

        return {
          servicio_id: row.servicio_id,
          servicio: row.servicio,
          cantidad: row.cantidad,
          peso: row.peso,
          participacion_pct: Math.round(share * 1000) / 10,
          consumo_asignado: allocatedConsumption,
          costo_asignado: allocatedCost,
          ventas: money_(row.ventas),
          margen_contribucion_estimado: money_(row.ventas) - allocatedCost
        };
      });

      if (Math.abs(delta) > 0.000001) {
        movement = inventoryMove_({
          producto_id: product.producto_id,
          tipo_mov: 'CONTEO_FISICO',
          cantidad_entrada: delta > 0 ? delta : 0,
          cantidad_salida: delta < 0 ? -delta : 0,
          costo_unitario: unitCost,
          referencia_tipo: 'CONTEO_FISICO',
          referencia_id: '',
          motivo: p.observaciones || 'Reconciliación por conteo físico',
          fecha_mov: end
        }, ctx);
      } else if ((asNumber_(product.stock_min, 0) > 0 && real <= asNumber_(product.stock_min, 0)) || real <= 0) {
        // Aunque el conteo coincida con el stock registrado, el nivel puede estar bajo.
        createNotificationUnique_({
          sede_id: ctx.sedeId,
          tipo: 'STOCK_BAJO',
          prioridad: 'MEDIA',
          titulo: 'Stock bajo',
          mensaje: product.nombre + ' está en ' + real + ' ' + (product.unidad_base || ''),
          entidad_tipo: 'PRODUCTO',
          entidad_id: product.producto_id,
          canal: 'IN_APP'
        }, ctx);
      }

      var count = dbInsert_(
        'INVENTARIO_CONTEOS',
        {
          conteo_id: uuid_('CNT'),
          sede_id: ctx.sedeId,
          producto_id: product.producto_id,
          periodo_desde: start,
          periodo_hasta: end,
          stock_sistema_antes: systemStock,
          conteo_real: real,
          diferencia: delta,
          consumo_periodo: consumption,
          base_consumo_tipo: product.base_consumo_tipo || 'TODAS_MOTOS',
          base_consumo_servicio_id: product.base_consumo_servicio_id || '',
          base_unidades: baseUnits,
          consumo_promedio_periodo: periodAverage,
          consumo_promedio_ponderado: weightedAverage,
          rendimiento_estimado: performance,
          costo_unitario_promedio: unitCost,
          costo_por_base: costPerBase,
          observaciones: p.observaciones || '',
          usuario_id: ctx.usuarioId,
          inventario_mov_id: movement ? movement.inventario_mov_id : '',
          costo_consumo_periodo: consumedCost,
          ventas_servicios_asociados: associatedRevenue,
          margen_contribucion_estimado: estimatedContribution,
          servicios_resumen_json: JSON.stringify(serviceSummary)
        },
        ctx
      );

      product = dbFindById_('PRODUCTOS', product.producto_id);
      var updated = dbUpdateById_(
        'PRODUCTOS',
        product.producto_id,
        {
          promedio_consumo_cache: weightedAverage,
          rendimiento_estimado_cache: performance,
          costo_consumo_promedio_cache: costPerBase,
          ultimo_conteo_at: end
        },
        ctx,
        product.version
      );

      audit_(
        'INVENTORY',
        'PHYSICAL_COUNT',
        'PRODUCTO',
        product.producto_id,
        'Conteo físico de inventario',
        product,
        {
          conteo: count,
          producto: updated
        },
        ctx
      );

      cacheBump_('inventory');
      cacheBump_('dashboard');
      cacheBump_('analytics');

      return {
        producto: updated,
        conteo: count,
        movimiento: movement,
        resumen: {
          stock_sistema_antes: systemStock,
          conteo_real: real,
          conteo_real_ingresado: entered,
          conteo_unidad_ingresada: normalizeInventoryUnit_(countUnit),
          consumo_periodo: consumption,
          costo_consumo_periodo: consumedCost,
          base_unidades: baseUnits,
          promedio_periodo: periodAverage,
          promedio_ponderado: weightedAverage,
          rendimiento_estimado: performance,
          costo_por_base: costPerBase,
          ventas_servicios_asociados: associatedRevenue,
          margen_contribucion_estimado: estimatedContribution,
          servicios: serviceSummary,
          fecha_conteo: end
        }
      };
    }
  );
}

/**
 * Elimina definitivamente un producto creado por error y limpia todo su impacto.
 * Solo Administrador. Antes de purgar genera un respaldo completo.
 *
 * Alcance:
 * - maestro PRODUCTOS
 * - relaciones SERVICIO_INSUMOS
 * - movimientos y conteos de inventario
 * - insumos históricos de órdenes
 * - líneas de compra del producto
 * - recalcula compras que conservan otros productos
 * - elimina compras que quedan sin líneas
 * - adjuntos, notificaciones e índice de búsqueda del producto
 *
 * La auditoría técnica de la purga se conserva intencionalmente.
 */
function deleteProductError_(p, ctx) {
  requireFields_(p, ['producto_id']);
  requireAdminPermanentDeletion_(ctx);

  var product = dbFindById_('PRODUCTOS', p.producto_id);
  if (!product) {
    return { deleted: true, producto_id: p.producto_id, alreadyMissing: true };
  }

  var productId = product.producto_id;
  var counts = dbFilter_('INVENTARIO_CONTEOS', function(row) {
    return row.producto_id === productId;
  });
  var movements = dbFilter_('INVENTARIO_MOV', function(row) {
    return row.producto_id === productId;
  });
  var orderInputs = dbFilter_('ORDEN_INSUMOS', function(row) {
    return row.producto_id === productId;
  });
  var serviceLinks = dbFilter_('SERVICIO_INSUMOS', function(row) {
    return row.producto_id === productId;
  });
  var purchaseLines = dbFilter_('COMPRA_DETALLE', function(row) {
    return row.producto_id === productId;
  });

  // REGLA DE TRAZABILIDAD:
  // si el producto ya participó en una compra, movimiento, conteo u orden,
  // nunca se destruye físicamente. Se archiva para que desaparezca de la
  // operación diaria, pero siga resolviendo nombre/SKU/unidad en los historiales.
  var hasOperationalHistory = purchaseLines.length || movements.length || counts.length || orderInputs.length;
  if (hasOperationalHistory) {
    return withScriptLock_(function() {
      var current = dbFindById_('PRODUCTOS', productId);
      if (!current) return { archived: true, producto_id: productId, alreadyMissing: true };

      var archived = dbUpdateById_('PRODUCTOS', productId, {
        estado: 'INACTIVO'
      }, ctx, current.version);

      serviceLinks.forEach(function(row) {
        if (asBool_(row.activo)) {
          dbUpdateById_('SERVICIO_INSUMOS', row.servicio_insumo_id, { activo: false }, ctx, row.version);
        }
      });

      audit_(
        'ADMIN',
        'ARCHIVE_PRODUCT_HISTORY',
        'PRODUCTO',
        productId,
        'Producto retirado de la operación conservando todo su historial.',
        product,
        archived,
        ctx,
        'WARN'
      );

      ['inventory', 'dashboard', 'analytics', 'products', 'purchases', 'orders'].forEach(function(ns) {
        cacheBump_(ns);
      });

      return {
        deleted: false,
        archived: true,
        producto_id: productId,
        nombre: product.nombre,
        motivo: 'HISTORIAL_CONSERVADO',
        lineas_compra_conservadas: purchaseLines.length,
        movimientos_conservados: movements.length,
        conteos_conservados: counts.length,
        usos_orden_conservados: orderInputs.length
      };
    }, 30000);
  }

  // Sin historial operativo sí es seguro eliminar un registro creado por error.
  return withScriptLock_(function() {
    var backup = createBackup_({ tipo: 'PRE_ADMIN_PURGE_PRODUCT_NO_HISTORY' }, ctx);

    dbDeleteWhere_('SERVICIO_INSUMOS', function(row) {
      return row.producto_id === productId;
    });
    dbDeleteWhere_('ADJUNTOS', function(row) {
      return row.entidad_tipo === 'PRODUCTO' && row.entidad_id === productId;
    });
    dbDeleteWhere_('NOTIFICACIONES', function(row) {
      return row.entidad_tipo === 'PRODUCTO' && row.entidad_id === productId;
    });
    dbDeleteWhere_('BUSQUEDA_INDEX', function(row) {
      return row.entidad_tipo === 'PRODUCTO' && row.entidad_id === productId;
    });
    dbDeleteById_('PRODUCTOS', productId);

    audit_(
      'ADMIN',
      'PURGE_PRODUCT_NO_HISTORY',
      'PRODUCTO',
      productId,
      'Producto sin historial eliminado definitivamente. Backup: ' + ((backup && backup.backup_id) || ''),
      product,
      null,
      ctx,
      'WARN'
    );

    ['inventory', 'dashboard', 'analytics', 'products', 'purchases', 'orders'].forEach(function(ns) {
      cacheBump_(ns);
    });

    return {
      deleted: true,
      archived: false,
      producto_id: productId,
      nombre: product.nombre,
      backupId: (backup && backup.backup_id) || ''
    };
  }, 30000);
}
