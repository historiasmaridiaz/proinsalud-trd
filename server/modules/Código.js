/**
 * GMS CONTROL - Web entry points.
 * Phase 6 frontend.
 */
function doGet(e) {
  var params = (e && e.parameter) || {};

  if (params.api === 'health') {
    return ContentService
      .createTextOutput(JSON.stringify(publicHealth_()))
      .setMimeType(ContentService.MimeType.JSON);
  }

  var isPublicBooking = params.view === 'booking' || params.booking === '1';
  var template = HtmlService.createTemplateFromFile(
    isPublicBooking ? 'PublicBooking' : 'Index'
  );

  return template
    .evaluate()
    .setTitle(isPublicBooking ? 'Reserva | GARAJE MOTO SPA' : 'GMS CONTROL')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function include_(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function publicHealth_() {
  var props = PropertiesService.getScriptProperties();
  return {
    app: 'GMS CONTROL',
    version: props.getProperty('GMS_APP_VERSION') || GMS.APP_VERSION,
    schemaVersion: props.getProperty('GMS_SCHEMA_VERSION') || GMS.SCHEMA_VERSION,
    installed: props.getProperty('GMS_INSTALLED') === 'true',
    time: toIso_(new Date())
  };
}
