function installTriggers_() {
  var wanted = {
    'gmsHourlyTrigger_': 'CLOCK_HOURLY',
    'gmsDailyTrigger_': 'CLOCK_DAILY',
    'gmsNightlyTrigger_': 'CLOCK_DAILY'
  };
  var existing = {
  };
  ScriptApp.getProjectTriggers().forEach(function(t) {
    existing[t.getHandlerFunction()] = true;
  });
  if (!existing.gmsHourlyTrigger_) ScriptApp.newTrigger('gmsHourlyTrigger_').timeBased().everyHours(1).create();
  if (!existing.gmsDailyTrigger_) ScriptApp.newTrigger('gmsDailyTrigger_').timeBased().atHour(8).everyDays(1).create();
  if (!existing.gmsNightlyTrigger_) ScriptApp.newTrigger('gmsNightlyTrigger_').timeBased().atHour(2).everyDays(1).create();
}

function gmsHourlyTrigger_() {
  generateOperationalNotifications_();
}

function gmsDailyTrigger_() {
  generateDailyNotifications_();
}

function gmsNightlyTrigger_() {
  var ctx = {
    isSystem: true,
    usuarioId: 'SYSTEM',
    sedeId: GMS.DEFAULT_SEDE_ID
  };
  try {
    recalculateDailyMetrics_(new Date(Date.now() - 86400000), ctx);
  } catch (e) {
    logError_(e, ctx, 'TRIGGERS', 'metrics', {
    });
  }
  try {
    refreshClientRecency_(ctx);
    rebuildClientMetrics_(ctx);
  } catch (e2) {
    logError_(e2, ctx, 'TRIGGERS', 'clientMetrics', {
    });
  }
  try {
    reconcileInventory_(ctx);
  } catch (e3) {
    logError_(e3, ctx, 'TRIGGERS', 'inventory', {
    });
  }
  try {
    scheduledBackup_();
  } catch (e4) {
    logError_(e4, ctx, 'TRIGGERS', 'backup', {
    });
  }
  try {
    cleanupExpiredSessions_();
  } catch (e5) {
    logError_(e5, ctx, 'TRIGGERS', 'sessions', {
    });
  }
  try {
    cleanupExpiredBackups_();
  } catch (e6) {
    logError_(e6, ctx, 'TRIGGERS', 'backupCleanup', {
    });
  }
}
