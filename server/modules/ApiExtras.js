function extraApiHandler_(action) {
  var m = {
    'operations.receiveBooking': function(p, c) {
      return quickReceiveBookingWithBenefits_(p, c)
    },
    'operations.quickInspection': function(p, c) {
      return quickInspection_(p, c)
    },
    'operations.quickStart': function(p, c) {
      return quickStartWork_(p, c)
    },
    'operations.quickFinish': function(p, c) {
      return quickFinishWork_(p, c)
    },
    'operations.quickApprove': function(p, c) {
      return quickApproveQuality_(p, c)
    },
    'operations.quickCorrection': function(p, c) {
      return quickReturnToWork_(p, c)
    },
    'operations.quickBoard': function(p, c) {
      return quickOperationsBoard_(p, c)
    },
    'operations.searchArrival': function(p, c) {
      return quickArrivalSearch_(p, c)
    },
    'bookings.searchContact': function(p, c) {
      return quickArrivalSearch_(p, c)
    },
    'operations.directArrival': function(p, c) {
      return quickDirectArrival_(p, c)
    },

    'benefits.clientContext': function(p, c) { return clientBenefitContext_(p, c) },
    'benefits.planUsage.save': function(p, c) { return saveMembershipUsageBenefit_(p, c) },
    'benefits.planUsage.get': function(p, c) { return getMembershipUsageBenefits_(p, c) },
    'benefits.planUsage.disable': function(p, c) { return disableMembershipUsageBenefits_(p, c) },
    'benefits.membership.apply': function(p, c) { return applyMembershipToOrder_(p, c) },
    'benefits.loyalty.apply': function(p, c) { return applyManualDiscountToOrder_(p, c) },
    'benefits.discount.apply': function(p, c) { return applyManualDiscountToOrder_(p, c) },
    'benefits.booking.select': function(p, c) { return saveBookingBenefitSelection_(p, c) },
    'alliances.list': function(p, c) { return listAlliances_(p, c) },
    'alliances.save': function(p, c) { return saveAlliance_(p, c) },
    'alliances.benefit.save': function(p, c) { return saveAllianceBenefit_(p, c) },
    'alliances.client.assign': function(p, c) { return assignClientAlliance_(p, c) },
    'alliances.client.list': function(p, c) { return listClientAlliances_(p, c) },
    'alliances.benefit.apply': function(p, c) { return applyAllianceBenefitToOrder_(p, c) },
    'alliances.metrics': function(p, c) { return allianceMonthlyMetrics_(p, c) },
    'memberships.deleteError': function(p, c) { return deleteMembershipError_(p, c) },
    'clients.deletePermanent': function(p, c) { return deleteClientPermanent_(p, c) },
    'membershipPlans.deletePermanent': function(p, c) { return deleteMembershipPlanPermanent_(p, c) },
    'alliances.deletePermanent': function(p, c) { return deleteAlliancePermanent_(p, c) },
    'alliances.client.deletePermanent': function(p, c) { return deleteClientAlliancePermanent_(p, c) },
    'commercial.products.list': function(p, c) { return listRetailCatalog_(p, c) },
    'commercial.products.configure': function(p, c) { return saveRetailProductConfig_(p, c) },
    'commercial.products.sell': function(p, c) { return createRetailSale_(p, c) },
    'commercial.products.voidSale': function(p, c) { return voidRetailSale_(p, c) },
    'services.deleteError': function(p, c) { return deleteServiceError_(p, c) },
    'inventory.counts': function(p, c) {
      return listInventoryCounts_(p, c)
    },
    'inventory.count': function(p, c) {
      return recordInventoryCount_(p, c)
    },
    'products.get': function(p, c) {
      return getProduct_(p, c)
    },
    'users.list': function(p, c) {
      return listUsers_(p, c)
    },
    'users.create': function(p, c) {
      return createUser_(p, c)
    },
    'users.update': function(p, c) {
      return updateUser_(p, c)
    },
    'users.resetPassword': function(p, c) {
      return resetUserPassword_(p, c)
    },
    'users.access.get': function(p, c) { return getUserAccess_(p, c) },
    'users.access.save': function(p, c) { return setUserAccess_(p, c) },
    'users.access.saveAll': function(p, c) { return setUserAccessAll_(p, c) },
    'roles.list': function(p, c) {
      return listRoles_(p, c)
    },
    'catalogs.list': function(p, c) {
      return listCatalog_(p, c)
    },
    'catalogs.save': function(p, c) {
      return saveCatalogItem_(p, c)
    },
    'cylinder.list': function(p, c) {
      return listCylinderCategories_(p, c)
    },
    'cylinder.save': function(p, c) {
      return saveCylinderCategory_(p, c)
    },
    'schedules.list': function(p, c) {
      return listSchedules_(p, c)
    },
    'schedules.save': function(p, c) {
      return saveSchedule_(p, c)
    },
    'zones.list': function(p, c) {
      return listZones_(p, c)
    },
    'zones.save': function(p, c) {
      return saveZone_(p, c)
    },
    'agendaBlocks.list': function(p, c) {
      return listAgendaBlocks_(p, c)
    },
    'agendaBlocks.save': function(p, c) {
      return saveAgendaBlock_(p, c)
    },
    'membershipPlans.list': function(p, c) {
      return listMembershipPlans_(p, c)
    },
    'membershipPlans.save': function(p, c) {
      return saveMembershipPlan_(p, c)
    },
    'membershipPlans.benefits': function(p, c) {
      return setMembershipPlanBenefits_(p, c)
    },
    'loyaltyRules.list': function(p, c) {
      return listLoyaltyRules_(p, c)
    },
    'loyaltyRules.save': function(p, c) {
      return saveLoyaltyRule_(p, c)
    },
    'files.list': function(p, c) {
      return listEntityAttachments_(p, c)
    },
    'files.upload': function(p, c) {
      return uploadEntityAttachment_(p, c)
    },
    'files.get': function(p, c) {
      return getAttachmentContent_(p, c)
    },
    'roles.permissions': function(p, c) {
      return getRolePermissionMatrix_(p, c)
    },
    'roles.permission.save': function(p, c) {
      return setRolePermission_(p, c)
    },
    'services.components': function(p, c) {
      return setServiceComponents_(p, c)
    },
    'motos.recommendations': function(p, c) {
      return listMotoRecommendations_(p, c)
    },
    'motos.recommendation.save': function(p, c) {
      return saveMotoRecommendation_(p, c)
    },
    'app.bootstrap': function(p, c) {
      return getAppBootstrap_(p, c)
    },
    'receivables.list': function(p, c) {
      return listReceivables_(p, c)
    },
    'receivables.get': function(p, c) {
      return getReceivable_(p, c)
    },
    'bookings.noShow': function(p, c) {
      return noShowBooking_(p, c)
    },
    'bookings.deleteError': function(p, c) {
      return deleteBookingError_(p, c)
    },
    'orders.getCheckout': function(p, c) {
      return getOrderCheckout_(p, c)
    },
    'orders.checkout': function(p, c) {
      return checkoutOrder_(p, c)
    },
    'orders.deleteError': function(p, c) {
      return deleteOrderError_(p, c)
    },
    'orders.adminPurge': function(p, c) { return adminPurgeOrderWithBenefits_(p, c) },
    'orders.update': function(p, c) {
      return updateOrder_(p, c)
    },
    'orders.removeService': function(p, c) {
      return removeOrderService_(p, c)
    },
    'orders.cancel': function(p, c) {
      return cancelOrderWithBenefits_(p, c)
    },
    'motos.changeOwner': function(p, c) {
      return changeMotoOwner_(p, c)
    },
    'clients.merge': function(p, c) {
      return mergeClients_(p, c)
    },
    'clients.directory': function(p, c) {
      return getClientDirectory_(p, c)
    },
    'analytics.get': function(p, c) {
      return getAnalyticsData_(p, c)
    },
    'finance.accounts.list': function(p, c) {
      return listMoneyAccounts_(p, c)
    },
    'finance.accounts.summary': function(p, c) {
      return moneyAccountsSummary_(p, c)
    },
    'finance.accounts.save': function(p, c) {
      return saveMoneyAccount_(p, c)
    },
    'finance.transfers.list': function(p, c) {
      return listMoneyTransfers_(p, c)
    },
    'finance.transfers.create': function(p, c) {
      return createMoneyTransfer_(p, c)
    },
    'finance.transfers.void': function(p, c) {
      return voidMoneyTransfer_(p, c)
    },

    'postventa.workspace': function(p, c) { return postventaWorkspace_(p, c) },
    'postventa.generate': function(p, c) { return generatePostSales_(p, c) },
    'postventa.rules.list': function(p, c) { return listPostventaRules_(p, c) },
    'postventa.rules.save': function(p, c) { return savePostventaRule_(p, c) },
    'postventa.message.save': function(p, c) { return savePostSaleMessage_(p, c) },
    'postventa.mark': function(p, c) { return markPostSaleCase_(p, c) },
    'postventa.send': function(p, c) { return sendPostSaleCase_(p, c) },
    'postventa.sendDue': function(p, c) { return sendDuePostSales_(p, c) },
    'postventa.config.get': function(p, c) { return getPostventaConfig_(p, c) },
    'postventa.config.save': function(p, c) { return savePostventaConfig_(p, c) },
    'postventa.config.test': function(p, c) { return testPostventaConnection_(p, c) },

    'reservationLinks.create': function(p, c) { return createPrivateReservationLink_(p, c) },
    'reservationLinks.list': function(p, c) { return listPrivateReservationLinks_(p, c) },
    'reservationLinks.cancel': function(p, c) { return cancelPrivateReservationLink_(p, c) },
    'reservationLinks.bookingMessage': function(p, c) { return getBookingConfirmationMessage_(p, c) },
    'products.deleteError': function(p, c) {
      return deleteProductError_(p, c)
    },
    'expenses.update': function(p, c) {
      return updateExpense_(p, c)
    },
    'expenses.deleteError': function(p, c) {
      return deleteExpenseError_(p, c)
    },
    'purchases.get': function(p, c) {
      return getPurchase_(p, c)
    },
    'purchases.deleteError': function(p, c) {
      return deletePurchaseError_(p, c)
    }
  };
  return m[action] || null;
}

function extraPermissionForAction_(action) {
  var m = {
    'operations.receiveBooking': ['ORDERS', 'CREATE'],
    'operations.quickInspection': ['INSPECTION', 'EDIT'],
    'operations.quickStart': ['PROCESS', 'EDIT'],
    'operations.quickFinish': ['PROCESS', 'EDIT'],
    'operations.quickApprove': ['QUALITY', 'APPROVE'],
    'operations.quickCorrection': ['QUALITY', 'APPROVE'],
    'operations.quickBoard': ['PROCESS', 'VIEW'],
    'operations.searchArrival': ['ORDERS', 'CREATE'],
    'bookings.searchContact': ['BOOKINGS', 'CREATE'],
    'operations.directArrival': ['ORDERS', 'CREATE'],

    'benefits.clientContext': ['CLIENTS', 'VIEW'],
    'benefits.planUsage.save': ['MEMBERSHIPS', 'CONFIGURE'],
    'benefits.planUsage.get': ['MEMBERSHIPS', 'VIEW'],
    'benefits.planUsage.disable': ['MEMBERSHIPS', 'CONFIGURE'],
    'benefits.membership.apply': ['ORDERS', 'EDIT'],
    'benefits.loyalty.apply': ['ORDERS', 'EDIT'],
    'benefits.discount.apply': ['ORDERS', 'EDIT'],
    'benefits.booking.select': ['BOOKINGS', 'CREATE'],
    'alliances.list': ['MEMBERSHIPS', 'VIEW'],
    'alliances.save': ['MEMBERSHIPS', 'CONFIGURE'],
    'alliances.benefit.save': ['MEMBERSHIPS', 'CONFIGURE'],
    'alliances.client.assign': ['MEMBERSHIPS', 'CREATE'],
    'alliances.client.list': ['MEMBERSHIPS', 'VIEW'],
    'alliances.benefit.apply': ['ORDERS', 'EDIT'],
    'alliances.metrics': ['MEMBERSHIPS', 'VIEW'],
    'memberships.deleteError': ['ADMIN', 'EXECUTE'],
    'clients.deletePermanent': ['ADMIN', 'EXECUTE'],
    'membershipPlans.deletePermanent': ['ADMIN', 'EXECUTE'],
    'alliances.deletePermanent': ['ADMIN', 'EXECUTE'],
    'alliances.client.deletePermanent': ['ADMIN', 'EXECUTE'],
    'commercial.products.list': ['SERVICES', 'VIEW'],
    'commercial.products.configure': ['INVENTORY', 'EDIT'],
    'commercial.products.sell': ['SALES', 'CREATE'],
    'commercial.products.voidSale': ['SALES', 'VOID'],
    'services.deleteError': ['ADMIN', 'EXECUTE'],
    'inventory.counts': ['INVENTORY', 'VIEW'],
    'inventory.count': ['INVENTORY', 'ADJUST'],
    'products.get': ['INVENTORY', 'VIEW'],
    'users.list': ['USERS', 'VIEW'],
    'users.create': ['USERS', 'CREATE'],
    'users.update': ['USERS', 'EDIT'],
    'users.resetPassword': ['USERS', 'ADMIN'],
    'users.access.get': ['USERS', 'VIEW'],
    'users.access.save': ['USERS', 'ADMIN'],
    'users.access.saveAll': ['USERS', 'ADMIN'],
    'roles.list': ['USERS', 'VIEW'],
    'catalogs.list': ['CONFIG', 'VIEW'],
    'catalogs.save': ['CONFIG', 'EDIT'],
    'cylinder.list': ['CONFIG', 'VIEW'],
    'cylinder.save': ['CONFIG', 'EDIT'],
    'schedules.list': ['CONFIG', 'VIEW'],
    'schedules.save': ['CONFIG', 'EDIT'],
    'zones.list': ['CONFIG', 'VIEW'],
    'zones.save': ['CONFIG', 'EDIT'],
    'agendaBlocks.list': ['BOOKINGS', 'VIEW'],
    'agendaBlocks.save': ['BOOKINGS', 'EDIT'],
    'membershipPlans.list': ['MEMBERSHIPS', 'VIEW'],
    'membershipPlans.save': ['MEMBERSHIPS', 'CONFIGURE'],
    'membershipPlans.benefits': ['MEMBERSHIPS', 'CONFIGURE'],
    'loyaltyRules.list': ['LOYALTY', 'VIEW'],
    'loyaltyRules.save': ['LOYALTY', 'CONFIGURE'],
    'files.list': ['FILES', 'VIEW'],
    'files.upload': ['FILES', 'CREATE'],
    'files.get': ['FILES', 'VIEW'],
    'roles.permissions': ['USERS', 'VIEW'],
    'roles.permission.save': ['USERS', 'ADMIN'],
    'services.components': ['SERVICES', 'EDIT'],
    'motos.recommendations': ['MOTOS', 'VIEW'],
    'motos.recommendation.save': ['MOTOS', 'EDIT'],
    'app.bootstrap': ['APP', 'BOOTSTRAP'],
    'receivables.list': ['PAYMENTS', 'VIEW'],
    'receivables.get': ['PAYMENTS', 'VIEW'],
    'bookings.noShow': ['BOOKINGS', 'EDIT'],
    'bookings.deleteError': ['BOOKINGS', 'CANCEL'],
    'orders.getCheckout': ['ORDERS', 'VIEW'],
    'orders.checkout': ['SALES', 'CREATE'],
    'orders.deleteError': ['ORDERS', 'CANCEL'],
    'orders.adminPurge': ['ADMIN', 'EXECUTE'],
    'orders.update': ['ORDERS', 'EDIT'],
    'orders.removeService': ['ORDERS', 'EDIT'],
    'orders.cancel': ['ORDERS', 'CANCEL'],
    'motos.changeOwner': ['MOTOS', 'OWNER_CHANGE'],
    'clients.merge': ['CLIENTS', 'MERGE'],
    'clients.directory': ['CLIENTS', 'VIEW'],
    'analytics.get': ['REPORTS', 'VIEW'],
    'finance.accounts.list': ['CONFIG', 'VIEW'],
    'finance.accounts.summary': ['CONFIG', 'VIEW'],
    'finance.accounts.save': ['CONFIG', 'EDIT'],
    'finance.transfers.list': ['CONFIG', 'VIEW'],
    'finance.transfers.create': ['CONFIG', 'EDIT'],
    'finance.transfers.void': ['CONFIG', 'EDIT'],

    'postventa.workspace': ['CLIENTS', 'VIEW'],
    'postventa.generate': ['CLIENTS', 'VIEW'],
    'postventa.rules.list': ['CLIENTS', 'VIEW'],
    'postventa.rules.save': ['ADMIN', 'EXECUTE'],
    'postventa.message.save': ['CLIENTS', 'EDIT'],
    'postventa.mark': ['CLIENTS', 'EDIT'],
    'postventa.send': ['CLIENTS', 'EDIT'],
    'postventa.sendDue': ['ADMIN', 'EXECUTE'],
    'postventa.config.get': ['ADMIN', 'EXECUTE'],
    'postventa.config.save': ['ADMIN', 'EXECUTE'],
    'postventa.config.test': ['ADMIN', 'EXECUTE'],

    'reservationLinks.create': ['BOOKINGS', 'CREATE'],
    'reservationLinks.list': ['BOOKINGS', 'VIEW'],
    'reservationLinks.cancel': ['BOOKINGS', 'CANCEL'],
    'reservationLinks.bookingMessage': ['BOOKINGS', 'VIEW'],
    'products.deleteError': ['ADMIN', 'EXECUTE'],
    'expenses.update': ['EXPENSES', 'EDIT'],
    'expenses.deleteError': ['ADMIN', 'EXECUTE'],
    'purchases.get': ['PURCHASES', 'VIEW'],
    'purchases.deleteError': ['ADMIN', 'EXECUTE']
  };
  return m[action] || null;
}
