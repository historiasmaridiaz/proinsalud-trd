function closeOrderAfterFullPayment_(sale, ctx) {
  if (!sale || !sale.orden_id || sale.estado_pago !== 'PAGADO') return null;

  var order = dbFindById_('ORDENES', sale.orden_id);
  if (!order || order.estado_orden === 'CANCELADA') return order;

  var updated = order;
  if (order.estado_orden !== 'ENTREGADA' || money_(order.saldo_cache) !== 0) {
    updated = dbUpdateById_('ORDENES', order.orden_id, {
      estado_orden: 'ENTREGADA',
      etapa_actual: 'ENTREGADA',
      saldo_cache: 0,
      completed_at: order.completed_at || now_(),
      delivered_at: order.delivered_at || now_()
    }, ctx, order.version);

    audit_(
      'ORDERS',
      'AUTO_COMPLETE',
      'ORDEN',
      order.orden_id,
      'Orden completada automáticamente al quedar pagada.',
      order,
      updated,
      ctx
    );
  }

  if (updated.reserva_id) {
    var booking = dbFindById_('AGENDA', updated.reserva_id);
    if (booking && ['CANCELADA', 'NO_ASISTIO', 'COMPLETADA'].indexOf(booking.estado) < 0) {
      dbUpdateById_('AGENDA', booking.reserva_id, {
        estado: 'COMPLETADA'
      }, ctx, booking.version);
      cacheBump_('agenda');
    }
  }

  return updated;
}


function dispatchDomainEvent_(type, payload, ctx) {
  try {
    if (type === 'CLIENT_CREATED' || type === 'CLIENT_UPDATED') upsertSearchIndexForClient_(payload.cliente_id, ctx);
    if (type === 'MOTO_CREATED' || type === 'MOTO_UPDATED') upsertSearchIndexForMoto_(payload.moto_id, ctx);
    if (type === 'ORDER_CREATED' || type === 'ORDER_UPDATED' || type === 'VEHICLE_DELIVERED') upsertSearchIndexForOrder_(payload.orden_id, ctx);
    if (type === 'BOOKING_CREATED' || type === 'BOOKING_UPDATED') cacheBump_('agenda');
    if (type === 'PAYMENT_CREATED' || type === 'SALE_CREATED' || type === 'VEHICLE_DELIVERED') cacheBump_('dashboard');
    if (type === 'PURCHASE_CONFIRMED' || type === 'STOCK_ADJUSTED') cacheBump_('inventory');

    if (type === 'SALE_VOIDED' && payload && payload.orden_id) {
      try {
        recalculateClientMetricsByOrder_(payload.orden_id, ctx);
      } catch (saleMetricError) {
        logError_(saleMetricError, ctx, 'EVENTS', type, payload);
      }
    }

    if (type === 'PAYMENT_CREATED' && payload && payload.estado_pago === 'PAGADO' && payload.orden_id) {
      try {
        closeOrderAfterFullPayment_(payload, ctx);
      } catch (e0) {
        logError_(e0, ctx, 'EVENTS', type, payload);
      }
      try {
        earnLoyaltyOnDelivery_(payload.orden_id, ctx);
      } catch (e) {
        logError_(e, ctx, 'EVENTS', type, payload);
      }
      try {
        recalculateClientMetricsByOrder_(payload.orden_id, ctx);
      } catch (e2) {
        logError_(e2, ctx, 'EVENTS', type, payload);
      }
    }

    if (type === 'VEHICLE_DELIVERED') {
      try {
        recalculateClientMetricsByOrder_(payload.orden_id, ctx);
      } catch (e3) {
        logError_(e3, ctx, 'EVENTS', type, payload);
      }
    }
  } catch (e) {
    logError_(e, ctx, 'EVENTS', type, payload);
  }
}
