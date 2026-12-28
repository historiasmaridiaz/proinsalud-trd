function scriptCache_() {
  return CacheService.getScriptCache();
}

function cacheKey_(ns, key) {
  return 'gms:' + GMS.APP_VERSION + ':' + ns + ':' + key;
}

function cacheGet_(ns, key) {
  try {
    var raw = scriptCache_().get(cacheKey_(ns, key));
    return raw ? parseJson_(raw, null) : null;
  } catch (e) {
    return null;
  }
}

function cachePut_(ns, key, value, seconds) {
  try {
    var raw = JSON.stringify(jsonSafe_(value));
    if (Utilities.newBlob(raw).getBytes().length < 90000) scriptCache_().put(cacheKey_(ns, key), raw, Math.min(21600, seconds || 300));
  } catch (e) {
  }
}

function cacheRemove_(ns, key) {
  scriptCache_().remove(cacheKey_(ns, key));
}

function cacheVersion_(ns) {
  var p = PropertiesService.getScriptProperties(), k = 'CACHEV_' + ns.toUpperCase(), v = p.getProperty(k) || '1';
  return v;
}

function cacheBump_(ns) {
  var p = PropertiesService.getScriptProperties(), k = 'CACHEV_' + ns.toUpperCase();
  p.setProperty(k, String(asNumber_(p.getProperty(k), 1) + 1));
}

function cacheVKey_(ns, key) {
  return cacheVersion_(ns) + ':' + key;
}
