function getAppBootstrap_(p, ctx) {
  var role = dbFindById_('ROLES', ctx.rolId), sede = dbFindById_('SEDES', ctx.sedeId), notifs = listNotifications_({
    page: 1,
    pageSize: 1,
    estado: 'NUEVA'
  }, ctx);
  return {
    app: {
      name: GMS.APP_NAME,
      version: GMS.APP_VERSION,
      schemaVersion: GMS.SCHEMA_VERSION,
      serverTime: toIso_(now_())
    },
    user: userDto_(ctx.user),
    role: role,
    sede: sede,
    permissions: Object.keys(ctx.permissions || {
    }),
    config: {
      businessName: getConfig_('NEGOCIO', 'nombre', ctx.sedeId, 'GARAJE MOTO SPA'),
      currency: getConfig_('NEGOCIO', 'moneda', ctx.sedeId, 'COP'),
      timezone: getConfig_('SISTEMA', 'timezone', ctx.sedeId, GMS.TZ)
    },
    unreadNotifications: notifs.total
  };
}
