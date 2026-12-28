function nextVisibleId_(prefix) {
  return withScriptLock_(function() {
    var p = PropertiesService.getScriptProperties(), k = 'SEQ_' + prefix, n = asNumber_(p.getProperty(k), 0) + 1;
    p.setProperty(k, String(n));
    return prefix + '-' + pad6_(n);
  }, 10000);
}

function seedSequence_(prefix, value) {
  var p = PropertiesService.getScriptProperties(), k = 'SEQ_' + prefix;
  if (!p.getProperty(k)) p.setProperty(k, String(value || 0));
}
