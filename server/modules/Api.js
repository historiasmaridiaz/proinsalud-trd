var API_HANDLERS = {
  'clients.list': function(p, c) {
    return listClients_(p, c)
  },
  'clients.get': function(p, c) {
    return getClient_(p, c)
  },
  'clients.profile': function(p, c) {
    return getClientProfile_(p, c)
  },
  'clients.create': function(p, c) {
    return createClient_(p, c)
  },
  'clients.update': function(p, c) {
    return updateClient_(p, c)
  },
  'clients.deactivate': function(p, c) {
    return deactivateClient_(p, c)
  },
  'motos.list': function(p, c) {
    return listMotos_(p, c)
  },
  'motos.get': function(p, c) {
    return getMoto_(p, c)
  },
  'motos.create': function(p, c) {
    return createMoto_(p, c)
  },
  'motos.update': function(p, c) {
    return updateMoto_(p, c)
  },
  'services.list': function(p, c) {
    return listServices_(p, c)
  },
  'services.get': function(p, c) {
    return getService_(p, c)
  },
  'services.create': function(p, c) {
    return createService_(p, c)
  },
  'services.update': function(p, c) {
    return updateService_(p, c)
  },
  'services.price': function(p, c) {
    return changeServicePrice_(p, c)
  },
  'services.stages': function(p, c) {
    return setServiceStages_(p, c)
  },
  'services.inputs': function(p, c) {
    return setServiceInputs_(p, c)
  },
  'bookings.list': function(p, c) {
    return listBookings_(p, c)
  },
  'bookings.availability': function(p, c) {
    return getAvailability_(p, c)
  },
  'bookings.create': function(p, c) {
    return createBooking_(p, c)
  },
  'bookings.confirm': function(p, c) {
    return confirmBooking_(p, c)
  },
  'bookings.reschedule': function(p, c) {
    return rescheduleBooking_(p, c)
  },
  'bookings.cancel': function(p, c) {
    return cancelBooking_(p, c)
  },
  'bookings.arrive': function(p, c) {
    return arriveBooking_(p, c)
  },
  'orders.list': function(p, c) {
    return listOrders_(p, c)
  },
  'orders.getWorkspace': function(p, c) {
    return getOrderWorkspace_(p, c)
  },
  'orders.create': function(p, c) {
    return createOrder_(p, c)
  },
  'orders.createFromBooking': function(p, c) {
    return createOrderFromBooking_(p, c)
  },
  'orders.addService': function(p, c) {
    return addOrderService_(p, c)
  },
  'orders.start': function(p, c) {
    return startOrder_(p, c)
  },
  'orders.finish': function(p, c) {
    return finishOrder_(p, c)
  },
  'inspection.get': function(p, c) {
    return getInspection_(p, c)
  },
  'inspection.save': function(p, c) {
    return saveInspection_(p, c)
  },
  'inspection.complete': function(p, c) {
    return completeInspection_(p, c)
  },
  'process.board': function(p, c) {
    return getProcessBoard_(p, c)
  },
  'process.changeStage': function(p, c) {
    return changeOrderStage_(p, c)
  },
  'quality.get': function(p, c) {
    return getQuality_(p, c)
  },
  'quality.save': function(p, c) {
    return saveQuality_(p, c)
  },
  'quality.complete': function(p, c) {
    return completeQuality_(p, c)
  },
  'sales.list': function(p, c) {
    return listSales_(p, c)
  },
  'sales.create': function(p, c) {
    return createSaleForOrder_(p, c)
  },
  'sales.void': function(p, c) {
    return voidSale_(p, c)
  },
  'payments.create': function(p, c) {
    return createPayments_(p, c)
  },
  'payments.refund': function(p, c) {
    return refundPayment_(p, c)
  },
  'payments.list': function(p, c) {
    return listPayments_(p, c)
  },
  'cash.current': function(p, c) {
    return currentCash_(p, c)
  },
  'cash.open': function(p, c) {
    return openCash_(p, c)
  },
  'cash.close': function(p, c) {
    return closeCash_(p, c)
  },
  'cash.movements': function(p, c) {
    return listCashMovements_(p, c)
  },
  'cash.adjust': function(p, c) {
    return adjustCash_(p, c)
  },
  'expenses.list': function(p, c) {
    return listExpenses_(p, c)
  },
  'expenses.create': function(p, c) {
    return createExpense_(p, c)
  },
  'expenses.void': function(p, c) {
    return voidExpense_(p, c)
  },
  'inventory.list': function(p, c) {
    return listInventory_(p, c)
  },
  'inventory.movements': function(p, c) {
    return listInventoryMovements_(p, c)
  },
  'inventory.adjust': function(p, c) {
    return adjustInventory_(p, c)
  },
  'products.create': function(p, c) {
    return createProduct_(p, c)
  },
  'products.update': function(p, c) {
    return updateProduct_(p, c)
  },
  'purchases.list': function(p, c) {
    return listPurchases_(p, c)
  },
  'purchases.create': function(p, c) {
    return createPurchase_(p, c)
  },
  'purchases.update': function(p, c) {
    return updatePurchase_(p, c)
  },
  'purchases.confirm': function(p, c) {
    return confirmPurchase_(p, c)
  },
  'purchases.void': function(p, c) {
    return voidPurchase_(p, c)
  },
  'suppliers.list': function(p, c) {
    return listSuppliers_(p, c)
  },
  'suppliers.create': function(p, c) {
    return createSupplier_(p, c)
  },
  'suppliers.update': function(p, c) {
    return updateSupplier_(p, c)
  },
  'memberships.list': function(p, c) {
    return listMemberships_(p, c)
  },
  'memberships.create': function(p, c) {
    return createMembership_(p, c)
  },
  'memberships.consume': function(p, c) {
    return consumeMembership_(p, c)
  },
  'memberships.renew': function(p, c) {
    return renewMembership_(p, c)
  },
  'memberships.cancel': function(p, c) {
    return cancelMembership_(p, c)
  },
  'loyalty.status': function(p, c) {
    return loyaltyStatus_(p, c)
  },
  'loyalty.redeem': function(p, c) {
    return redeemLoyalty_(p, c)
  },
  'staff.list': function(p, c) {
    return listStaff_(p, c)
  },
  'staff.create': function(p, c) {
    return createStaff_(p, c)
  },
  'staff.update': function(p, c) {
    return updateStaff_(p, c)
  },
  'commissions.list': function(p, c) {
    return listCommissions_(p, c)
  },
  'delivery.create': function(p, c) {
    return deliverOrder_(p, c)
  },
  'search.global': function(p, c) {
    return globalSearch_(p, c)
  },
  'dashboard.get': function(p, c) {
    return getDashboardData_(p, c)
  },
  'reports.run': function(p, c) {
    return runReport_(p, c)
  },
  'notifications.list': function(p, c) {
    return listNotifications_(p, c)
  },
  'notifications.read': function(p, c) {
    return readNotification_(p, c)
  },
  'config.list': function(p, c) {
    return listConfig_(c)
  },
  'config.update': function(p, c) {
    return updateConfigAction_(p, c)
  },
  'admin.health': function(p, c) {
    return runSystemHealthCheck_(c)
  },
  'admin.backup': function(p, c) {
    return createBackup_(p, c)
  },
  'auth.changePassword': function(p, c) {
    return changeOwnPassword_(p, c)
  }
};
async function api(action, payload, sessionToken, requestId, clientVersion) {
  var ctx = null;
  try {
    if (action === 'auth.login') return ok_(authLogin_(payload || {
    }), 'Sesión iniciada.', requestId);
    if (action === 'auth.logout') return ok_(authLogout_(sessionToken), 'Sesión cerrada.', requestId);
    ctx = authContext_(sessionToken, requestId);
    if (asBool_(ctx.user.password_change_required) && action!=='auth.changePassword') throw appError_('AUTH','PASSWORD_CHANGE_REQUIRED','Cambia tu contraseña primero.');
    if (clientVersion && clientVersion !== GMS.APP_VERSION) throw appError_('CONFLICT', 'CLIENT_VERSION_OUTDATED', 'La aplicación fue actualizada. Recarga la página.');
    if (action !== 'auth.changePassword' && action !== 'app.bootstrap') {
      var perm = permissionForAction_(action);
      requirePermission_(ctx, perm[0], perm[1]);
    }
    var h = API_HANDLERS[action] || extraApiHandler_(action);
    if (!h) throw appError_('VALIDATION', 'API_ACTION_UNKNOWN', 'Acción no reconocida.');
    var data = await h(payload || {
    }, ctx);
    return ok_(data, 'Operación completada.', requestId, {
      serverTime: toIso_(now_()),
      version: GMS.APP_VERSION
    });
  } catch (e) {
    logError_(e, ctx, 'API', action, payload);
    return fail_(userMessageForError_(e), e.gmsCode || 'SYSTEM_ERROR', requestId);
  }
}
