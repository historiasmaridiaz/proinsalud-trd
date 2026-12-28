
'use strict';
const PB = { step: 1, services: [], service: null, date: '', slot: null, data: {}, requestId: 'PUB-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) };
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); }
let pbLoadingCount=0;
function loading(on) { const e = $('#public-loading');pbLoadingCount=Math.max(0,pbLoadingCount+(on?1:-1)); if (pbLoadingCount) {
    e.className = 'public-loading on';
}
else {
    e.className = 'public-loading done';
    setTimeout(() => {if(!pbLoadingCount)e.className = 'public-loading';}, 260);
} }
function pub(action, payload = {}) { loading(true); return new Promise((resolve, reject) => google.script.run.withSuccessHandler(r => { loading(false); if (!r || r.success !== true) {
    reject(new Error(r && r.message || 'No fue posible completar la solicitud.'));
    return;
} resolve(r.data); }).withFailureHandler(e => { loading(false); reject(new Error(e && e.message || 'Error de conexión.')); }).publicApi(action, payload, PB.requestId)); }
function money(v) { return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(v || 0)); }
function fmtTime(v) { const d = new Date(v); return new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit' }).format(d); }
function setStep(n) { PB.step = n; $$('[data-step-pill]').forEach((e, i) => e.classList.toggle('active', i + 1 === n)); }
function servicePriceLabel(s) { const prices = (s.precios || []).filter(x => x.activo).map(x => Number(x.precio || 0)).filter(Boolean); if (!prices.length)
    return s.precio_base ? `Desde ${money(s.precio_base)}` : 'Consultar'; const min = Math.min(...prices), max = Math.max(...prices); return min === max ? money(min) : `${money(min)} – ${money(max)}`; }
function renderLookup() { setStep(4); $('#booking-content').innerHTML = `<div style="max-width:560px;margin:0 auto"><span class="public-eyebrow">CONSULTA SEGURA</span><h2>Consulta tu reserva</h2><p style="color:var(--muted);line-height:1.6">Ingresa el código y el token que recibiste al confirmar.</p><form id="lookup-form" class="form-grid"><label class="field span-2"><span>Código de consulta</span><input name="codigo_consulta" required placeholder="R123456"></label><label class="field span-2"><span>Token</span><input name="token" required></label></form><div id="lookup-result" style="margin-top:16px"></div><div class="actions"><button class="btn" id="lookup-back">Volver a reservar</button><button class="btn btn-primary" type="submit" form="lookup-form">Consultar</button></div></div>`; $('#lookup-back').addEventListener('click', GMSBusy.handler(renderServices)); $('#lookup-form').addEventListener('submit', GMSBusy.handler(async (e) => { e.preventDefault(); const p = Object.fromEntries(new FormData(e.currentTarget).entries()); const root = $('#lookup-result'); root.innerHTML = '<div class="empty">Consultando...</div>'; try {
    const r = await pub('public.booking.lookup', p);
    root.innerHTML = `<div class="summary"><div class="summary-row"><span>Reserva</span><strong>${esc(r.reserva_id)}</strong></div><div class="summary-row"><span>Cliente</span><strong>${esc(r.nombre_contacto)}</strong></div><div class="summary-row"><span>Fecha</span><strong>${esc(new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(r.fecha_inicio)))}</strong></div><div class="summary-row"><span>Estado</span><strong>${esc(String(r.estado || '').replace(/_/g, ' '))}</strong></div></div>`;
}
catch (err) {
    root.innerHTML = `<div class="error-text">${esc(err.message)}</div>`;
} })); }
async function loadServices() { try {
    PB.services = await pub('public.services', {});
    renderServices();
}
catch (e) {
    $('#booking-content').innerHTML = `<div class="empty"><strong>No pudimos cargar los servicios.</strong><div class="error-text">${esc(e.message)}</div></div>`;
} }
function renderServices() { setStep(1); $('#booking-content').innerHTML = `<div class="service-grid">${PB.services.filter(s => s.tipo === 'SERVICIO' || s.tipo === 'PAQUETE').map(s => `<button class="service-option ${PB.service && PB.service.servicio_id === s.servicio_id ? 'selected' : ''}" data-service="${s.servicio_id}"><span class="public-eyebrow">${esc(s.categoria || s.tipo)}</span><h3>${esc(s.nombre)}</h3><p>${esc(s.descripcion || 'Servicio profesional GARAJE MOTO SPA')}</p><div class="service-price">${esc(servicePriceLabel(s))}</div></button>`).join('')}</div><div class="actions"><span></span><button class="btn btn-primary" id="next-service" ${PB.service ? '' : 'disabled'}>Continuar</button></div>`; $$('[data-service]').forEach(b => b.addEventListener('click', GMSBusy.handler(() => { PB.service = PB.services.find(s => s.servicio_id === b.dataset.service); renderServices(); }))); $('#next-service').addEventListener('click', GMSBusy.handler(renderDateStep)); }
function renderDateStep() { setStep(2); const today = new Date(); const local = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10); $('#booking-content').innerHTML = `<div class="form-grid"><label class="field span-2"><span>Fecha del servicio</span><input id="pb-date" type="date" min="${local}" value="${esc(PB.date || local)}"></label></div><div style="margin-top:18px"><span class="public-eyebrow">HORARIOS DISPONIBLES</span><div id="pb-slots" class="slot-grid" style="margin-top:10px"><div class="empty">Selecciona una fecha.</div></div></div><div class="actions"><button class="btn" id="back-service">Atrás</button><button class="btn btn-primary" id="next-date" disabled>Continuar</button></div>`; $('#back-service').addEventListener('click', GMSBusy.handler(renderServices)); $('#pb-date').addEventListener('change', e => loadSlots(e.target.value)); $('#next-date').addEventListener('click', GMSBusy.handler(renderDataStep)); loadSlots($('#pb-date').value); }
let pbSlotSeq=0;
async function loadSlots(date) { const seq=++pbSlotSeq; PB.date = date; PB.slot = null; const root = $('#pb-slots'); root.innerHTML = '<div class="empty">Consultando disponibilidad...</div>'; $('#next-date').disabled = true; try {
    const d = await pub('public.availability', { fecha: date, servicio_id: PB.service.servicio_id });
    if(seq!==pbSlotSeq||!root.isConnected)return;
    root.innerHTML = (d.slots || []).length ? (d.slots || []).map(s => `<button class="slot" data-slot="${esc(s.inicio)}">${esc(fmtTime(s.inicio))}</button>`).join('') : '<div class="empty">No hay horarios disponibles para esta fecha.</div>';
    $$('[data-slot]').forEach(b => b.addEventListener('click', GMSBusy.handler(() => { $$('[data-slot]').forEach(x => x.classList.remove('selected')); b.classList.add('selected'); PB.slot = b.dataset.slot; $('#next-date').disabled = false; })));
}
catch (e) {
    if(seq!==pbSlotSeq||!root.isConnected)return;
    root.innerHTML = `<div class="error-text">${esc(e.message)}</div>`;
} }
function renderDataStep() { setStep(3); $('#booking-content').innerHTML = `<form id="pb-form" class="form-grid"><label class="field span-2"><span>Nombre completo</span><input name="nombre_contacto" required></label><label class="field"><span>Celular / WhatsApp</span><input name="telefono_contacto" type="tel" required></label><label class="field"><span>Correo (opcional)</span><input name="email_contacto" type="email"></label><label class="field"><span>Placa</span><input name="placa_contacto" placeholder="ABC12D"></label><label class="field"><span>Cilindraje</span><input name="cilindraje_contacto" type="number" min="1" required></label><label class="field"><span>Marca</span><input name="marca_contacto"></label><label class="field"><span>Modelo / línea</span><input name="modelo_contacto"></label><label class="field span-2"><span>Observaciones</span><textarea name="notas_cliente"></textarea></label><input type="text" name="website" style="display:none" tabindex="-1" autocomplete="off"></form><div class="summary" style="margin-top:18px"><div class="summary-row"><span>Servicio</span><strong>${esc(PB.service.nombre)}</strong></div><div class="summary-row"><span>Fecha</span><strong>${esc(PB.date)}</strong></div><div class="summary-row"><span>Hora</span><strong>${esc(fmtTime(PB.slot))}</strong></div><div class="summary-row"><span>Precio referencial</span><strong>${esc(servicePriceLabel(PB.service))}</strong></div></div><div id="pb-error" class="error-text"></div><div class="actions"><button class="btn" id="back-date">Atrás</button><button class="btn btn-primary" id="confirm-booking">Confirmar reserva</button></div>`; $('#back-date').addEventListener('click', GMSBusy.handler(renderDateStep)); $('#confirm-booking').addEventListener('click', GMSBusy.handler(confirmBooking)); }
async function confirmBooking() { const form = $('#pb-form'); if (!form.reportValidity())
    return; const data = Object.fromEntries(new FormData(form).entries()); data.servicio_principal_id = PB.service.servicio_id; data.fecha_inicio = PB.slot; const btn = $('#confirm-booking'); btn.disabled = true; $('#pb-error').textContent = ''; try {
    const out = await pub('public.booking.create', data);
    PB.data = out;
    renderSuccess();
}
catch (e) {
    $('#pb-error').textContent = e.message;
    btn.disabled = false;
} }
function renderSuccess() { setStep(4); const r = PB.data.reserva || {}; $('#booking-content').innerHTML = `<div class="success-box"><div class="success-icon">✓</div><h2>Reserva confirmada</h2><p>Tu motocicleta quedó programada para <strong>${esc(PB.date)}</strong> a las <strong>${esc(fmtTime(PB.slot))}</strong>.<br>Guarda tu código y token de consulta.</p><div class="code-box">${esc(r.codigo_consulta || r.reserva_id || 'RESERVA')}</div><div class="summary" style="max-width:520px;margin:20px auto 0"><div class="summary-row"><span>Servicio</span><strong>${esc(PB.service.nombre)}</strong></div><div class="summary-row"><span>ID reserva</span><strong>${esc(r.reserva_id || '')}</strong></div><div class="summary-row"><span>Token de consulta</span><strong style="word-break:break-all">${esc(PB.data.token_consulta || '')}</strong></div></div><button class="btn btn-primary" style="margin-top:22px" onclick="return GMSBusy.run(this,event,()=>(location.reload()))">Crear otra reserva</button></div>`; }
document.addEventListener('DOMContentLoaded', () => { loadServices(); $('#lookup-booking-btn').addEventListener('click', GMSBusy.handler(renderLookup)); });
