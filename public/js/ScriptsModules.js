
'use strict';
/* =========================================================
 * SHARED DATA HELPERS
 * ======================================================= */
async function cachedData(key, loader, ttlMs = 120000) {
    const hit = GMSUI.cache[key];
    if (hit && Date.now() - hit.at < ttlMs)
        return hit.data;
    const epoch=gmsCacheEpoch;
    const data = await loader();
    if(epoch===gmsCacheEpoch)GMSUI.cache[key] = { at: Date.now(), data };
    return data;
}
function invalidateData(...keys) {
    keys.forEach(key => delete GMSUI.cache[key]);
}
function rowsOf(data) {
    return Array.isArray(data) ? data : (data && data.items) || [];
}
async function getServices(force = false) {
    if (force)
        invalidateData('services');
    return cachedData('services', async () => rowsOf(await apiRead('services.list', { page: 1, pageSize: 100 }, { ttlMs: 300000 })), 300000);
}
async function getClients(force = false) {
    if (force)
        invalidateData('clients');
    return cachedData('clients', async () => rowsOf(await apiRead('clients.list', { page: 1, pageSize: 100, sortBy: 'created_at', sortDir: 'desc' }, { ttlMs: 30000 })), 30000);
}
async function getStaff(force = false) {
    if (force)
        invalidateData('staff');
    return cachedData('staff', async () => rowsOf(await apiRead('staff.list', { page: 1, pageSize: 100 }, { ttlMs: 120000 })), 120000);
}
async function getSuppliers(force = false) {
    if (force)
        invalidateData('suppliers');
    return cachedData('suppliers', async () => rowsOf(await apiRead('suppliers.list', { page: 1, pageSize: 100 }, { ttlMs: 120000 })), 120000);
}
async function getCatalog(group, force = false) {
    const key = `catalog:${group}`;
    if (force)
        invalidateData(key);
    return cachedData(key, () => apiRead('catalogs.list', { grupo: group }, { ttlMs: 300000 }), 300000);
}
function catalogOptions(rows) {
    return (rows || []).map(x => ({ value: x.codigo, label: x.nombre || x.codigo }));
}
function serviceName(id, services) {
    const s = (services || []).find(x => x.servicio_id === id);
    return s ? s.nombre : id || '—';
}
function optionList(rows, valueKey, labelFn) {
    return (rows || []).map(row => ({ value: row[valueKey], label: labelFn(row) }));
}
function actionsHtml(actions) {
    return `<div class="row-actions">${actions.filter(Boolean).join('')}</div>`;
}
/* =========================================================
 * DASHBOARD
 * ======================================================= */
GMSViews.dashboard = async function () {
    const data = await apiRead('dashboard.get', {}, { ttlMs: 45000 });
    const k = data.kpis || {};
    const c = data.comparativos || {};
    const kpis = [
        ['Ventas hoy', formatMoney(k.ventas_dia), 'vs ayer', c.ventas_vs_ayer_pct],
        ['Ventas del mes', formatMoney(k.ventas_mes), 'vs mes anterior', c.ventas_mes_vs_mes_anterior_pct],
        ['Gastos del mes', formatMoney(k.gastos_mes), 'Egresos registrados', null],
        ['Resultado estimado', formatMoney(k.resultado_mes_estimado), 'Ventas - gastos - consumo', null],
        ['Reservas de hoy', formatNumber(k.motos_programadas_hoy), `${formatNumber(k.reservas_pendientes)} pendientes`, null],
        ['Ticket promedio mes', formatMoney(k.ticket_promedio_mes), `${formatNumber(k.clientes_mes)} clientes`, null],
        ['Cuentas por cobrar', formatMoney(k.cuentas_por_cobrar), 'Saldo pendiente', null],
        ['Costo productos mes', formatMoney(k.costo_productos_mes), `${formatNumber(k.stock_bajo_count)} stock bajo`, null]
    ];

    const quick = [
        hasPermission('BOOKINGS', 'CREATE') ? ['Enviar enlace', 'Cliente elige fecha y horario', `openReservationLinkModal()`] : null,
        ['Nueva reserva', 'Agendar fecha y hora', `openNewBookingModal()`],
        ['Nueva orden', 'Cliente que llega sin reserva', `openNewOrderModal()`],
        ['Registrar gasto', 'Control financiero', `openExpenseForm()`],
        ['Registrar compra', 'Entrada de inventario', `openPurchaseForm()`]
    ].filter(Boolean);

    setPageContent(`
      ${pageHeader(
          'Dashboard',
          'Resumen de hoy y del mes. Para comparaciones detalladas utiliza Analítica.',
          `${hasPermission('BOOKINGS', 'CREATE') ? `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openReservationLinkModal()))">🔗 Enlace para agendar</button>` : ''}
           <button class="btn" onclick="return GMSBusy.run(this,event,()=>(navigate('analytics')))">Analítica por fechas</button>
           <button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openNewBookingModal()))">+ Nueva reserva</button>`
      )}

      <section class="kpi-grid">
        ${kpis.map(([label, value, meta, delta]) => `
          <article class="card kpi-card">
            <div class="kpi-label">${escapeHtml(label)}</div>
            <div class="kpi-value">${escapeHtml(value)}</div>
            <div class="kpi-meta">
              ${delta == null ? '' : `<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span>`}
              <span>${escapeHtml(meta)}</span>
            </div>
          </article>`).join('')}
      </section>

      <div class="dashboard-grid">
        <section class="card">
          <div class="card-head"><div><h3>Ventas recientes</h3><p>Evolución diaria</p></div></div>
          <div class="card-body chart-box"><canvas id="dashboard-sales-chart" class="chart-canvas"></canvas></div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Acciones rápidas</h3><p>Lo que más usarás durante el día</p></div></div>
          <div class="card-body"><div class="quick-actions">
            ${quick.map(q => `<button class="quick-action" onclick="return GMSBusy.run(this,event,()=>(${q[2]}))"><strong>${escapeHtml(q[0])}</strong><small>${escapeHtml(q[1])}</small></button>`).join('')}
          </div></div>
        </section>
      </div>

      <div class="grid grid-2" style="margin-top:16px">
        <section class="card">
          <div class="card-head"><div><h3>Agenda de hoy</h3><p>${formatNumber((data.agenda_hoy || []).length)} compromiso(s)</p></div><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(navigate('agenda')))">Abrir agenda</button></div>
          <div class="card-body">
            ${(data.agenda_hoy || []).length
                ? `<div class="agenda-day">${data.agenda_hoy.slice(0, 8).map(b => bookingCardHtml(b, true)).join('')}</div>`
                : emptyState('Sin reservas hoy', 'Puedes crear una reserva desde el botón superior.')}
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Servicios que más facturan</h3><p>Últimos 30 días</p></div></div>
          <div class="card-body chart-box"><canvas id="dashboard-services-chart" class="chart-canvas"></canvas></div>
        </section>
      </div>

      <div class="grid grid-2" style="margin-top:16px">
        <section class="card">
          <div class="card-head"><div><h3>Alertas</h3><p>Elementos que requieren atención</p></div><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(loadNotificationsPanel()))">Ver todas</button></div>
          <div class="card-body">
            <div class="alert-list">
              ${(data.alertas || []).length
                  ? data.alertas.map(a => `<div class="alert-item"><div><strong>${escapeHtml(a.titulo || a.tipo)}</strong><p>${escapeHtml(a.mensaje || '')}</p></div>${statusBadge(a.prioridad || 'MEDIA')}</div>`).join('')
                  : emptyState('Sin alertas críticas', 'El negocio está al día.')}
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Inventario a revisar</h3><p>Productos en o por debajo del mínimo</p></div><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(navigate('inventario')))">Inventario</button></div>
          <div class="card-body">
            ${(data.stock_bajo || []).length
                ? `<div class="info-list">${data.stock_bajo.map(r => `<div class="info-row"><span>${escapeHtml(r.nombre)}</span><strong>${formatNumber(r.stock, 2)} ${escapeHtml(r.unidad || '')}</strong></div>`).join('')}</div>`
                : emptyState('Stock sin alertas', 'No hay productos por debajo del mínimo.')}
          </div>
        </section>
      </div>
    `);

    requestAnimationFrame(() => {
        drawLineChart(qs('#dashboard-sales-chart'), (data.charts || {}).ventas_diarias || [], 'fecha', 'ventas');
        drawBarChart(qs('#dashboard-services-chart'), (data.charts || {}).servicios || [], 'servicio', 'ventas');
    });
};
/* =========================================================
 * AGENDA
 * ======================================================= */
function bookingCardHtml(b, compact = false) {
    const canReceive = hasPermission('ORDERS', 'CREATE') &&
        ['PENDIENTE', 'CONFIRMADA', 'EN_ESPERA', 'LLEGO'].includes(b.estado);
    const isPrivateLink = String(b.canal_origen || '').toUpperCase() === 'LINK_PRIVADO';
    const sourceBadge = isPrivateLink
        ? `<span class="badge badge-yellow" style="margin-left:7px">LINK</span>`
        : '';

    return `<article class="booking-card">
    <div class="booking-time"><strong>${formatTime(b.fecha_inicio)}</strong><small>${formatTime(b.fecha_fin_estimada)}</small></div>
    <div class="booking-main"><h4>${escapeHtml(b.nombre_contacto || 'Cliente')} ${sourceBadge}</h4><p>${escapeHtml(b.telefono_contacto || '')} · ${escapeHtml(b.placa_contacto || 'Sin placa')}${b._service ? ` · ${escapeHtml(b._service)}` : ''}</p></div>
    ${compact ? statusBadge(b.estado) : actionsHtml([
        statusBadge(b.estado),
        hasPermission('BOOKINGS', 'VIEW') && b.telefono_contacto ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openBookingConfirmationUI('${b.reserva_id}')))">WhatsApp</button>` : '',
        hasPermission('BOOKINGS', 'EDIT') && b.estado === 'PENDIENTE' ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(bookingAction('confirm','${b.reserva_id}',${Number(b.version || 1)})))">Confirmar</button>` : '',
        canReceive ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(quickReceiveBookingUI('${b.reserva_id}',${Number(b.version || 1)})))">Atender</button>` : '',
        b.orden_id ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openOrderWorkspace('${b.orden_id}')))">Abrir orden</button>` : '',
        hasPermission('BOOKINGS', 'CANCEL') && !['COMPLETADA', 'CANCELADA', 'NO_ASISTIO'].includes(b.estado) ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(bookingAction('cancel','${b.reserva_id}',${Number(b.version || 1)})))">Cancelar</button>` : ''
    ])}
  </article>`;
}

async function quickReceiveBookingUI(reservaId, version, selectedDate = '') {
    const receive = async (extra = {}) => apiCall(
        'operations.receiveBooking',
        Object.assign({ reserva_id: reservaId, version }, extra),
        { requestId: requestId('RECEIVE') }
    );

    const openResult = result => {
        const orderId = result && result.orden && result.orden.orden_id;
        toast('Reserva atendida y orden creada.', 'success');
        if (result && result.beneficio_error) {
            toast('La orden se creó, pero la membresía no pudo aplicarse: ' + result.beneficio_error, 'error');
        } else if (result && result.beneficio_aplicado) {
            toast('Membresía aplicada automáticamente a la orden.', 'success');
        }
        if (orderId) {
            openOrderWorkspace(orderId);
        } else {
            navigate('ordenes', {}, false);
        }
    };

    try {
        openResult(await receive());
    } catch (error) {
        if (error.code !== 'MOTO_CYLINDER_REQUIRED') {
            toast(error.message, 'error');
            return;
        }

        openFormModal({
            title: 'Completar motocicleta',
            subtitle: 'Solo necesitamos estos datos una vez para calcular correctamente los precios.',
            fields: [
                { name: 'marca', label: 'Marca', required: true },
                { name: 'linea_modelo', label: 'Línea / modelo', required: true },
                { name: 'cilindraje_cc', label: 'Cilindraje', type: 'number', min: 1, required: true }
            ],
            submitLabel: 'Atender',
            onSubmit: async values => {
                const result = await receive(values);
                closeModal();
                openResult(result);
            }
        });
    }
}

async function quickNoShowBookingUI(reservaId, version, selectedDate) {
    const ok = await confirmDialog({
        title: 'Marcar como no asistió',
        message: 'La reserva dejará de aparecer como pendiente de llegada.',
        confirmLabel: 'No asistió'
    });
    if (!ok) return;

    try {
        await apiCall(
            'bookings.noShow',
            { reserva_id: reservaId, version },
            { requestId: requestId('NOSHOW') }
        );
        toast('Reserva marcada como no asistió.', 'success');
        navigate('agenda', { date: selectedDate }, false);
    } catch (error) {
        toast(error.message, 'error');
    }
}

/* =========================================================
 * AGENDA — DÍA / SEMANA / MES (R22.4)
 * ======================================================= */
function agendaDateFromParts_(year, month, day) {
    const d = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12, 0, 0));
    return d.toISOString().slice(0, 10);
}
function agendaWeekStart_(dateText) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText || ''));
    if (!m) return toInputDate(new Date());
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
    const dow = d.getUTCDay();
    return gmsShiftDateOnly(dateText, dow === 0 ? -6 : 1 - dow);
}
function agendaMonthStart_(dateText) {
    const text = String(dateText || toInputDate(new Date()));
    return `${text.slice(0, 7)}-01`;
}
function agendaMonthEnd_(dateText) {
    const m = /^(\d{4})-(\d{2})/.exec(String(dateText || ''));
    if (!m) return toInputDate(new Date());
    let year = Number(m[1]);
    let month = Number(m[2]) + 1;
    if (month === 13) { month = 1; year += 1; }
    const nextStart = `${year}-${String(month).padStart(2, '0')}-01`;
    return gmsShiftDateOnly(nextStart, -1);
}
function agendaMonthShift_(dateText, deltaMonths) {
    const m = /^(\d{4})-(\d{2})/.exec(String(dateText || ''));
    if (!m) return toInputDate(new Date());
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + Number(deltaMonths || 0), 1, 12, 0, 0));
    const y = d.getUTCFullYear();
    const mo = d.getUTCMonth() + 1;
    return `${y}-${String(mo).padStart(2, '0')}-01`;
}
function agendaDayIndexMonday_(dateText) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText || ''));
    if (!m) return 0;
    const dow = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0)).getUTCDay();
    return dow === 0 ? 6 : dow - 1;
}
function agendaMonthTitle_(dateText) {
    const d = parseDateSafe(agendaMonthStart_(dateText));
    if (!d) return '';
    const text = new Intl.DateTimeFormat('es-CO', {
        timeZone: GMS_DISPLAY_TIMEZONE,
        month: 'long', year: 'numeric'
    }).format(d);
    return text.charAt(0).toUpperCase() + text.slice(1);
}
function agendaShortDayTitle_(dateText) {
    const d = parseDateSafe(dateText);
    if (!d) return '';
    const weekday = new Intl.DateTimeFormat('es-CO', {
        timeZone: GMS_DISPLAY_TIMEZONE,
        weekday: 'short'
    }).format(d).replace('.', '');
    const day = new Intl.DateTimeFormat('es-CO', {
        timeZone: GMS_DISPLAY_TIMEZONE,
        day: 'numeric'
    }).format(d);
    return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)} ${day}`;
}
function agendaBookingDate_(booking) {
    return toInputDate(booking && booking.fecha_inicio ? booking.fecha_inicio : '');
}
function agendaIsCancelled_(booking) {
    return ['CANCELADA', 'NO_ASISTIO'].includes(String((booking && booking.estado) || '').toUpperCase());
}
function agendaPeriodStats_(items) {
    const rows = items || [];
    return {
        validas: rows.filter(row => !agendaIsCancelled_(row)).length,
        pendientes: rows.filter(row => String(row.estado || '').toUpperCase() === 'PENDIENTE').length,
        confirmadas: rows.filter(row => String(row.estado || '').toUpperCase() === 'CONFIRMADA').length,
        descartadas: rows.filter(agendaIsCancelled_).length
    };
}
function agendaSummaryHtml_(items) {
    const s = agendaPeriodStats_(items);
    return `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px">
      <span class="badge">${formatNumber(s.validas)} reservas válidas</span>
      ${s.pendientes ? `<span class="badge">${formatNumber(s.pendientes)} pendientes</span>` : ''}
      ${s.confirmadas ? `<span class="badge badge-yellow">${formatNumber(s.confirmadas)} confirmadas</span>` : ''}
      ${s.descartadas ? `<span class="badge">${formatNumber(s.descartadas)} canceladas / no asistió</span>` : ''}
    </div>`;
}
function agendaMiniBookingHtml_(booking, serviceMap, dateText) {
    const service = serviceMap[booking.servicio_principal_id] || booking.servicio_principal_id || 'Servicio';
    const cancelled = agendaIsCancelled_(booking);
    return `<button type="button" onclick="return GMSBusy.run(this,event,()=>(navigate('agenda',{date:'${escapeHtml(dateText)}',view:'day'},false)))" style="width:100%;text-align:left;border:1px solid var(--border);background:${cancelled ? 'rgba(255,255,255,.025)' : 'rgba(255,204,0,.055)'};border-radius:10px;padding:8px 9px;color:var(--text);cursor:pointer;display:block">
      <div style="display:flex;align-items:center;gap:7px;justify-content:space-between">
        <strong style="font-size:11px">${escapeHtml(formatTime(booking.fecha_inicio))}</strong>
        <span style="font-size:9px;color:var(--muted);text-transform:uppercase">${escapeHtml(booking.estado || '')}</span>
      </div>
      <div style="font-size:11px;font-weight:750;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(booking.nombre_contacto || 'Cliente')}</div>
      <div style="font-size:9.5px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(service)}</div>
    </button>`;
}
function agendaWeekHtml_(startDate, items, serviceMap) {
    const today = toInputDate(new Date());
    const byDay = {};
    (items || []).forEach(item => {
        const key = agendaBookingDate_(item);
        if (!byDay[key]) byDay[key] = [];
        byDay[key].push(item);
    });
    const days = Array.from({ length: 7 }, (_, i) => gmsShiftDateOnly(startDate, i));
    return `<div style="overflow-x:auto;padding-bottom:5px">
      <div style="display:grid;grid-template-columns:repeat(7,minmax(190px,1fr));gap:10px;min-width:980px">
        ${days.map(day => {
            const all = (byDay[day] || []).slice().sort((a, b) => new Date(a.fecha_inicio) - new Date(b.fecha_inicio));
            const valid = all.filter(row => !agendaIsCancelled_(row));
            const discarded = all.length - valid.length;
            const isToday = day === today;
            return `<section class="card" style="overflow:hidden;${isToday ? 'border-color:rgba(255,204,0,.65);box-shadow:0 0 0 1px rgba(255,204,0,.12) inset' : ''}">
              <div style="padding:11px 12px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:8px">
                <div><strong style="font-size:12px">${escapeHtml(agendaShortDayTitle_(day))}</strong>${isToday ? '<div style="font-size:9px;color:var(--yellow);margin-top:2px">HOY</div>' : ''}</div>
                <span class="badge ${valid.length ? 'badge-yellow' : ''}">${valid.length}</span>
              </div>
              <div style="padding:9px;display:grid;gap:7px;min-height:92px">
                ${valid.length ? valid.map(item => agendaMiniBookingHtml_(item, serviceMap, day)).join('') : '<div style="display:grid;place-items:center;min-height:70px;color:var(--muted);font-size:10px">Sin reservas</div>'}
              </div>
              <div style="padding:8px 10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:6px">
                <small style="color:var(--muted);font-size:9px">${discarded ? `${discarded} cancelada(s)` : '—'}</small>
                <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(navigate('agenda',{date:'${day}',view:'day'},false)))">Ver día</button>
              </div>
            </section>`;
        }).join('')}
      </div>
    </div>`;
}
function agendaMonthHtml_(anchorDate, items, serviceMap) {
    const monthStart = agendaMonthStart_(anchorDate);
    const monthEnd = agendaMonthEnd_(anchorDate);
    const today = toInputDate(new Date());
    const firstOffset = agendaDayIndexMonday_(monthStart);
    const byDay = {};
    (items || []).forEach(item => {
        const key = agendaBookingDate_(item);
        if (!byDay[key]) byDay[key] = [];
        byDay[key].push(item);
    });
    const numberOfDays = Number(monthEnd.slice(8, 10));
    const cells = [];
    for (let i = 0; i < firstOffset; i += 1) cells.push('');
    for (let day = 1; day <= numberOfDays; day += 1) {
        cells.push(`${monthStart.slice(0, 8)}${String(day).padStart(2, '0')}`);
    }
    while (cells.length % 7 !== 0) cells.push('');

    const labels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    return `<div style="overflow-x:auto;padding-bottom:6px">
      <div style="min-width:840px">
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:7px;margin-bottom:7px">
          ${labels.map(label => `<div style="padding:5px 8px;color:var(--muted);font-size:10px;font-weight:800;text-align:center;text-transform:uppercase">${label}</div>`).join('')}
        </div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:7px">
          ${cells.map(day => {
              if (!day) return '<div style="min-height:118px;border:1px dashed rgba(255,255,255,.04);border-radius:12px"></div>';
              const all = (byDay[day] || []).slice().sort((a, b) => new Date(a.fecha_inicio) - new Date(b.fecha_inicio));
              const valid = all.filter(row => !agendaIsCancelled_(row));
              const discarded = all.length - valid.length;
              const isToday = day === today;
              const visible = valid.slice(0, 3);
              return `<div onclick="return GMSBusy.run(this,event,()=>(navigate('agenda',{date:'${day}',view:'day'},false)))" style="min-height:118px;border:1px solid ${isToday ? 'rgba(255,204,0,.65)' : 'var(--border)'};background:${isToday ? 'rgba(255,204,0,.045)' : 'var(--card)'};border-radius:12px;padding:9px;cursor:pointer;overflow:hidden">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:7px">
                  <strong style="font-size:12px;${isToday ? 'color:var(--yellow)' : ''}">${Number(day.slice(8, 10))}</strong>
                  ${valid.length ? `<span class="badge badge-yellow">${valid.length}</span>` : ''}
                </div>
                <div style="display:grid;gap:5px">
                  ${visible.map(item => {
                      const service = serviceMap[item.servicio_principal_id] || item.servicio_principal_id || 'Servicio';
                      return `<div style="padding:5px 6px;border-radius:8px;background:rgba(255,204,0,.07);border-left:2px solid var(--yellow);overflow:hidden">
                        <div style="font-size:9px;font-weight:800">${escapeHtml(formatTime(item.fecha_inicio))} · ${escapeHtml(item.nombre_contacto || 'Cliente')}</div>
                        <div style="font-size:8px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(service)}</div>
                      </div>`;
                  }).join('')}
                  ${valid.length > 3 ? `<div style="font-size:9px;color:var(--yellow);font-weight:800">+ ${valid.length - 3} más</div>` : ''}
                  ${!valid.length ? '<div style="font-size:9px;color:var(--muted);padding-top:8px">Sin reservas</div>' : ''}
                  ${discarded ? `<div style="font-size:8px;color:var(--muted)">${discarded} cancelada(s) / no asistió</div>` : ''}
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>
    </div>`;
}
function agendaPeriodInfo_(view, anchorDate) {
    if (view === 'week') {
        const start = agendaWeekStart_(anchorDate);
        const end = gmsShiftDateOnly(start, 6);
        return {
            from: start,
            to: end,
            title: `${formatDate(gmsColombiaDateOnlyIso(start))} – ${formatDate(gmsColombiaDateOnlyIso(end))}`,
            subtitle: 'Vista semanal de todas las reservas.'
        };
    }
    if (view === 'month') {
        const start = agendaMonthStart_(anchorDate);
        const end = agendaMonthEnd_(anchorDate);
        return {
            from: start,
            to: end,
            title: agendaMonthTitle_(anchorDate),
            subtitle: 'Vista mensual para localizar reservas rápidamente.'
        };
    }
    return {
        from: anchorDate,
        to: anchorDate,
        title: formatDate(gmsColombiaDateOnlyIso(anchorDate)),
        subtitle: 'Reservas y capacidad operativa del día.'
    };
}
function setAgendaView(view) {
    const dateInput = qs('#agenda-date');
    const date = dateInput && dateInput.value ? dateInput.value : (GMSUI.routeParams.date || toInputDate(new Date()));
    return navigate('agenda', { date, view }, false);
}
function shiftAgendaPeriod(delta) {
    const view = String(GMSUI.routeParams.view || 'day').toLowerCase();
    const input = qs('#agenda-date');
    const date = input && input.value ? input.value : (GMSUI.routeParams.date || toInputDate(new Date()));
    let next = date;
    if (view === 'week') next = gmsShiftDateOnly(date, Number(delta || 0) * 7);
    else if (view === 'month') next = agendaMonthShift_(date, Number(delta || 0));
    else next = gmsShiftDateOnly(date, Number(delta || 0));
    return navigate('agenda', { date: next, view }, false);
}
function shiftAgendaDay(delta) {
    return shiftAgendaPeriod(delta);
}

GMSViews.agenda = async function (params = {}) {
    const date = params.date || GMSUI.routeParams.date || toInputDate(new Date());
    const requestedView = String(params.view || GMSUI.routeParams.view || 'day').toLowerCase();
    const view = ['day', 'week', 'month'].includes(requestedView) ? requestedView : 'day';
    const period = agendaPeriodInfo_(view, date);
    const from = gmsColombiaDayStartIso(period.from);
    const to = gmsColombiaDayEndIso(period.to);

    const [data, serviceData] = await apiBatchRead([
        { action: 'bookings.list', payload: { desde: from, hasta: to }, ttlMs: view === 'day' ? 10000 : 20000 },
        { action: 'services.list', payload: { page: 1, pageSize: 100 }, ttlMs: 300000 },
        { action: 'cylinder.list', payload: {}, ttlMs: 300000 }
    ]);
    const items = (data && data.items) || [];
    const services = rowsOf(serviceData);
    GMSUI.cache.services = { at: Date.now(), data: services };
    const serviceMap = Object.fromEntries(services.map(s => [s.servicio_id, s.nombre]));

    let bodyHtml = '';
    if (view === 'week') {
        bodyHtml = `${agendaSummaryHtml_(items)}${agendaWeekHtml_(period.from, items, serviceMap)}`;
    } else if (view === 'month') {
        bodyHtml = `${agendaSummaryHtml_(items)}${agendaMonthHtml_(date, items, serviceMap)}`;
    } else {
        bodyHtml = items.length
            ? `<div class="agenda-day">${items.map(b => {
                const copy = Object.assign({}, b);
                copy._service = serviceMap[b.servicio_principal_id] || b.servicio_principal_id;
                return bookingCardHtml(copy);
            }).join('')}</div>`
            : emptyState('Sin reservas para este día', 'La disponibilidad está libre según horarios y bloqueos configurados.');
    }

    const prevLabel = view === 'month' ? '← Mes anterior' : view === 'week' ? '← Semana anterior' : '← Día anterior';
    const nextLabel = view === 'month' ? 'Mes siguiente →' : view === 'week' ? 'Semana siguiente →' : 'Día siguiente →';

    setPageContent(`
    ${pageHeader('Agenda', 'Consulta tus reservas por día, semana o mes.', hasPermission('BOOKINGS', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openNewBookingModal()))">+ Nueva reserva</button>` : '')}
    ${hasPermission('BOOKINGS', 'CREATE') ? `<section class="card card-pad" style="margin-bottom:14px;border-top:4px solid var(--yellow);display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
      <div><span class="eyebrow">AGENDA POR WHATSAPP</span><h3 style="margin:4px 0 5px">Enviar enlace privado al cliente</h3><p class="row-secondary" style="margin:0">Tú eliges moto y servicios. El cliente únicamente escoge fecha y horario. El enlace expira y solo sirve una vez.</p></div>
      <button class="btn btn-primary" style="min-height:44px" onclick="return GMSBusy.run(this,event,()=>(openReservationLinkModal()))">🔗 GENERAR ENLACE</button>
    </section>` : ''}

    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px">
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn ${view === 'day' ? 'btn-primary' : ''}" onclick="return GMSBusy.run(this,event,()=>(setAgendaView('day')))">Día</button>
        <button class="btn ${view === 'week' ? 'btn-primary' : ''}" onclick="return GMSBusy.run(this,event,()=>(setAgendaView('week')))">Semana</button>
        <button class="btn ${view === 'month' ? 'btn-primary' : ''}" onclick="return GMSBusy.run(this,event,()=>(setAgendaView('month')))">Mes</button>
      </div>
      <div style="font-size:10px;color:var(--muted)">Toca una reserva o un día para abrir el detalle diario.</div>
    </div>

    <div class="toolbar">
      <button class="btn" onclick="return GMSBusy.run(this,event,()=>(shiftAgendaPeriod(-1)))">${prevLabel}</button>
      <input id="agenda-date" type="date" value="${escapeHtml(date)}" style="max-width:180px">
      <button class="btn" onclick="return GMSBusy.run(this,event,()=>(shiftAgendaPeriod(1)))">${nextLabel}</button>
      <div class="toolbar-spacer"></div>
      <button class="btn" onclick="return GMSBusy.run(this,event,()=>(navigate('agenda',{date:toInputDate(new Date()),view:'${view}'},false)))">Hoy</button>
    </div>

    <section class="card">
      <div class="card-head"><div><h3>${escapeHtml(period.title)}</h3><p>${escapeHtml(period.subtitle)} · ${formatNumber(items.length)} registro(s)</p></div></div>
      <div class="card-body">${bodyHtml}</div>
    </section>`);

    const dateInput = qs('#agenda-date');
    if (dateInput) {
        dateInput.addEventListener('change', e => navigate('agenda', { date: e.target.value, view }, false));
    }
};

async function openNewBookingModal() {
    const [services, cylinderCategories] = await Promise.all([
        getServices(),
        apiRead('cylinder.list', {}, { ttlMs: 300000 })
    ]);

    const activeServices = services.filter(service => service.estado === 'ACTIVO');
    const mainServices = activeServices.filter(service => service.tipo !== 'ADICIONAL');
    const additionalServices = activeServices.filter(service => service.tipo === 'ADICIONAL');
    const categoryMap = Object.fromEntries(
        (cylinderCategories || []).map(category => [
            category.categoria_cilindrada_id,
            category
        ])
    );

    const formId = `booking-form-${Date.now()}`;
    let selected = null;
    let searchTimer = null;
    let availabilityTimer = null;

    const classifyLocal = cc => {
        const value = Number(cc || 0);

        return (cylinderCategories || []).find(category => {
            const min = Number(category.cc_min || 0);
            const max = category.cc_max === '' || category.cc_max === null
                ? Number.POSITIVE_INFINITY
                : Number(category.cc_max);

            return value >= min && value <= max;
        }) || null;
    };

    openModal({
        title: 'Nueva reserva',
        subtitle: 'Busca al cliente o la moto. Si ya existe, GMS CONTROL completa los datos automáticamente.',
        size: 'lg',
        closeOnBackdrop: false,
        body: `<form id="${formId}" class="grid booking-fast-form">
          <section class="card card-pad">
            <label class="field">
              <span>Cliente o motocicleta</span>
              <input
                id="booking-contact-search"
                type="search"
                autocomplete="off"
                placeholder="Placa, celular o nombre"
              >
            </label>

            <div id="booking-contact-results" class="quick-search-results"></div>
            <div id="booking-contact-selected" class="quick-selected" hidden></div>

            <button class="btn btn-sm" type="button" id="booking-new-contact">
              + Cliente / moto nueva
            </button>
          </section>

          <section id="booking-new-data" class="card card-pad" hidden>
            <div id="booking-client-fields" class="form-grid">
              ${fieldHtml({
                  name: 'nombre_contacto',
                  label: 'Nombre',
                  required: false
              })}

              ${fieldHtml({
                  name: 'telefono_contacto',
                  label: 'Celular / WhatsApp',
                  type: 'tel',
                  required: false
              })}
            </div>

            <div class="form-grid" style="margin-top:12px">
              ${fieldHtml({
                  name: 'placa_contacto',
                  label: 'Placa'
              })}

              ${fieldHtml({
                  name: 'marca_contacto',
                  label: 'Marca',
                  required: false
              })}

              ${fieldHtml({
                  name: 'modelo_contacto',
                  label: 'Línea / modelo',
                  required: false
              })}

              ${fieldHtml({
                  name: 'cilindraje_contacto',
                  label: 'Cilindraje',
                  type: 'number',
                  min: 1,
                  required: false
              })}
            </div>
          </section>

          <section class="card card-pad">
            <div class="form-grid">
              ${fieldHtml({
                  name: 'servicio_principal_id',
                  label: 'Servicio principal',
                  type: 'select',
                  options: optionList(
                      mainServices,
                      'servicio_id',
                      service => service.nombre
                  ),
                  required: true,
                  span: 2
              })}
            </div>

            ${additionalServices.length
                ? `<div style="margin-top:16px">
                    <span class="field-label">Adicionales opcionales</span>
                    <div class="quick-addons" id="booking-addons">
                      ${additionalServices.map(service => `
                        <label class="quick-addon">
                          <input
                            type="checkbox"
                            name="adicionales"
                            value="${escapeHtml(service.servicio_id)}"
                          >
                          <span>
                            <strong>${escapeHtml(service.nombre)}</strong>
                            <small data-booking-addon-price="${escapeHtml(service.servicio_id)}">
                              Selecciona la moto para ver precio
                            </small>
                          </span>
                        </label>
                      `).join('')}
                    </div>
                  </div>`
                : ''}

            <div id="booking-price-summary" class="quick-price-summary">
              Selecciona una motocicleta y un servicio.
            </div>
            <div id="booking-benefits" style="margin-top:12px"><div class="row-secondary">Selecciona un cliente existente para consultar membresías y beneficios.</div></div>
          </section>

          <section class="card card-pad">
            <div class="form-grid">
              ${fieldHtml({
                  name: 'fecha',
                  label: 'Fecha',
                  type: 'date',
                  required: true
              }, toInputDate(new Date()))}

              ${fieldHtml({
                  name: 'duracion_min',
                  label: 'Espacio estimado',
                  type: 'number',
                  min: 15,
                  max: 600,
                  step: 15,
                  required: true,
                  help: 'Solo reserva espacio en agenda. El tiempo real se mide aparte.'
              }, 60)}
            </div>

            <div class="duration-presets" id="booking-duration-presets">
              <button type="button" class="btn btn-sm" data-duration="60">1 h</button>
              <button type="button" class="btn btn-sm" data-duration="90">1 h 30</button>
              <button type="button" class="btn btn-sm" data-duration="120">2 h</button>
              <button type="button" class="btn btn-sm" data-duration="180">3 h</button>
              <button type="button" class="btn btn-sm" data-duration="240">4 h</button>
            </div>

            <div class="booking-availability-head">
              <div>
                <strong>Horarios disponibles</strong>
                <div class="row-secondary" id="booking-availability-info">
                  Selecciona servicio, fecha y duración.
                </div>
              </div>

              <button class="btn btn-sm" type="button" id="booking-check-slots">
                Actualizar horarios
              </button>
            </div>

            <input type="hidden" name="fecha_inicio" id="booking-slot-value">

            <div id="booking-slots" class="booking-slots">
              <div class="quick-search-empty">
                Los horarios aparecerán aquí.
              </div>
            </div>
          </section>

          <details class="card advanced-details">
            <summary>Nota para la reserva (opcional)</summary>
            <div class="card-body">
              ${fieldHtml({
                  name: 'notas_cliente',
                  label: 'Observaciones',
                  type: 'textarea',
                  span: 2
              })}
            </div>
          </details>
        </form>`,
        footer: `
          <button class="btn" data-close-modal>Cancelar</button>
          <button
            class="btn btn-primary"
            id="booking-submit"
            form="${formId}"
            type="submit"
            disabled
          >
            CREAR RESERVA
          </button>
        `
    });

    const form = qs(`#${formId}`);
    const search = qs('#booking-contact-search');
    const results = qs('#booking-contact-results');
    const selectedBox = qs('#booking-contact-selected');
    const newData = qs('#booking-new-data');
    const clientFields = qs('#booking-client-fields');
    const serviceSelect = form.elements.servicio_principal_id;
    const durationInput = form.elements.duracion_min;
    const dateInput = form.elements.fecha;
    const slotValue = qs('#booking-slot-value');
    const slotBox = qs('#booking-slots');
    const infoBox = qs('#booking-availability-info');
    const submitButton = qs('#booking-submit');
    const benefitsBox = qs('#booking-benefits');

    const currentCategory = () => {
        if (selected && selected.categoria_cilindrada_id) {
            return categoryMap[selected.categoria_cilindrada_id] || null;
        }
        if (selected && selected.tipo === 'MOTO' && selected.cilindraje_cc) {
            return classifyLocal(selected.cilindraje_cc);
        }
        return classifyLocal(form.elements.cilindraje_contacto.value);
    };

    const hasContactReady = () => {
        if (selected && selected.tipo === 'MOTO') return true;

        if (selected && selected.tipo === 'CLIENTE') {
            return Boolean(
                form.elements.marca_contacto.value &&
                form.elements.modelo_contacto.value &&
                form.elements.cilindraje_contacto.value
            );
        }

        return Boolean(
            form.elements.nombre_contacto.value &&
            form.elements.telefono_contacto.value &&
            form.elements.marca_contacto.value &&
            form.elements.modelo_contacto.value &&
            form.elements.cilindraje_contacto.value
        );
    };

    const updateSubmitState = () => {
        submitButton.disabled = !(
            hasContactReady() &&
            serviceSelect.value &&
            slotValue.value
        );
    };

    const clearSlots = message => {
        slotValue.value = '';
        slotBox.innerHTML = `
          <div class="quick-search-empty">
            ${escapeHtml(message || 'Consulta los horarios disponibles.')}
          </div>
        `;
        updateSubmitState();
    };

    const updatePriceSummary = async () => {
        const category = currentCategory();
        const service = mainServices.find(
            item => item.servicio_id === serviceSelect.value
        );

        if (!service || !category) {
            qs('#booking-price-summary').textContent =
                'Selecciona una motocicleta y un servicio.';

            qsa('[data-booking-addon-price]', form).forEach(element => {
                element.textContent = 'Selecciona la moto para ver precio';
            });

            return;
        }

        const categoryId = category.categoria_cilindrada_id;
        const mainPrice = await getServicePriceUI(service, categoryId);
        let total = mainPrice;

        const addonInputs = qsa('input[name="adicionales"]', form);
        for (const input of addonInputs) {
            const additional = additionalServices.find(
                item => item.servicio_id === input.value
            );
            const price = await getServicePriceUI(additional, categoryId);
            const label = qs(`[data-booking-addon-price="${input.value}"]`, form);
            if (label) label.textContent = formatMoney(price);
            if (input.checked) total += price;
        }

        const motoText = selected && selected.tipo === 'MOTO'
            ? `${selected.placa || 'Sin placa'} · ${selected.marca || ''} ${selected.linea_modelo || ''}`
            : `${form.elements.placa_contacto.value || 'Sin placa'} · ${form.elements.marca_contacto.value || ''} ${form.elements.modelo_contacto.value || ''}`;

        qs('#booking-price-summary').innerHTML = `
          <strong>${escapeHtml(motoText.trim())}</strong>
          <span>${escapeHtml(category.nombre)} · ${escapeHtml(service.nombre)}</span>
          ${benefitPreviewHtmlUI(benefitsBox, 'booking_benefit_mode', total, mainPrice)}
        `;
    };

    benefitsBox.addEventListener('gmsbenefitchange', updatePriceSummary);

    const selectedContactHtml = item => {
        if (item.tipo === 'MOTO') {
            const category = item.categoria_cilindrada_id
                ? categoryMap[item.categoria_cilindrada_id]
                : classifyLocal(item.cilindraje_cc);

            return `
              <div>
                <strong>${escapeHtml(item.cliente || 'Cliente')}</strong>
                <span>${escapeHtml(item.telefono || '')}</span>
              </div>
              <div>
                <strong>${escapeHtml(item.placa || 'Sin placa')} · ${escapeHtml(`${item.marca || ''} ${item.linea_modelo || ''}`.trim())}</strong>
                <span>${escapeHtml(item.cilindraje_cc || '')} cc${category ? ` · ${escapeHtml(category.nombre)}` : ''}</span>
              </div>
              <button type="button" class="btn btn-sm" id="booking-contact-clear">
                Cambiar
              </button>
            `;
        }

        return `
          <div>
            <strong>${escapeHtml(item.cliente || item.label || 'Cliente')}</strong>
            <span>${escapeHtml(item.telefono || item.secondary || '')}</span>
          </div>
          <div>
            <strong>Registrar motocicleta</strong>
            <span>Completa únicamente los datos de la moto.</span>
          </div>
          <button type="button" class="btn btn-sm" id="booking-contact-clear">
            Cambiar
          </button>
        `;
    };

    const refreshBookingBenefits = async () => {
        const clientId = selected && selected.cliente_id ? selected.cliente_id : '';
        await renderClientBenefitChooserUI(benefitsBox, clientId, serviceSelect.value, 'booking_benefit_mode');
    };

    const selectResult = item => {
        selected = item;
        results.innerHTML = '';
        search.value = item.tipo === 'MOTO'
            ? item.placa || item.label
            : item.cliente || item.label;

        selectedBox.hidden = false;
        selectedBox.innerHTML = selectedContactHtml(item);

        if (item.tipo === 'CLIENTE') {
            newData.hidden = false;
            clientFields.hidden = true;

            form.elements.nombre_contacto.value = item.cliente || '';
            form.elements.telefono_contacto.value = item.telefono || '';
            form.elements.placa_contacto.value = '';
            form.elements.marca_contacto.value = '';
            form.elements.modelo_contacto.value = '';
            form.elements.cilindraje_contacto.value = '';
        } else {
            newData.hidden = true;
            clientFields.hidden = false;

            form.elements.nombre_contacto.value = item.cliente || '';
            form.elements.telefono_contacto.value = item.telefono || '';
            form.elements.placa_contacto.value = item.placa || '';
            form.elements.marca_contacto.value = item.marca || '';
            form.elements.modelo_contacto.value = item.linea_modelo || '';
            form.elements.cilindraje_contacto.value = item.cilindraje_cc || '';
        }

        qs('#booking-contact-clear').addEventListener('click', GMSBusy.handler(() => {
            selected = null;
            selectedBox.hidden = true;
            search.value = '';
            newData.hidden = true;
            clientFields.hidden = false;

            [
                'nombre_contacto',
                'telefono_contacto',
                'placa_contacto',
                'marca_contacto',
                'modelo_contacto',
                'cilindraje_contacto'
            ].forEach(name => {
                form.elements[name].value = '';
            });

            updatePriceSummary();
            renderClientBenefitChooserUI(benefitsBox, '', serviceSelect.value, 'booking_benefit_mode');
            clearSlots('Selecciona nuevamente los datos de la reserva.');
            search.focus();
        }));

        updatePriceSummary();
        updateSubmitState();
        refreshBookingBenefits();
    };

    search.addEventListener('input', () => {
        selected = null;
        selectedBox.hidden = true;
        renderClientBenefitChooserUI(benefitsBox, '', serviceSelect.value, 'booking_benefit_mode');
        clearTimeout(searchTimer);

        const q = search.value.trim();

        if (q.length < 2) {
            results.innerHTML = '';
            return;
        }

        searchTimer = setTimeout(async () => {
            try {
                const data = await fastContactSearch_(q);

                const items = data.items || [];

                results.innerHTML = items.length
                    ? items.map((item, index) => `
                        <button
                          type="button"
                          class="quick-search-item"
                          data-booking-contact-index="${index}"
                        >
                          <strong>${escapeHtml(item.label)}</strong>
                          <span>${escapeHtml(item.secondary || '')}</span>
                        </button>
                      `).join('')
                    : `
                      <div class="quick-search-empty">
                        No encontramos coincidencias. Puedes registrar cliente y moto nueva aquí mismo.
                      </div>
                    `;

                qsa('[data-booking-contact-index]', results).forEach(button => {
                    button.addEventListener('click', GMSBusy.handler(() => {
                        selectResult(
                            items[Number(button.dataset.bookingContactIndex)]
                        );
                    }));
                });
            } catch (error) {
                results.innerHTML = `
                  <div class="quick-search-empty">
                    ${escapeHtml(error.message)}
                  </div>
                `;
            }
        }, 120);
    });

    qs('#booking-new-contact').addEventListener('click', GMSBusy.handler(() => {
        selected = null;
        results.innerHTML = '';
        selectedBox.hidden = true;
        search.value = '';

        newData.hidden = false;
        clientFields.hidden = false;

        [
            'nombre_contacto',
            'telefono_contacto',
            'placa_contacto',
            'marca_contacto',
            'modelo_contacto',
            'cilindraje_contacto'
        ].forEach(name => {
            form.elements[name].value = '';
        });

        form.elements.nombre_contacto.focus();
        updatePriceSummary();
        renderClientBenefitChooserUI(benefitsBox, '', serviceSelect.value, 'booking_benefit_mode');
        clearSlots('Completa cliente, moto, servicio y fecha.');
    }));

    const selectedAdditionalIds = () =>
        qsa('input[name="adicionales"]:checked', form).map(
            input => input.value
        );

    const refreshAvailability = async (showErrors = false) => {
        clearTimeout(availabilityTimer);

        const serviceId = serviceSelect.value;
        const date = dateInput.value;
        const duration = Number(durationInput.value || 0);

        if (!serviceId || !date || !duration) {
            infoBox.textContent =
                'Selecciona servicio, fecha y duración.';
            clearSlots('Faltan datos para consultar disponibilidad.');
            return;
        }

        infoBox.textContent = 'Consultando disponibilidad…';
        slotBox.innerHTML = `
          <div class="quick-search-empty">
            Consultando horarios…
          </div>
        `;
        slotValue.value = '';
        updateSubmitState();

        try {
            const data = await apiCall(
                'bookings.availability',
                {
                    fecha: gmsColombiaDateOnlyIso(date),
                    servicio_id: serviceId,
                    adicionales: selectedAdditionalIds(),
                    duracion_min: duration
                },
                { silent: true }
            );

            const slots = data.slots || [];

            if (!slots.length) {
                infoBox.textContent = data.message ||
                    'No hay horarios disponibles.';

                slotBox.innerHTML = `
                  <div class="booking-no-slots">
                    <strong>Sin horarios disponibles</strong>
                    <span>${escapeHtml(
                        data.message ||
                        'Prueba otra fecha o modifica la duración estimada.'
                    )}</span>
                  </div>
                `;

                if (showErrors) {
                    toast(
                        data.message ||
                        'No hay horarios disponibles para esta configuración.',
                        'error'
                    );
                }

                return;
            }

            infoBox.textContent =
                `${slots.length} horarios · ${data.horario_apertura || ''}–${data.horario_cierre || ''} · ${duration} min`;

            slotBox.innerHTML = slots.map(item => `
              <button
                type="button"
                class="booking-slot-btn"
                data-booking-slot="${escapeHtml(item.inicio)}"
              >
                <strong>${formatTime(item.inicio)}</strong>
                <span>hasta ${formatTime(item.fin)}</span>
              </button>
            `).join('');

            qsa('[data-booking-slot]', slotBox).forEach(button => {
                button.addEventListener('click', GMSBusy.handler(() => {
                    qsa('[data-booking-slot]', slotBox).forEach(item => {
                        item.classList.remove('is-selected');
                    });

                    button.classList.add('is-selected');
                    slotValue.value = button.dataset.bookingSlot;
                    updateSubmitState();
                }));
            });
        } catch (error) {
            infoBox.textContent = 'No fue posible consultar horarios.';
            slotBox.innerHTML = `
              <div class="booking-no-slots">
                <strong>Error al consultar</strong>
                <span>${escapeHtml(error.message)}</span>
              </div>
            `;

            if (showErrors) {
                toast(error.message, 'error');
            }
        }
    };

    const scheduleAvailabilityRefresh = () => {
        clearSlots('Actualizando disponibilidad…');

        clearTimeout(availabilityTimer);
        availabilityTimer = setTimeout(
            () => refreshAvailability(false),
            220
        );
    };

    serviceSelect.addEventListener('change', () => {
        const service = mainServices.find(
            item => item.servicio_id === serviceSelect.value
        );

        if (
            service &&
            Number(service.duracion_total_min || 0) > 0 &&
            !durationInput.dataset.userEdited
        ) {
            durationInput.value = Number(service.duracion_total_min);
        }

        updatePriceSummary();
        refreshBookingBenefits();
        scheduleAvailabilityRefresh();
    });

    durationInput.addEventListener('input', () => {
        durationInput.dataset.userEdited = '1';
        scheduleAvailabilityRefresh();
    });

    dateInput.addEventListener(
        'change',
        scheduleAvailabilityRefresh
    );

    qsa('[data-duration]', form).forEach(button => {
        button.addEventListener('click', GMSBusy.handler(() => {
            durationInput.value = button.dataset.duration;
            durationInput.dataset.userEdited = '1';
            scheduleAvailabilityRefresh();
        }));
    });

    qsa('input[name="adicionales"]', form).forEach(input => {
        input.addEventListener('change', () => {
            updatePriceSummary();
            scheduleAvailabilityRefresh();
        });
    });

    [
        'nombre_contacto',
        'telefono_contacto',
        'placa_contacto',
        'marca_contacto',
        'modelo_contacto',
        'cilindraje_contacto'
    ].forEach(name => {
        form.elements[name].addEventListener('input', () => {
            updatePriceSummary();
            updateSubmitState();
        });
    });

    qs('#booking-check-slots').addEventListener(
        'click',
        GMSBusy.handler(() => refreshAvailability(true))
    );

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();

        if (!slotValue.value) {
            toast('Selecciona un horario disponible.', 'error');
            return;
        }

        const payload = readForm(form);
        payload.fecha_inicio = gmsColombiaDateTimeIso(slotValue.value);
        payload.adicionales = selectedAdditionalIds();

        delete payload.fecha;

        if (selected && selected.tipo === 'MOTO') {
            payload.cliente_id = selected.cliente_id;
            payload.moto_id = selected.moto_id;
        } else if (selected && selected.tipo === 'CLIENTE') {
            payload.cliente_id = selected.cliente_id;
            payload.registrar_moto = true;

            if (
                !payload.marca_contacto ||
                !payload.modelo_contacto ||
                !payload.cilindraje_contacto
            ) {
                toast(
                    'Completa marca, modelo y cilindraje de la nueva motocicleta.',
                    'error'
                );
                return;
            }
        } else {
            payload.registrar_cliente = true;
            payload.registrar_moto = true;

            if (
                !payload.nombre_contacto ||
                !payload.telefono_contacto ||
                !payload.marca_contacto ||
                !payload.modelo_contacto ||
                !payload.cilindraje_contacto
            ) {
                toast(
                    'Busca un cliente existente o completa los datos mínimos del cliente y la motocicleta.',
                    'error'
                );
                return;
            }
        }

        const category = currentCategory();
        if (category) {
            payload.categoria_cilindrada_id =
                category.categoria_cilindrada_id;
        }

        try {
            const benefitChoice = (qs('input[name="booking_benefit_mode"]:checked', form) || {}).value || 'NORMAL';
            let selectedDiscountType = 'PORCENTAJE';
            let selectedDiscountValue = 0;
            if (benefitChoice === 'DISC') {
                const typeInput = form.elements['booking_benefit_mode_discount_type'];
                const valueInput = form.elements['booking_benefit_mode_discount_value'];
                selectedDiscountType = String(typeInput && typeInput.value || 'PORCENTAJE').toUpperCase();
                selectedDiscountValue = Number(valueInput && valueInput.value || 0);
                if (!(selectedDiscountValue > 0)) { toast('Escribe un valor de descuento mayor que cero.','error'); return; }
                if (selectedDiscountType === 'PORCENTAJE' && selectedDiscountValue > 100) { toast('El descuento porcentual no puede superar 100%.','error'); return; }
            }
            const data = await apiCall(
                'bookings.create',
                payload,
                { requestId: requestId('BOOK') }
            );

            if (data && data.reserva && (data.reserva.cliente_id || payload.cliente_id)) {
                const benefitPayload = { reserva_id: data.reserva.reserva_id, cliente_id: data.reserva.cliente_id || payload.cliente_id };
                if (benefitChoice.indexOf('MEM:') === 0) benefitPayload.membresia_id = benefitChoice.slice(4);
                if (benefitChoice.indexOf('ALI:') === 0) benefitPayload.alianza_beneficio_id = benefitChoice.slice(4);
                if (benefitChoice === 'DISC') {
                    benefitPayload.descuento_tipo = selectedDiscountType; if (selectedDiscountType === 'MONTO') benefitPayload.descuento_monto = selectedDiscountValue; else benefitPayload.descuento_pct = selectedDiscountValue; benefitPayload.descuento_origen = 'MANUAL'; benefitPayload.descuento_nombre = 'Descuento agendado';
                }
                if (benefitChoice !== 'NORMAL') await apiCall('benefits.booking.select', benefitPayload, { requestId: requestId('BKBEN') });
            }

            closeModal();
            invalidateData('dashboard');

            toast(
                `Reserva ${data.reserva.reserva_id} creada.`,
                'success'
            );

            navigate(
                'agenda',
                {
                    date: toInputDate(data.reserva.fecha_inicio)
                },
                false
            );
        } catch (error) {
            toast(error.message, 'error');
        }
    }));

    /*
     * Primera consulta automática: si ya existe servicio por defecto,
     * la agenda no obliga a pulsar "Consultar horarios" cada vez.
     */
    setTimeout(() => {
        if (serviceSelect.value) {
            scheduleAvailabilityRefresh();
        }
    }, 50);
}


/* =========================================================
 * R22 · ENLACES PRIVADOS DE RESERVA
 * ======================================================= */
async function gmsCopyText_(text, successMessage = 'Copiado.') {
    const value = String(text || '');
    try {
        await navigator.clipboard.writeText(value);
        toast(successMessage, 'success');
        return true;
    } catch (_) {
        const area = document.createElement('textarea');
        area.value = value;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
        area.remove();
        toast(ok ? successMessage : 'No fue posible copiar automáticamente.', ok ? 'success' : 'error');
        return ok;
    }
}

function gmsOpenWhatsapp_(phone, message) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) {
        toast('Este cliente no tiene WhatsApp registrado.', 'error');
        return;
    }
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(String(message || ''))}`, '_blank', 'noopener');
}

async function openReservationLinkModal() {
    // Respuesta visual inmediata: no dejamos el botón aparentemente congelado
    // mientras Apps Script entrega catálogos la primera vez.
    openModal({
        title: 'Crear enlace privado',
        subtitle: 'Preparando cliente, servicios y precios…',
        size: 'lg',
        closeOnBackdrop: false,
        body: `<section class="card card-pad"><div class="quick-search-empty"><strong>Preparando enlace de agenda…</strong><br><span>Esto solo debe tardar la primera vez; luego los catálogos quedan en caché.</span></div></section>`,
        footer: false
    });
    let services;
    try {
        services = await getServices();
    } catch (error) {
        openModal({
            title: 'No fue posible preparar el enlace',
            body: `<section class="card card-pad"><strong>${escapeHtml(error.message || 'Error de comunicación.')}</strong></section>`,
            footer: `<button class="btn" data-close-modal>Cerrar</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openReservationLinkModal()))">Reintentar</button>`
        });
        return;
    }
    const activeServices = services.filter(service => service.estado === 'ACTIVO');
    const mainServices = activeServices.filter(service => String(service.tipo || '').toUpperCase() !== 'ADICIONAL');
    const additionalServices = activeServices.filter(service => String(service.tipo || '').toUpperCase() === 'ADICIONAL');
    const formId = `reservation-link-form-${Date.now()}`;
    let selected = null;
    let searchTimer = null;

    openModal({
        title: 'Crear enlace privado',
        subtitle: 'Tú defines cliente, moto y servicios; el cliente solo elige el horario.',
        size: 'lg',
        closeOnBackdrop: false,
        body: `<form id="${formId}" class="grid">
          <section class="card card-pad">
            <div style="display:flex;gap:12px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap">
              <div><strong>1. Cliente y motocicleta</strong><div class="row-secondary">Busca por nombre, celular o placa y selecciona la moto exacta.</div></div>
              <span class="badge badge-yellow">PRIVADO · 1 USO</span>
            </div>
            <label class="field" style="margin-top:14px"><span>Buscar</span><input id="reservation-link-search" type="search" autocomplete="off" placeholder="Nombre, celular o placa"></label>
            <div id="reservation-link-results" class="quick-search-results"></div>
            <div id="reservation-link-selected" class="quick-selected" hidden></div>
          </section>

          <section class="card card-pad">
            <strong>2. Servicios</strong>
            <div class="row-secondary" style="margin:4px 0 12px">El cliente verá estos servicios bloqueados y únicamente podrá elegir fecha y hora.</div>
            <div class="form-grid">
              ${fieldHtml({
                  name: 'servicio_principal_id',
                  label: 'Servicio principal',
                  type: 'select',
                  options: optionList(mainServices, 'servicio_id', service => service.nombre),
                  required: true,
                  span: 2
              })}
            </div>
            ${additionalServices.length ? `<div style="margin-top:14px"><span class="field-label">Adicionales incluidos</span><div class="quick-addons">${additionalServices.map(service => `
              <label class="quick-addon"><input type="checkbox" name="reservation_link_addons" value="${escapeHtml(service.servicio_id)}"><span><strong>${escapeHtml(service.nombre)}</strong><small data-reservation-link-addon-price="${escapeHtml(service.servicio_id)}">Opcional</small></span></label>
            `).join('')}</div></div>` : ''}
            <div id="reservation-link-price" class="quick-price-summary" style="margin-top:12px">Selecciona una motocicleta y un servicio.</div>
          </section>

          <section class="card card-pad">
            <strong>3. Vigencia del enlace</strong>
            <div class="row-secondary" style="margin:4px 0 12px">Al confirmar una reserva el enlace se desactiva inmediatamente.</div>
            <label class="field"><span>Tiempo disponible</span><select name="ttl_min"><option value="15">15 minutos</option><option value="30" selected>30 minutos</option><option value="60">1 hora</option><option value="120">2 horas</option></select></label>
          </section>
        </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" id="reservation-link-submit" form="${formId}" type="submit" disabled>GENERAR ENLACE</button>`
    });

    const form = qs(`#${formId}`);
    const search = qs('#reservation-link-search');
    const results = qs('#reservation-link-results');
    const selectedBox = qs('#reservation-link-selected');
    const submit = qs('#reservation-link-submit');
    const serviceSelect = form.elements.servicio_principal_id;

    const updateSubmit = () => {
        submit.disabled = !(selected && selected.tipo === 'MOTO' && serviceSelect.value);
    };

    const updatePrice = () => {
        const box = qs('#reservation-link-price');
        if (!box) return;
        if (!selected || selected.tipo !== 'MOTO' || !serviceSelect.value) {
            box.textContent = 'Selecciona una motocicleta y un servicio.';
            return;
        }
        const main = mainServices.find(x => x.servicio_id === serviceSelect.value);
        const addons = qsa('input[name="reservation_link_addons"]:checked', form)
            .map(input => additionalServices.find(x => x.servicio_id === input.value))
            .filter(Boolean);
        const names = [main].concat(addons).filter(Boolean).map(x => x.nombre);
        box.innerHTML = `<strong>${escapeHtml(`${selected.placa || 'Sin placa'} · ${selected.marca || ''} ${selected.linea_modelo || ''}`.trim())}</strong><span>${escapeHtml(names.join(' + '))}</span><small style="display:block;margin-top:5px" class="row-secondary">El valor exacto se valida al generar el enlace según la cilindrada de la moto.</small>`;
    };

    const chooseMoto = item => {
        selected = item;
        results.innerHTML = '';
        search.value = item.placa || item.label || item.cliente || '';
        selectedBox.hidden = false;
        selectedBox.innerHTML = `<div><strong>${escapeHtml(item.cliente || 'Cliente')}</strong><span>${escapeHtml(item.telefono || '')}</span></div><div><strong>${escapeHtml(item.placa || 'Sin placa')} · ${escapeHtml(`${item.marca || ''} ${item.linea_modelo || ''}`.trim())}</strong><span>${escapeHtml(item.cilindraje_cc || '')}${item.cilindraje_cc ? ' cc' : ''}</span></div><button class="btn btn-sm" type="button" id="reservation-link-clear">Cambiar</button>`;
        qs('#reservation-link-clear').addEventListener('click', GMSBusy.handler(() => {
            selected = null;
            selectedBox.hidden = true;
            search.value = '';
            updateSubmit();
            updatePrice();
            search.focus();
        }));
        updateSubmit();
        updatePrice();
    };

    const selectMoto = async item => {
        if (item.tipo === 'MOTO') {
            chooseMoto(item);
            return;
        }
        if (item.tipo !== 'CLIENTE' || !item.cliente_id) {
            toast('Selecciona una motocicleta específica para generar el enlace.', 'error');
            return;
        }
        try {
            results.innerHTML = `<div class="quick-search-empty">Consultando motocicletas del cliente…</div>`;
            const profile = await apiCall('clients.profile', { cliente_id: item.cliente_id }, { silent: true });
            const client = profile.cliente || {};
            const motos = (profile.motos || []).filter(m => m.estado !== 'INACTIVO');
            if (!motos.length) {
                results.innerHTML = `<div class="quick-search-empty">Este cliente todavía no tiene una motocicleta registrada. Agrégala desde Clientes y vuelve a generar el enlace.</div>`;
                return;
            }
            const mapped = motos.map(m => ({
                tipo: 'MOTO',
                cliente_id: client.cliente_id,
                moto_id: m.moto_id,
                cliente: client.nombre_completo,
                telefono: client.whatsapp || client.celular || '',
                placa: m.placa || '',
                marca: m.marca || '',
                linea_modelo: m.linea_modelo || '',
                cilindraje_cc: m.cilindraje_cc || '',
                categoria_cilindrada_id: m.categoria_cilindrada_id || ''
            }));
            if (mapped.length === 1) {
                chooseMoto(mapped[0]);
                return;
            }
            results.innerHTML = `<div class="quick-search-empty" style="text-align:left"><strong>${escapeHtml(client.nombre_completo || 'Cliente')}</strong><br>Selecciona la motocicleta:</div>${mapped.map((m, index) => `<button type="button" class="quick-search-item" data-reservation-profile-moto="${index}"><strong>${escapeHtml(m.placa || 'Sin placa')} · ${escapeHtml(`${m.marca} ${m.linea_modelo}`.trim())}</strong><span>${escapeHtml(m.cilindraje_cc || '')}${m.cilindraje_cc ? ' cc' : ''}</span></button>`).join('')}`;
            qsa('[data-reservation-profile-moto]', results).forEach(button => button.addEventListener('click', GMSBusy.handler(() => chooseMoto(mapped[Number(button.dataset.reservationProfileMoto)]))));
        } catch (error) {
            results.innerHTML = `<div class="quick-search-empty">${escapeHtml(error.message)}</div>`;
        }
    };

    search.addEventListener('input', () => {
        selected = null;
        selectedBox.hidden = true;
        updateSubmit();
        clearTimeout(searchTimer);
        const q = search.value.trim();
        if (q.length < 2) {
            results.innerHTML = '';
            return;
        }
        results.innerHTML = `<div class="quick-search-empty">Buscando…</div>`;
        searchTimer = setTimeout(async () => {
            try {
                const data = await fastContactSearch_(q);
                const items = data.items || [];
                results.innerHTML = items.length ? items.map((item, index) => `<button type="button" class="quick-search-item" data-reservation-link-index="${index}"><strong>${escapeHtml(item.label || item.cliente || '')}</strong><span>${escapeHtml(item.secondary || '')}${item.tipo === 'CLIENTE' ? ' · Selecciona luego su moto en los resultados' : ''}</span></button>`).join('') : `<div class="quick-search-empty">No encontramos clientes o motocicletas con esa búsqueda.</div>`;
                qsa('[data-reservation-link-index]', results).forEach(button => button.addEventListener('click', GMSBusy.handler(() => selectMoto(items[Number(button.dataset.reservationLinkIndex)]))));
            } catch (error) {
                results.innerHTML = `<div class="quick-search-empty">${escapeHtml(error.message)}</div>`;
            }
        }, 120);
    });

    serviceSelect.addEventListener('change', () => { updateSubmit(); updatePrice(); });
    qsa('input[name="reservation_link_addons"]', form).forEach(input => input.addEventListener('change', updatePrice));

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        if (!selected || selected.tipo !== 'MOTO') {
            toast('Selecciona primero una motocicleta.', 'error');
            return;
        }
        submit.disabled = true;
        const oldText = submit.textContent;
        submit.textContent = 'GENERANDO…';
        try {
            const data = await apiCall('reservationLinks.create', {
                cliente_id: selected.cliente_id,
                moto_id: selected.moto_id,
                servicio_principal_id: serviceSelect.value,
                adicionales: qsa('input[name="reservation_link_addons"]:checked', form).map(x => x.value),
                ttl_min: Number(form.elements.ttl_min.value || 30)
            }, { requestId: requestId('RLINK') });
            renderReservationLinkResultUI_(data);
        } catch (error) {
            submit.disabled = false;
            submit.textContent = oldText;
            toast(error.message, 'error');
        }
    }));
}

function renderReservationLinkResultUI_(data) {
    openModal({
        title: '✓ Enlace listo para WhatsApp',
        subtitle: 'Cópialo o abre WhatsApp. Es personal, temporal y de un solo uso.',
        size: 'md',
        closeOnBackdrop: false,
        body: `<div class="grid">
          <section class="card card-pad" style="border-top:4px solid var(--yellow)">
            <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><span class="eyebrow">INVITACIÓN PRIVADA</span><h3 style="margin:4px 0">${escapeHtml(data.cliente || '')}</h3><p class="row-secondary" style="margin:0">${escapeHtml(data.moto || '')}</p></div><span class="badge badge-yellow">${formatNumber(data.ttl_min || 30)} MIN</span></div>
            <div style="margin-top:14px"><strong>${escapeHtml(data.servicio || '')}</strong></div>
          </section>
          <section class="card card-pad">
            <label class="field"><span>Enlace</span><input id="reservation-link-url" value="${escapeHtml(data.link || '')}" readonly></label>
            <div class="row-secondary" style="margin-top:8px">Vence ${formatDate(data.expires_at, true)}. Después de confirmar una reserva deja de funcionar.</div>
          </section>
          <section class="card card-pad"><strong>Mensaje listo para WhatsApp</strong><div style="white-space:pre-wrap;margin-top:10px;line-height:1.5;color:var(--muted)">${escapeHtml(data.invitation_text || '')}</div></section>
        </div>`,
        footer: `<button class="btn" id="reservation-link-copy">Copiar enlace</button><button class="btn" id="reservation-link-copy-message">Copiar mensaje</button><button class="btn btn-primary" id="reservation-link-whatsapp">Abrir WhatsApp</button>`
    });
    qs('#reservation-link-copy').addEventListener('click', GMSBusy.handler(() => gmsCopyText_(data.link, 'Enlace copiado.')));
    qs('#reservation-link-copy-message').addEventListener('click', GMSBusy.handler(() => gmsCopyText_(data.invitation_text, 'Mensaje copiado.')));
    qs('#reservation-link-whatsapp').addEventListener('click', GMSBusy.handler(() => gmsOpenWhatsapp_(data.whatsapp_phone, data.invitation_text)));
}

async function openBookingConfirmationUI(reservaId) {
    try {
        const data = await apiCall('reservationLinks.bookingMessage', { reserva_id: reservaId }, { silent: true });
        const b = data.reserva || {};
        openModal({
            title: 'Confirmación de reserva',
            subtitle: 'Tarjeta y mensaje listos para el cliente.',
            size: 'md',
            body: `<section class="card card-pad" style="position:relative;overflow:hidden;border-top:5px solid var(--yellow)">
              <span class="eyebrow">✓ RESERVA CONFIRMADA</span>
              <h2 style="margin:7px 0 4px">GARAJE MOTO SPA</h2>
              <p class="row-secondary" style="margin:0">Tu moto a otro nivel</p>
              <div class="grid grid-2" style="margin-top:18px">
                <div><span class="row-secondary">CLIENTE</span><strong style="display:block;margin-top:4px">${escapeHtml(b.nombre_contacto || '')}</strong></div>
                <div><span class="row-secondary">MOTO</span><strong style="display:block;margin-top:4px">${escapeHtml(data.moto_text || '')}</strong></div>
                <div><span class="row-secondary">FECHA</span><strong style="display:block;margin-top:4px">${escapeHtml(formatDate(b.fecha_inicio))}</strong></div>
                <div><span class="row-secondary">HORA</span><strong style="display:block;margin-top:4px">${escapeHtml(formatTime(b.fecha_inicio))}</strong></div>
              </div>
              <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border)"><span class="row-secondary">SERVICIO</span><strong style="display:block;margin-top:5px">${escapeHtml(data.service_text || '')}</strong></div>
              ${Number(data.total_estimated || 0) > 0 ? `<div style="margin-top:10px"><span class="row-secondary">VALOR ESTIMADO</span><strong style="display:block;margin-top:4px;font-size:20px">${formatMoney(data.total_estimated)}</strong></div>` : ''}
            </section>
            <section class="card card-pad" style="margin-top:12px"><div style="white-space:pre-wrap;line-height:1.45;color:var(--muted)">${escapeHtml(data.message || '')}</div></section>`,
            footer: `<button class="btn" id="booking-confirm-copy">Copiar mensaje</button><button class="btn btn-primary" id="booking-confirm-whatsapp">Abrir WhatsApp</button>`
        });
        qs('#booking-confirm-copy').addEventListener('click', GMSBusy.handler(() => gmsCopyText_(data.message, 'Confirmación copiada.')));
        qs('#booking-confirm-whatsapp').addEventListener('click', GMSBusy.handler(() => gmsOpenWhatsapp_(data.whatsapp_phone, data.message)));
    } catch (error) {
        toast(error.message, 'error');
    }
}

async function bookingAction(action, reservaId, version) {
    const map = {
        confirm: ['bookings.confirm', { reserva_id: reservaId, version }],
        arrive: ['bookings.arrive', { reserva_id: reservaId, version }]
    };
    if (action === 'cancel') {
        const reason = prompt('Motivo de cancelación:');
        if (!reason)
            return;
        map.cancel = ['bookings.cancel', { reserva_id: reservaId, version, motivo: reason }];
    }
    const cfg = map[action];
    if (!cfg)
        return;
    await apiCall(cfg[0], cfg[1], { requestId: requestId('BKA') });
    toast('Reserva actualizada.', 'success');
    navigate('agenda', GMSUI.routeParams, false);
}
async function createOrderFromBookingUI(reservaId) {
    const ok = await confirmDialog({ title: 'Convertir reserva en orden', message: 'Se utilizarán los datos de la reserva. Si faltan datos de la motocicleta, el servidor solicitará completarlos.', confirmLabel: 'Crear orden' });
    if (!ok)
        return;
    try {
        const data = await apiCall('orders.createFromBooking', { reserva_id: reservaId }, { requestId: requestId('ORD') });
        toast(`Orden ${data.orden.numero_orden} creada.`, 'success');
        openOrderWorkspace(data.orden.orden_id);
    }
    catch (error) {
        if (error.code === 'MOTO_CYLINDER_REQUIRED') {
            openFormModal({
                title: 'Completar motocicleta',
                fields: [
                    { name: 'marca', label: 'Marca', required: true },
                    { name: 'linea_modelo', label: 'Línea / modelo', required: true },
                    { name: 'cilindraje_cc', label: 'Cilindraje', type: 'number', min: 1, required: true }
                ],
                submitLabel: 'Crear orden',
                onSubmit: async (values) => {
                    const data = await apiCall('orders.createFromBooking', Object.assign({ reserva_id: reservaId }, values), { requestId: requestId('ORD') });
                    closeModal();
                    toast(`Orden ${data.orden.numero_orden} creada.`, 'success');
                    openOrderWorkspace(data.orden.orden_id);
                }
            });
        }
        else
            throw error;
    }
}
/* =========================================================
 * CLIENTES
 * ======================================================= */
let clientListState = { page: 1, search: '' };
GMSViews.clientes = async function (params = {}) {
    clientListState = Object.assign(clientListState, params || {});
    const data = await apiRead('clients.directory', {
        page: clientListState.page,
        pageSize: 25,
        search: clientListState.search || ''
    }, { ttlMs: 15000 });

    const top = data.top || [];

    setPageContent(`
      ${pageHeader(
          'Clientes',
          'Clientes, motocicletas, recurrencia e historial en un solo lugar.',
          hasPermission('CLIENTS', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openClientForm()))">+ Registrar cliente</button>` : ''
      )}

      ${top.length ? `<section class="client-top-strip">
        ${top.slice(0, 5).map((item, index) => `<button class="card client-top-card" data-prefetch-client="${item.cliente_id}" onclick="return GMSBusy.run(this,event,()=>(openClientProfile('${item.cliente_id}')))">
          <span class="client-rank">#${index + 1}</span>
          <strong>${escapeHtml(item.nombre)}</strong>
          <small>${formatNumber(item.visitas_total)} visitas</small>
          <b>${formatMoney(item.total_gastado)}</b>
        </button>`).join('')}
      </section>` : ''}

      <div class="toolbar" style="margin-top:16px">
        <input id="client-search" class="search-box" type="search" value="${escapeHtml(clientListState.search)}" placeholder="Buscar nombre o teléfono">
      </div>

      ${renderTable([
          {
              label: 'Cliente',
              key: 'nombre_completo',
              render: (v, r) => `<div class="row-primary">${escapeHtml(v)}</div><div class="row-secondary">${escapeHtml(r.celular || '')} · ${escapeHtml(r.segmento || 'NUEVO')}</div>`
          },
          {
              label: 'Motocicletas',
              key: 'motos_resumen',
              render: (v, r) => v
                  ? `<div>${escapeHtml(v)}</div><div class="row-secondary">${formatNumber(r.motos_count)} moto(s)</div>`
                  : '<span class="row-secondary">Sin motocicletas</span>'
          },
          { label: 'Visitas', key: 'visitas_total', render: v => formatNumber(v) },
          { label: 'Total gastado', key: 'total_gastado', render: v => formatMoney(v) },
          { label: 'Ticket prom.', key: 'ticket_promedio', render: v => formatMoney(v) },
          { label: 'Última visita', key: 'ultima_visita_at', render: v => v ? formatDate(v) : '—' },
          {
              label: 'Acciones',
              key: 'cliente_id',
              className: 'actions-cell',
              render: v => actionsHtml([
                  `<button class="btn btn-sm btn-primary" data-prefetch-client="${v}" onclick="return GMSBusy.run(this,event,()=>(openClientProfile('${v}')))">Ver cliente</button>`,
                  hasPermission('CLIENTS', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openClientForm('${v}')))">Editar</button>` : '',
                  isAdministratorUI() ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteClientPermanentUI('${v}')))">Eliminar definitivamente</button>` : ''
              ])
          }
      ], data.items || [], { emptyTitle: 'No hay clientes registrados' })}

      ${pagination(data, 'goClientPage')}
    `);

    qs('#client-search').addEventListener('input', debounce(event => {
        clientListState.search = event.target.value;
        clientListState.page = 1;
        navigate('clientes', clientListState, false);
    }, 300));
};

function goClientPage(page) {
    clientListState.page = page;
    navigate('clientes', clientListState, false);
}
function clientMotoDraftRowHtml(index) {
    return `
      <section class="card card-pad" data-client-moto-row data-moto-index="${index}">
        <div class="card-head" style="padding:0 0 12px">
          <div><h3 style="margin:0">Motocicleta ${index + 1}</h3><p>Placa opcional. Marca, línea/modelo y cilindrada identifican la moto.</p></div>
          <button class="btn btn-sm" type="button" data-remove-client-moto>Quitar</button>
        </div>
        <div class="form-grid">
          ${fieldHtml({ name: `moto_${index}_placa`, label: 'Placa', placeholder: 'Ej. ABC12D' })}
          ${fieldHtml({ name: `moto_${index}_marca`, label: 'Marca', placeholder: 'Ej. Yamaha' })}
          ${fieldHtml({ name: `moto_${index}_linea_modelo`, label: 'Línea / modelo', placeholder: 'Ej. MT-15' })}
          ${fieldHtml({ name: `moto_${index}_cilindraje_cc`, label: 'Cilindraje (cc)', type: 'number', min: 1, placeholder: 'Ej. 155' })}
        </div>
      </section>`;
}

function readClientMotoDrafts(form) {
    return qsa('[data-client-moto-row]', form).map(row => {
        const index = row.dataset.motoIndex;
        const get = suffix => {
            const el = row.querySelector(`[name="moto_${index}_${suffix}"]`);
            return el ? String(el.value || '').trim() : '';
        };
        const ccText = get('cilindraje_cc');
        return {
            placa: get('placa').toUpperCase(),
            marca: get('marca'),
            linea_modelo: get('linea_modelo'),
            cilindraje_cc: ccText ? Number(ccText) : 0
        };
    }).filter(m => m.placa || m.marca || m.linea_modelo || m.cilindraje_cc);
}

async function resolveCreatedClientId_(created, payload) {
    let id = created && (created.cliente_id || (created.cliente && created.cliente.cliente_id) || (created.item && created.item.cliente_id));
    if (id) return id;
    const search = payload.whatsapp || payload.celular || payload.nombre_completo;
    if (!search) return '';
    try {
        const data = await apiRead('clients.directory', { page: 1, pageSize: 20, search: search });
        const rows = rowsOf(data);
        const norm = value => String(value || '').replace(/\D/g, '');
        const phone = norm(payload.celular);
        const wa = norm(payload.whatsapp);
        const match = rows.find(row => {
            const rp = norm(row.celular);
            const rw = norm(row.whatsapp);
            return (phone && (rp === phone || rw === phone)) || (wa && (rp === wa || rw === wa));
        }) || rows.find(row => String(row.nombre_completo || '').trim().toLowerCase() === String(payload.nombre_completo || '').trim().toLowerCase());
        return match ? match.cliente_id : '';
    } catch (ignore) {
        return '';
    }
}

async function openClientForm(clienteId = '') {
    if (clienteId) {
        const current = await apiRead('clients.get', { cliente_id: clienteId });
        openFormModal({
            title: 'Editar cliente',
            subtitle: 'Datos de contacto. Las motocicletas se administran desde el perfil del cliente.',
            size: 'lg',
            values: Object.assign({ ciudad: 'Pasto' }, current || {}),
            fields: [
                { name: 'nombre_completo', label: 'Nombre completo', required: true, span: 2 },
                { name: 'celular', label: 'Teléfono / llamadas', type: 'tel', help: 'Puedes dejarlo vacío si registras WhatsApp.' },
                { name: 'whatsapp', label: 'WhatsApp', type: 'tel', help: 'Puedes dejarlo vacío si registras un teléfono.' },
                { name: 'fecha_nacimiento', label: 'Fecha de nacimiento', type: 'date' },
                { name: 'ciudad', label: 'Ciudad' },
                { name: 'direccion', label: 'Dirección', span: 2 },
                { name: 'marketing_opt_in', label: 'Autoriza comunicaciones comerciales', type: 'checkbox', span: 2 },
                { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }
            ],
            submitLabel: 'Guardar cambios',
            onSubmit: async values => {
                const phone = String(values.celular || '').trim();
                const whatsapp = String(values.whatsapp || '').trim();
                if (!phone && !whatsapp) throw new Error('Registra al menos un teléfono o WhatsApp.');
                values.cliente_id = clienteId;
                values.version = current.version;
                values.celular = phone || whatsapp;
                values.whatsapp = whatsapp;
                await apiCall('clients.update', values);
                closeModal();
                invalidateData('clients');
                toast('Cliente actualizado correctamente.', 'success');
                openClientProfile(clienteId);
            }
        });
        return;
    }

    const formId = `client-create-${Date.now()}`;
    openModal({
        title: 'Registrar cliente + motocicleta',
        subtitle: 'Crea el cliente y su primera motocicleta en un solo paso. Si tiene más motos, después usa “+ Moto” desde su perfil.',
        size: 'xl',
        closeOnBackdrop: false,
        body: `
          <form id="${formId}" class="grid" style="gap:16px">
            <section class="card card-pad">
              <div class="card-head" style="padding:0 0 12px"><div><h3>Cliente</h3><p>Sin cédula ni NIT. Solo los datos que realmente necesitas para atenderlo.</p></div></div>
              <div class="form-grid">
                ${fieldHtml({ name: 'nombre_completo', label: 'Nombre completo', required: true, span: 2, placeholder: 'Ej. Edison' })}
                ${fieldHtml({ name: 'celular', label: 'Teléfono / llamadas', type: 'tel', help: 'Opcional si registras WhatsApp.' })}
                ${fieldHtml({ name: 'whatsapp', label: 'WhatsApp', type: 'tel', help: 'Opcional si registras teléfono.' })}
                ${fieldHtml({ name: 'fecha_nacimiento', label: 'Fecha de nacimiento', type: 'date' })}
                ${fieldHtml({ name: 'ciudad', label: 'Ciudad' }, 'Pasto')}
                ${fieldHtml({ name: 'direccion', label: 'Dirección', span: 2, placeholder: 'Opcional' })}
                ${fieldHtml({ name: 'marketing_opt_in', label: 'Autoriza comunicaciones comerciales', type: 'checkbox', span: 2 })}
                ${fieldHtml({ name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2, placeholder: 'Opcional' })}
              </div>
            </section>

            <section class="card card-pad">
              <div class="card-head" style="padding:0 0 12px">
                <div><h3>Motocicleta</h3><p>Registra aquí la moto con la que llega el cliente. La placa es opcional; marca, línea/modelo y cilindrada sí son necesarias.</p></div>
              </div>
              <div class="form-grid">
                ${fieldHtml({ name: 'moto_placa', label: 'Placa', placeholder: 'Ej. QVB36F' })}
                ${fieldHtml({ name: 'moto_marca', label: 'Marca', required: true, placeholder: 'Ej. AKT' })}
                ${fieldHtml({ name: 'moto_linea_modelo', label: 'Línea / modelo', required: true, placeholder: 'Ej. NKD 125' })}
                ${fieldHtml({ name: 'moto_cilindraje_cc', label: 'Cilindraje (cc)', type: 'number', min: 1, required: true, placeholder: 'Ej. 125' })}
              </div>
              <div class="row-secondary" style="margin-top:10px">Después de crear el cliente, podrás agregar una NS 400, Gixxer 250 u otra motocicleta desde <strong>Ver cliente → + Moto</strong>.</div>
            </section>
          </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Crear cliente y moto</button>`
    });

    const form = qs(`#${formId}`);
    const submitButton = qs(`[form="${formId}"]`);
    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        submitButton.disabled = true;
        try {
            const values = readForm(form);
            const nombre = String(values.nombre_completo || '').trim();
            const phone = String(values.celular || '').trim();
            const whatsapp = String(values.whatsapp || '').trim();
            const marca = String(values.moto_marca || '').trim();
            const modelo = String(values.moto_linea_modelo || '').trim();
            const cc = Number(values.moto_cilindraje_cc || 0);
            if (!nombre) throw new Error('Escribe el nombre del cliente.');
            if (!phone && !whatsapp) throw new Error('Registra al menos un teléfono o WhatsApp.');
            if (!marca || !modelo || !(cc > 0)) throw new Error('Completa marca, línea/modelo y cilindrada de la motocicleta.');

            const payload = {
                nombre_completo: nombre,
                celular: phone || whatsapp,
                whatsapp: whatsapp,
                fecha_nacimiento: values.fecha_nacimiento || '',
                direccion: String(values.direccion || '').trim(),
                ciudad: String(values.ciudad || 'Pasto').trim() || 'Pasto',
                marketing_opt_in: !!values.marketing_opt_in,
                observaciones: String(values.observaciones || '').trim()
            };
            const created = await apiCall('clients.create', payload, { requestId: requestId('CLI') });
            invalidateData('clients');
            const clientId = await resolveCreatedClientId_(created, payload);
            if (!clientId) throw new Error('El cliente fue creado, pero GMS no pudo recuperar su identificador para registrar la motocicleta. Abre el cliente y agrégala con “+ Moto”.');

            try {
                await apiCall('motos.create', {
                    cliente_id: clientId,
                    placa: String(values.moto_placa || '').trim().toUpperCase(),
                    marca: marca,
                    linea_modelo: modelo,
                    cilindraje_cc: cc
                }, { requestId: requestId('MOT') });
            } catch (motoError) {
                closeModal();
                invalidateData('clients');
                toast(`El cliente quedó creado, pero la motocicleta no pudo guardarse: ${motoError.message || 'revisa sus datos'}. Agrégala desde “Ver cliente → + Moto”.`, 'error');
                openClientProfile(clientId);
                return;
            }

            closeModal();
            invalidateData('clients');
            toast('Cliente y motocicleta creados correctamente.', 'success');
            openClientProfile(clientId);
        } catch (error) {
            toast(error.message || 'No fue posible crear el cliente.', 'error');
            submitButton.disabled = false;
        }
    }));
}
async function openClientProfile(clienteId) {
    const [profile, plans] = await apiBatchRead([
        { action: 'clients.profile', payload: { cliente_id: clienteId }, ttlMs: 15000 },
        { action: 'membershipPlans.list', payload: { page: 1, pageSize: 100 }, ttlMs: 120000 }
    ]);
    const c = profile.cliente || profile;
    const metrics = profile.metricas || {};
    const planMap = Object.fromEntries(rowsOf(plans).map(plan => [plan.plan_id, plan.nombre]));
    const benefits = profile.membresias || [];

    openModal({
        title: c.nombre_completo || 'Perfil del cliente',
        subtitle: `${c.celular || ''} · ${metrics.segmento || 'NUEVO'}`,
        size: 'xl',
        body: `
          <div class="grid grid-4">
            <div class="card card-pad"><div class="kpi-label">TOTAL GASTADO</div><div class="kpi-value">${formatMoney(metrics.total_gastado)}</div></div>
            <div class="card card-pad"><div class="kpi-label">VISITAS</div><div class="kpi-value">${formatNumber(metrics.visitas_total)}</div></div>
            <div class="card card-pad"><div class="kpi-label">TICKET PROMEDIO</div><div class="kpi-value">${formatMoney(metrics.ticket_promedio)}</div></div>
            <div class="card card-pad"><div class="kpi-label">FRECUENCIA</div><div class="kpi-value">${metrics.frecuencia_promedio_dias ? `${formatNumber(metrics.frecuencia_promedio_dias)} d` : '—'}</div></div>
          </div>

          <div class="grid grid-2" style="margin-top:16px">
            <section class="card card-pad">
              <h3 style="margin-top:0">Información</h3>
              <div class="info-list">
                <div class="info-row"><span>Teléfono</span><strong>${escapeHtml(c.celular || '—')}</strong></div>
                <div class="info-row"><span>WhatsApp</span><strong>${escapeHtml(c.whatsapp || '—')}</strong></div>
                <div class="info-row"><span>Fecha de nacimiento</span><strong>${c.fecha_nacimiento ? formatDate(c.fecha_nacimiento) : '—'}</strong></div>
                <div class="info-row"><span>Ciudad</span><strong>${escapeHtml(c.ciudad || 'Pasto')}</strong></div>
                <div class="info-row"><span>Dirección</span><strong>${escapeHtml(c.direccion || '—')}</strong></div>
                <div class="info-row"><span>Segmento</span><strong>${escapeHtml(metrics.segmento || 'NUEVO')}</strong></div>
                <div class="info-row"><span>Última visita</span><strong>${metrics.ultima_visita_at ? formatDate(metrics.ultima_visita_at) : '—'}</strong></div>
                <div class="info-row"><span>Próxima reserva</span><strong>${metrics.proxima_reserva_at ? formatDate(metrics.proxima_reserva_at, true) : '—'}</strong></div>
              </div>
            </section>

            <section class="card card-pad">
              <div class="card-head" style="padding:0 0 12px">
                <div><h3>Motocicletas</h3><p>Un cliente puede tener varias motos.</p></div>
                ${hasPermission('MOTOS', 'CREATE') ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>{closeModal();return openMotoForm('', '${clienteId}')})">+ Moto</button>` : ''}
              </div>
              ${(profile.motos || []).length
                  ? (profile.motos || []).map(moto => `<button class="popover-item" onclick="return GMSBusy.run(this,event,()=>(openMotoForm('${moto.moto_id}', '${clienteId}')))">
                      <span>◉</span>
                      <span><strong>${escapeHtml(moto.placa || 'Sin placa')}</strong><small>${escapeHtml((moto.marca || '') + ' ' + (moto.linea_modelo || ''))} · ${escapeHtml(moto.cilindraje_cc || '')} cc</small></span>
                    </button>`).join('')
                  : emptyState('Sin motocicletas')}
            </section>
          </div>

          <div class="grid grid-2" style="margin-top:16px">
            <section class="card">
              <div class="card-head"><div><h3>Planes y beneficios</h3><p>Membresías, seguros y paquetes vigentes.</p></div></div>
              <div class="card-body">
                ${benefits.length
                    ? benefits.map(item => `<div class="info-row">
                        <span>${escapeHtml(planMap[item.plan_id] || item.plan_id)}</span>
                        <strong>${escapeHtml(item.estado || '')} · hasta ${formatDate(item.fecha_vencimiento)}</strong>
                      </div>`).join('')
                    : emptyState('Sin planes activos')}
              </div>
            </section>

            <section class="card">
              <div class="card-head"><div><h3>Fidelización</h3><p>Acumulados actuales.</p></div></div>
              <div class="card-body">
                <div class="info-list">
                  <div class="info-row"><span>Puntos</span><strong>${formatNumber((profile.loyalty || {}).puntos)}</strong></div>
                  <div class="info-row"><span>Visitas acumuladas</span><strong>${formatNumber((profile.loyalty || {}).visitas)}</strong></div>
                  <div class="info-row"><span>Recompensas disponibles</span><strong>${formatNumber(((profile.loyalty || {}).recompensas || []).length)}</strong></div>
                </div>
              </div>
            </section>
          </div>

          <section class="card" style="margin-top:16px">
            <div class="card-head"><div><h3>Historial de órdenes</h3><p>Últimas atenciones registradas.</p></div></div>
            <div class="card-body">
              ${renderTable([
                  { label: 'Orden', key: 'numero_orden' },
                  { label: 'Fecha', key: 'fecha_orden', render: v => formatDate(v, true) },
                  { label: 'Total', key: 'total', render: v => formatMoney(v) },
                  { label: '', key: 'orden_id', render: v => `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>{closeModal();return openOrderWorkspace('${v}')})">Abrir</button>` }
              ], profile.ordenes || [], { emptyTitle: 'Sin órdenes' })}
            </div>
          </section>
        `,
        footer: `<button class="btn" data-close-modal>Cerrar</button>${isAdministratorUI() ? `<button class="btn btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteClientPermanentUI('${clienteId}', true)))">Eliminar definitivamente</button>` : ''}<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>{closeModal();return openClientForm('${clienteId}')})">Editar cliente</button>`
    });
}
async function deleteClientPermanentUI(clientId, closeCurrent = false) {
    if (!isAdministratorUI()) { toast('Solo el Administrador puede eliminar definitivamente un cliente.', 'error'); return; }
    const ok = await confirmDialog({
        title: 'Eliminar cliente definitivamente',
        message: 'Se eliminarán el cliente, sus motos sin historial, reservas sin orden, membresías y vínculos de alianza de prueba. Si tiene órdenes o ventas reales, GMS bloqueará la eliminación para proteger la trazabilidad. Se genera un respaldo antes de continuar.',
        confirmLabel: 'Eliminar definitivamente',
        danger: true
    });
    if (!ok) return;
    try {
        await apiCall('clients.deletePermanent', { cliente_id: clientId }, { requestId: requestId('DELCLI') });
        if (closeCurrent) closeModal();
        invalidateData('clients');
        toast('Cliente eliminado definitivamente.', 'success');
        navigate('clientes', clientListState, false);
    } catch (error) {
        toast(error.message || 'No fue posible eliminar el cliente.', 'error');
    }
}

/* =========================================================
 * MOTOCICLETAS
 * ======================================================= */
let motoListState = { page: 1, search: '' };
GMSViews.motos = async function (params = {}) {
    motoListState = Object.assign(motoListState, params || {});
    const data = await apiRead('motos.list', { page: motoListState.page, pageSize: 25, search: motoListState.search || '' });
    setPageContent(`
    ${pageHeader('Motocicletas', 'Historial técnico y estético asociado a cada cliente.', hasPermission('MOTOS', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openMotoForm()))">+ Registrar motocicleta</button>` : '')}
    <div class="toolbar"><input id="moto-search" class="search-box" type="search" value="${escapeHtml(motoListState.search)}" placeholder="Buscar por placa, marca o modelo"></div>
    ${renderTable([
        { label: 'Placa', key: 'placa', render: (v, r) => `<div class="row-primary">${escapeHtml(v || 'SIN PLACA')}</div><div class="row-secondary">${escapeHtml(r.moto_id)}</div>` },
        { label: 'Motocicleta', key: 'marca', render: (v, r) => `${escapeHtml(v || '')} ${escapeHtml(r.linea_modelo || '')}` },
        { label: 'CC', key: 'cilindraje_cc', render: v => `${formatNumber(v)} cc` },
        { label: 'Año', key: 'anio' },
        { label: 'Color', key: 'color' },
        { label: 'Estado', key: 'estado', render: v => statusBadge(v) },
        { label: 'Acciones', key: 'moto_id', className: 'actions-cell', render: v => actionsHtml([hasPermission('MOTOS', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openMotoForm('${v}')))">Editar</button>` : '']) }
    ], data.items || [], { emptyTitle: 'No hay motocicletas' })}
    ${pagination(data, 'goMotoPage')}`);
    qs('#moto-search').addEventListener('input', debounce(e => { motoListState.search = e.target.value; motoListState.page = 1; navigate('motos', motoListState, false); }, 300));
};
function goMotoPage(page) { motoListState.page = page; navigate('motos', motoListState, false); }
async function openMotoForm(motoId = '', ownerId = '') {
    const [clients, current, motoTypes] = await Promise.all([getClients(), motoId ? apiRead('motos.get', { moto_id: motoId }, { ttlMs: 20000 }) : Promise.resolve({ cliente_id: ownerId }), getCatalog('TIPO_MOTO')]);
    openFormModal({
        title: motoId ? 'Editar motocicleta' : 'Registrar motocicleta', size: 'lg', values: current,
        fields: [
            { name: 'cliente_id', label: 'Propietario', type: 'select', required: true, options: optionList(clients, 'cliente_id', c => `${c.nombre_completo} · ${c.celular || ''}`), span: 2 },
            { name: 'placa', label: 'Placa' },
            { name: 'marca', label: 'Marca', required: true },
            { name: 'linea_modelo', label: 'Línea / modelo', required: true },
            { name: 'cilindraje_cc', label: 'Cilindraje', type: 'number', required: true, min: 1 },
            { name: 'anio', label: 'Año', type: 'number', min: 1950, max: 2100 },
            { name: 'color', label: 'Color' },
            { name: 'tipo', label: 'Tipo', type: 'select', options: catalogOptions(motoTypes) },
            { name: 'kilometraje_actual', label: 'Kilometraje', type: 'number', min: 0 },
            { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }
        ],
        submitLabel: motoId ? 'Guardar cambios' : 'Crear motocicleta',
        onSubmit: async (values) => {
            if (motoId) {
                values.moto_id = motoId;
                values.version = current.version;
                delete values.cliente_id;
                await apiCall('motos.update', values);
            }
            else
                await apiCall('motos.create', values, { requestId: requestId('MOT') });
            closeModal();
            toast('Motocicleta guardada.', 'success');
            if (ownerId) {
                openClientProfile(ownerId);
            } else {
                navigate('clientes', clientListState, false);
            }
        }
    });
}
/* =========================================================
 * ÓRDENES / RECEPCIÓN / INSPECCIÓN / PROCESO
 * ======================================================= */
function firstDayOfCurrentMonthInput_() {
    const d = new Date();
    return toInputDate(new Date(d.getFullYear(), d.getMonth(), 1));
}
function firstDayOfPreviousMonthInput_() {
    const d = new Date();
    return toInputDate(new Date(d.getFullYear(), d.getMonth() - 1, 1));
}
function lastDayOfPreviousMonthInput_() {
    const d = new Date();
    return toInputDate(new Date(d.getFullYear(), d.getMonth(), 0));
}
let orderListState = {
    page: 1,
    search: '',
    desde: firstDayOfCurrentMonthInput_(),
    hasta: toInputDate(new Date()),
    estado_pago: '',
    servicio_id: '',
    incluir_canceladas: false
};
GMSViews.ordenes = async function (params = {}) {
    orderListState = Object.assign(orderListState, params || {});
    const orderPayload = {
        page: orderListState.page,
        pageSize: 25,
        search: orderListState.search || '',
        desde: orderListState.desde,
        hasta: orderListState.hasta,
        estado_pago: orderListState.estado_pago || '',
        servicio_id: orderListState.servicio_id || '',
        incluir_canceladas: !!orderListState.incluir_canceladas
    };
    const [serviceData, data] = await apiBatchRead([
        { action: 'services.list', payload: { page: 1, pageSize: 100 }, ttlMs: 300000 },
        { action: 'orders.list', payload: orderPayload, ttlMs: 15000 }
    ]);
    const services = rowsOf(serviceData);
    GMSUI.cache.services = { at: Date.now(), data: services };

    setPageContent(`
      ${pageHeader(
          'Órdenes',
          'Atenciones registradas. Filtra por fecha, cliente, placa, servicio o estado de pago.',
          hasPermission('ORDERS', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openNewOrderModal()))">+ Nueva orden</button>` : ''
      )}

      <section class="card order-filter-card">
        <div class="order-presets">
          <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(setOrderRangePreset('HOY')))">Hoy</button>
          <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(setOrderRangePreset('MES')))">Este mes</button>
          <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(setOrderRangePreset('MES_ANTERIOR')))">Mes anterior</button>
        </div>
        <div class="order-filter-grid">
          <label class="field"><span>Desde</span><input id="order-from" type="date" value="${escapeHtml(orderListState.desde)}"></label>
          <label class="field"><span>Hasta</span><input id="order-to" type="date" value="${escapeHtml(orderListState.hasta)}"></label>
          <label class="field"><span>Estado de pago</span><select id="order-payment-status">
            <option value="">Todos</option>
            ${['PENDIENTE','PARCIAL','PAGADA','ANULADA'].map(v => `<option value="${v}" ${orderListState.estado_pago === v ? 'selected' : ''}>${v}</option>`).join('')}
          </select></label>
          <label class="field"><span>Servicio</span><select id="order-service">
            <option value="">Todos los servicios</option>
            ${services.filter(x => x.estado === 'ACTIVO').map(x => `<option value="${x.servicio_id}" ${orderListState.servicio_id === x.servicio_id ? 'selected' : ''}>${escapeHtml(x.nombre)}</option>`).join('')}
          </select></label>
        </div>
        <div class="toolbar" style="margin-top:10px">
          <input id="order-search" class="search-box" type="search" value="${escapeHtml(orderListState.search)}" placeholder="Buscar orden, cliente, celular, placa o servicio">
          <label class="check-inline"><input id="order-cancelled" type="checkbox" ${orderListState.incluir_canceladas ? 'checked' : ''}> Incluir anuladas</label>
          <button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(applyOrderFilters()))">Filtrar</button>
        </div>
      </section>

      <section class="card" style="margin-top:16px">
        <div class="card-head"><div><h3>${formatNumber(data.total || 0)} orden(es)</h3><p>${formatDate(data.desde)} – ${formatDate(data.hasta)}</p></div></div>
        <div class="card-body">
          ${renderTable([
              {
                  label: 'Orden / fecha',
                  key: 'numero_orden',
                  render: (v, r) => `<div class="row-primary">${escapeHtml(v)}</div><div class="row-secondary">${formatDate(r.fecha_orden, true)}</div>`
              },
              {
                  label: 'Cliente',
                  key: 'cliente_nombre',
                  render: (v, r) => `<div class="row-primary">${escapeHtml(v || 'Cliente')}</div><div class="row-secondary">${escapeHtml(r.cliente_celular || '')}</div>`
              },
              {
                  label: 'Moto',
                  key: 'moto_placa',
                  render: (v, r) => `<div class="row-primary">${escapeHtml(v || 'Sin placa')}</div><div class="row-secondary">${escapeHtml(r.moto_nombre || '')}</div>`
              },
              { label: 'Servicios', key: 'servicios_resumen', render: v => escapeHtml(v || '—') },
              { label: 'Total', key: 'total', render: v => formatMoney(v) },
              { label: 'Pago', key: 'estado_pago_ui', render: v => statusBadge(v) },
              { label: 'Saldo', key: 'saldo_pago_ui', render: v => formatMoney(v) },
              {
                  label: 'Acciones',
                  key: 'orden_id',
                  className: 'actions-cell',
                  render: v => actionsHtml([`<button class="btn btn-sm btn-primary" data-prefetch-order="${v}" onclick="return GMSBusy.run(this,event,()=>(openOrderWorkspace('${v}')))">Abrir</button>`,`<button class="btn btn-sm" data-prefetch-order="${v}" onclick="return GMSBusy.run(this,event,()=>(openServiceReceiptUI('${v}')))">Comprobante</button>`])
              }
          ], data.items || [], { emptyTitle: 'No hay órdenes en este período' })}
        </div>
      </section>

      ${pagination(data, 'goOrderPage')}
    `);

    qs('#order-search').addEventListener('input', debounce(event => {
        orderListState.search = event.target.value;
        orderListState.page = 1;
    }, 250));
};

function applyOrderFilters() {
    orderListState.desde = qs('#order-from').value;
    orderListState.hasta = qs('#order-to').value;
    orderListState.estado_pago = qs('#order-payment-status').value;
    orderListState.servicio_id = qs('#order-service').value;
    orderListState.search = qs('#order-search').value;
    orderListState.incluir_canceladas = qs('#order-cancelled').checked;
    orderListState.page = 1;
    return navigate('ordenes', orderListState, false);
}

function setOrderRangePreset(preset) {
    const now = new Date();
    if (preset === 'HOY') {
        orderListState.desde = toInputDate(now);
        orderListState.hasta = toInputDate(now);
    } else if (preset === 'MES_ANTERIOR') {
        orderListState.desde = firstDayOfPreviousMonthInput_();
        orderListState.hasta = lastDayOfPreviousMonthInput_();
    } else {
        orderListState.desde = firstDayOfCurrentMonthInput_();
        orderListState.hasta = toInputDate(now);
    }
    orderListState.page = 1;
    return navigate('ordenes', orderListState, false);
}

function goOrderPage(page) {
    orderListState.page = page;
    return navigate('ordenes', orderListState, false);
}

async function openNewOrderModal() {
    const [services, cylinderCategories] = await Promise.all([
        getServices(),
        apiRead('cylinder.list', {}, { ttlMs: 300000 })
    ]);

    const mainServices = services.filter(s => s.estado === 'ACTIVO' && s.tipo !== 'ADICIONAL');
    const additionalServices = services.filter(s => s.estado === 'ACTIVO' && s.tipo === 'ADICIONAL');
    const formId = `direct-arrival-${Date.now()}`;
    let selected = null;
    let searchTimer = null;

    const categoryMap = Object.fromEntries((cylinderCategories || []).map(c => [c.categoria_cilindrada_id, c]));

    const classifyLocal = cc => {
        const value = Number(cc || 0);
        return (cylinderCategories || []).find(c => value >= Number(c.cc_min || 0) && (c.cc_max === '' || c.cc_max === null || value <= Number(c.cc_max))) || null;
    };

    openModal({
        title: 'Nueva orden',
        subtitle: 'Busca la moto, elige los servicios y registra la atención en una sola pantalla.',
        size: 'lg',
        closeOnBackdrop: false,
        body: `<form id="${formId}" class="grid quick-arrival-form">
          <section class="card card-pad">
            <label class="field"><span>Buscar cliente o motocicleta</span><input id="arrival-search" type="search" autocomplete="off" placeholder="Placa, celular o nombre"></label>
            <div id="arrival-search-results" class="quick-search-results"></div>
            <div id="arrival-selected" class="quick-selected" hidden></div>
            <button class="btn btn-sm" type="button" id="arrival-new">+ Cliente / moto nueva</button>
          </section>

          <section id="arrival-new-data" class="card card-pad" hidden>
            <div id="arrival-client-fields" class="form-grid">
              ${fieldHtml({ name: 'nombre_completo', label: 'Nombre', required: false })}
              ${fieldHtml({ name: 'celular', label: 'Celular', type: 'tel', required: false })}
            </div>
            <div class="form-grid" style="margin-top:12px">
              ${fieldHtml({ name: 'placa', label: 'Placa' })}
              ${fieldHtml({ name: 'marca', label: 'Marca', required: false })}
              ${fieldHtml({ name: 'linea_modelo', label: 'Línea / modelo', required: false })}
              ${fieldHtml({ name: 'cilindraje_cc', label: 'Cilindraje', type: 'number', min: 1, required: false })}
            </div>
          </section>

          <section class="card card-pad">
            <div class="form-grid">
              ${fieldHtml({ name: 'servicio_principal_id', label: 'Servicio principal', type: 'select', required: true, options: optionList(mainServices, 'servicio_id', s => s.nombre), span: 2 })}
            </div>
            ${additionalServices.length ? `<div style="margin-top:16px"><span class="field-label">Adicionales opcionales</span><div class="quick-addons" id="arrival-addons">${additionalServices.map(s => `<label class="quick-addon"><input type="checkbox" name="adicionales" value="${escapeHtml(s.servicio_id)}"><span><strong>${escapeHtml(s.nombre)}</strong><small data-addon-price="${escapeHtml(s.servicio_id)}">Selecciona la moto para ver precio</small></span></label>`).join('')}</div></div>` : ''}
            <div id="arrival-summary" class="quick-price-summary">Selecciona una motocicleta y un servicio.</div>
            <div id="arrival-benefits" style="margin-top:12px"><div class="row-secondary">Selecciona un cliente existente para consultar membresías y beneficios.</div></div>
          </section>

          <details class="card advanced-details">
            <summary>Más datos (opcionales)</summary>
            <div class="card-body form-grid">
              ${fieldHtml({ name: 'kilometraje_recepcion', label: 'Kilometraje', type: 'number', min: 0 })}
              ${fieldHtml({ name: 'observaciones_cliente', label: 'Nota / novedad', type: 'textarea', span: 2 })}
            </div>
          </details>
        </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary btn-operation" type="submit" form="${formId}">CREAR ORDEN</button>`
    });

    const form = qs(`#${formId}`);
    const search = qs('#arrival-search');
    const results = qs('#arrival-search-results');
    const selectedBox = qs('#arrival-selected');
    const newData = qs('#arrival-new-data');
    const clientFields = qs('#arrival-client-fields');
    const serviceSelect = form.elements.servicio_principal_id;
    const benefitsBox = qs('#arrival-benefits');

    const refreshArrivalBenefits = async () => {
        const clientId = selected && selected.cliente_id ? selected.cliente_id : '';
        await renderClientBenefitChooserUI(benefitsBox, clientId, serviceSelect.value, 'arrival_benefit_mode');
    };

    const currentCategory = () => {
        if (selected && selected.categoria_cilindrada_id) return categoryMap[selected.categoria_cilindrada_id] || null;
        if (selected && selected.tipo === 'MOTO' && selected.cilindraje_cc) return classifyLocal(selected.cilindraje_cc);
        return classifyLocal(form.elements.cilindraje_cc.value);
    };

    const updatePriceSummary = async () => {
        const category = currentCategory();
        const service = mainServices.find(s => s.servicio_id === serviceSelect.value);
        if (!service || !category) {
            qs('#arrival-summary').textContent = 'Selecciona una motocicleta y un servicio.';
            qsa('[data-addon-price]', form).forEach(el => el.textContent = 'Selecciona la moto para ver precio');
            return;
        }

        const categoryId = category.categoria_cilindrada_id;
        const addonInputs = qsa('input[name="adicionales"]', form);

        // R16: cargar todas las tarifas necesarias en paralelo. Antes se consultaban
        // una por una y Nueva orden podía tardar varios segundos.
        const priceTargets = [service].concat(addonInputs.map(input =>
            additionalServices.find(s => s.servicio_id === input.value)
        ));
        const priceValues = await Promise.all(
            priceTargets.map(item => getServicePriceUI(item, categoryId))
        );

        const mainPrice = Number(priceValues[0] || 0);
        let total = mainPrice;

        addonInputs.forEach((input, index) => {
            const price = Number(priceValues[index + 1] || 0);
            const label = qs(`[data-addon-price="${input.value}"]`, form);
            if (label) label.textContent = formatMoney(price);
            if (input.checked) total += price;
        });

        const motoText = selected && selected.tipo === 'MOTO'
            ? `${selected.placa || 'Sin placa'} · ${selected.marca || ''} ${selected.linea_modelo || ''}`
            : `${form.elements.placa.value || 'Sin placa'} · ${form.elements.marca.value || ''} ${form.elements.linea_modelo.value || ''}`;

        qs('#arrival-summary').innerHTML = `<strong>${escapeHtml(motoText.trim())}</strong><span>${escapeHtml(category.nombre)} · ${escapeHtml(service.nombre)}</span>${benefitPreviewHtmlUI(benefitsBox, 'arrival_benefit_mode', total, mainPrice)}`;
    };

    benefitsBox.addEventListener('gmsbenefitchange', updatePriceSummary);

    const selectResult = async item => {
        selected = Object.assign({}, item);

        // R16: evitar una consulta extra si la búsqueda ya trae cilindrada/categoría.
        // Si falta el dato técnico, la ficha de la moto y los beneficios se cargan
        // al mismo tiempo para reducir la espera.
        const needsMotoDetail = selected.tipo === 'MOTO' && selected.moto_id &&
            !selected.categoria_cilindrada_id && !selected.cilindraje_cc;
        const benefitPromise = refreshArrivalBenefits();

        if (needsMotoDetail) {
            try {
                const motoFull = await apiRead('motos.get', { moto_id: selected.moto_id }, { ttlMs: 15000 });
                const moto = (motoFull && motoFull.moto) ? motoFull.moto : motoFull;
                if (moto) {
                    selected = Object.assign({}, selected, moto, {
                        cliente_id: selected.cliente_id || moto.cliente_id,
                        moto_id: selected.moto_id || moto.moto_id
                    });
                }
            } catch (ignore) {}
        }

        results.innerHTML = '';
        search.value = selected.tipo === 'MOTO' ? (selected.label || selected.placa || '') : (selected.cliente || '');
        selectedBox.hidden = false;
        selectedBox.innerHTML = `<strong>${escapeHtml(selected.tipo === 'MOTO' ? (selected.label || `${selected.placa || 'Sin placa'} · ${selected.marca || ''} ${selected.linea_modelo || ''}`) : selected.cliente)}</strong><span>${escapeHtml(selected.secondary || selected.telefono || '')}</span><button type="button" class="btn btn-sm" id="arrival-clear">Cambiar</button>`;

        if (selected.tipo === 'CLIENTE') {
            newData.hidden = false;
            clientFields.hidden = true;
        } else {
            newData.hidden = true;
            clientFields.hidden = false;
        }

        qs('#arrival-clear').addEventListener('click', GMSBusy.handler(() => {
            selected = null;
            selectedBox.hidden = true;
            search.value = '';
            newData.hidden = true;
            clientFields.hidden = false;
            updatePriceSummary();
            renderClientBenefitChooserUI(benefitsBox, '', serviceSelect.value, 'arrival_benefit_mode');
            search.focus();
        }));
        await updatePriceSummary();
        await benefitPromise;
        await updatePriceSummary();
    };

    search.addEventListener('input', () => {
        selected = null;
        selectedBox.hidden = true;
        renderClientBenefitChooserUI(benefitsBox, '', serviceSelect.value, 'arrival_benefit_mode');
        clearTimeout(searchTimer);
        const q = search.value.trim();
        if (q.length < 2) {
            results.innerHTML = '';
            return;
        }
        searchTimer = setTimeout(async () => {
            try {
                const data = await fastContactSearch_(q);
                const items = data.items || [];
                results.innerHTML = items.length ? items.map((item, index) => `<button type="button" class="quick-search-item" data-arrival-index="${index}"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(item.secondary || '')}</span></button>`).join('') : `<div class="quick-search-empty">No encontramos coincidencias. Puedes registrar cliente y moto nueva.</div>`;
                qsa('[data-arrival-index]', results).forEach(button => button.addEventListener('click', GMSBusy.handler(() => selectResult(items[Number(button.dataset.arrivalIndex)]))));
            } catch (error) {
                results.innerHTML = `<div class="quick-search-empty">${escapeHtml(error.message)}</div>`;
            }
        }, 120);
    });

    qs('#arrival-new').addEventListener('click', GMSBusy.handler(() => {
        selected = null;
        selectedBox.hidden = true;
        results.innerHTML = '';
        search.value = '';
        newData.hidden = false;
        clientFields.hidden = false;
        form.elements.nombre_completo.focus();
        updatePriceSummary();
        renderClientBenefitChooserUI(benefitsBox, '', serviceSelect.value, 'arrival_benefit_mode');
    }));

    serviceSelect.addEventListener('change', () => { updatePriceSummary(); refreshArrivalBenefits(); });
    qsa('input[name="adicionales"]', form).forEach(input => input.addEventListener('change', updatePriceSummary));
    ['cilindraje_cc', 'placa', 'marca', 'linea_modelo'].forEach(name => form.elements[name].addEventListener('input', updatePriceSummary));

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const payload = readForm(form);
        payload.adicionales = qsa('input[name="adicionales"]:checked', form).map(input => input.value);

        if (selected && selected.tipo === 'MOTO') {
            payload.cliente_id = selected.cliente_id;
            payload.moto_id = selected.moto_id;
        } else if (selected && selected.tipo === 'CLIENTE') {
            payload.cliente_id = selected.cliente_id;
            if (!payload.marca || !payload.linea_modelo || !payload.cilindraje_cc) {
                toast('Completa marca, modelo y cilindraje de la nueva moto.', 'error');
                return;
            }
        } else {
            if (!payload.nombre_completo || !payload.celular || !payload.marca || !payload.linea_modelo || !payload.cilindraje_cc) {
                toast('Busca una moto existente o completa los datos mínimos del cliente y la motocicleta.', 'error');
                return;
            }
        }

        try {
            const benefitChoice = (qs('input[name="arrival_benefit_mode"]:checked', form) || {}).value || 'NORMAL';
            let selectedDiscountType = 'PORCENTAJE';
            let selectedDiscountValue = 0;
            if (benefitChoice === 'DISC') {
                const typeInput = form.elements['arrival_benefit_mode_discount_type'];
                const valueInput = form.elements['arrival_benefit_mode_discount_value'];
                selectedDiscountType = String(typeInput && typeInput.value || 'PORCENTAJE').toUpperCase();
                selectedDiscountValue = Number(valueInput && valueInput.value || 0);
                if (!(selectedDiscountValue > 0)) { toast('Escribe un valor de descuento mayor que cero.','error'); return; }
                if (selectedDiscountType === 'PORCENTAJE' && selectedDiscountValue > 100) { toast('El descuento porcentual no puede superar 100%.','error'); return; }
            }
            const data = await apiCall('operations.directArrival', payload, { requestId: requestId('DIRECT') });
            if (benefitChoice !== 'NORMAL') {
                try {
                    if (benefitChoice.indexOf('MEM:') === 0) {
                        await apiCall('benefits.membership.apply', { orden_id: data.orden.orden_id, membresia_id: benefitChoice.slice(4) }, { requestId: requestId('MEMDIRECT') });
                    } else if (benefitChoice.indexOf('ALI:') === 0) {
                        await apiCall('alliances.benefit.apply', { orden_id: data.orden.orden_id, alianza_beneficio_id: benefitChoice.slice(4) }, { requestId: requestId('ALIDIRECT') });
                    } else if (benefitChoice === 'DISC') {
                        const discountPayload = { orden_id: data.orden.orden_id, descuento_tipo: selectedDiscountType, origen:'MANUAL', nombre:'Descuento directo' }; if (selectedDiscountType === 'MONTO') discountPayload.descuento_monto = selectedDiscountValue; else discountPayload.descuento_pct = selectedDiscountValue; await apiCall('benefits.discount.apply', discountPayload, { requestId: requestId('DISDIRECT') });
                    }
                } catch (benefitError) {
                    toast('La orden se creó, pero no fue posible aplicar el beneficio: ' + benefitError.message, 'error');
                }
            }
            closeModal();
            toast(`Orden creada · ${data.orden.numero_orden}`, 'success');
            openOrderWorkspace(data.orden.orden_id);
        } catch (error) {
            toast(error.message, 'error');
        }
    }));
}
const GMS_SERVICE_RECEIPT_CACHE_UI = {};

function gmsReceiptVerificationCodeUI(order) {
    const source = [order.orden_id || '', order.numero_orden || '', order.fecha_orden || '', Number(order.total || 0).toFixed(0)].join('|');
    let hash = 2166136261;
    for (let i = 0; i < source.length; i += 1) {
        hash ^= source.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return `GMS-${String(order.numero_orden || order.orden_id || 'ORD').replace(/[^A-Za-z0-9]/g, '').slice(-10).toUpperCase()}-${(hash >>> 0).toString(36).toUpperCase().slice(-6)}`;
}

function gmsReceiptPhoneUI(client) {
    let digits = String(client.whatsapp || client.celular || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10 && digits.charAt(0) === '3') digits = '57' + digits;
    return digits;
}

function gmsReceiptPaymentMethodsUI(payments) {
    const rows = (payments || []).filter(p => Number(p.monto || 0) > 0 && !['ANULADO', 'REVERSADO', 'CANCELADO'].includes(String(p.estado || '').toUpperCase()));
    const methods = [...new Set(rows.map(p => String(p.metodo_pago_codigo || '').trim()).filter(Boolean))];
    return methods.length ? methods.join(' + ') : '';
}

function gmsReceiptStateUI(workspace) {
    const o = workspace.orden || {};
    const sale = workspace.venta || null;
    const detail = workspace.detalle || [];
    if (String(o.estado_orden || '').toUpperCase() === 'CANCELADA') return 'ANULADO';
    const paid = sale ? Number(sale.monto_pagado_cache || 0) : 0;
    const balance = sale ? Number(sale.saldo_cache || 0) : Number(o.total || 0);
    if (balance <= 0 && (sale || Number(o.total || 0) <= 0)) return detail.some(x => x.membresia_id) && Number(o.total || 0) <= 0 ? 'CUBIERTO' : 'PAGADO';
    if (paid > 0) return 'PARCIAL';
    return 'PENDIENTE';
}

function gmsReceiptLogoDataUI() {
    return 'data:image/webp;base64,' +
        'UklGRlYHAABXRUJQVlA4IEoHAABQIQCdASpwAHAAPpVEnEqlo6KhpzXbkLASiWcA1efOwHJAoQG2U573TFt4z/cz0wM0Y/pva53z+Czyx7d8oqIj8l+9n7b7NvaTvR+KWoF6t/z+8xgA+qn61+M1qfd8fRd/RuK8' +
        'oAfzD++/932Xv6zxxfmv+E/8nuE/zL+sdb/0iTbUxDHSG7ih2Pjf4pYNQ13xMGv420REtD3IF97UNUOW5B7r/h02TgoiDXQDhwN/ncyQKACeu1YCszW9DtREdzqCodKCKw1IdZ1A8C711As3YMkvTtXCnWaw4hog' +
        '/D9GBeHxA9ADcqOP7bqnreQQ2Y1/kCL7rVLg7qWNS7sJ6xHs8n4lAZ1pS/sanWxSI0+C2ct38AD++3jACUr5CJL7QCXwzWoA4PpANYvjxJUcP/iZdcQaNCcCh57XtSvYiR2CAVV97Td2/mTM4ISWCgxfysazrjxS' +
        'X+a/9347iiJcK2lHSXv4Ws9xzrL87Gyn825v0zFA/8xAdEprYoDV4NjhrSgv0bzEDz/KL5sGxEFTHgNoHw+NGsCQ39H3s2WcbxNGKUpYkDZB7XqIRUxhGn7nNGQkZXKzx9VAJmWvv8kFbSc6oEGndZ113ki8heZL' +
        'AJsjAPDLCL6ZuV1D0+q0IPfDwInX4vsjOTBOxVTEl+SixkO9+eUSWjospQAuZQuctODm7KP6GZHqtuVnQxMI8EU3xsC1YCyAN9oz2LnAI0h8nEf8sCCHP3HiZxWvwpCg9qn0xzPUz8Kn15CR0hDiSAIWMDWy9Wjx' +
        '2H2d+8XQ0p28nmJiOF5H16sRYv7+kUHZ8gjssHDl0QzUy1yhlHmZ+4doIQzjOfO8Czt6mCC8T9p6sa7hr2ER1Lg8r6NH2WrCZ1hH+m74Hh1Z7oJ/5Lt+c7uHUBHTr5N5NhFfpm5bgdu5MtqdjBbxICqUwy3fs935' +
        '/Ua5AJUpRUvAVG5F7kxv6t/GrCpiK2yba5b7OJob9uiS0YmcQapENfy6+3pD4bw+T0gY+e/tVcjgU9eUL1mzxgWJ9JyNkXmJRMU4/zToPEIR45Ayxx4LA8J/urf041prLfd1wRtvDxpHHWjL8EFh2q4IbhEYK1pR' +
        'NsvbmVB9+gckYqY8PuCPfBH/39aX7zDONZGDQkmPZrXSDuynTP0ow6OkLFFkXJ5MJNqCj4DjgxTl1HJZfinPWV/satqtsYUzkQC5JUCCIeKF6MaVKlhgJ5Gu57oQD2USgvN5TdbhuQ5WKMLQwAOwsQa/NUQaS/8n' +
        '5qwl1wmRg/ZW/kQAF/SxrLsdlBNsz1d2wTkjVRE6mcWb33IhXQ2N3lddvklsWNGny/D5oxlPjDFoCC0yuQ03Gt6FH/XlTlbbdXVcj8GiSQzqsKnNJ2TPN8hPIWjntH4cQ/71nWTn1nGB5MGen/Lc8hJcyIW/e8da' +
        '2HSzAI0/6XrUtktgP524klSR/C5GRf+Xy1hYNeYYY/3834UqvXrbZKUXupX3pQ6vMN93ApSWyZ9bLJapjTvcNCvzFWmZfUmlY143+IUTx06DZ0Qkyz87cBfNIDTclEpQaOytOsSgzqFvK/1VpBKQm6CsE8znDZCb' +
        'k9YnU85m7rdLpF5o1P4Yv1c7D7+YNuUEsahb1yQdaDm6iP6bJBLRQ5fxWBHxv9Vf7WQ/yaClo5O/OKHcnsH6UYOLGrCy55jg2s+9s8WTrihvzlftKBDUnhXeWesx4R2ZUqbZmbSKDVblKmqcl3yzB4B/F8QwmKtd' +
        'lWCWfAVBsZRYQOQ/gaHi1Drqj056pZON2E/TVXERF5nu6antt+cFfNSwL/VVVqNIzUJN6UUfX+4x90uSa79JkkmYxi5fSLPebkUK0dV7xzGv2K6edF/RNKypRwH8qHcbHmPn3z/+lerLZzP+yGtD/EIdmSXO1Pk4' +
        'E5jy20K8QVeLv02P05/ydY2RAEw++NQ1bC7TfNJzSDixwlyffFzSrGym7uPmOJc565WHgno988scFx4R7bWv8yL4xc2gbMZqEV0lzoOQIgX0lgdx5FQAwCcpcCPvq6AbW9gQRa9YzKLf3mHcXX39JtjVSxw7kGY2' +
        '4K41bE09Q6334o0a6XoOaccyo7uiQxggW86r5WEUG7wH4YsqzZ76pqD0RptE6oOXepKPnO5M2q7kBqDzhVJTDtuOtujFjpXRmrAJjrSuBO9vAZw4axvw7/PthU9M+N1c+F36WbQzbIaw8lGyz/EeRkmg3QWI0Ok7' +
        'vC8Dvpbnabi21PMGkz+/m00Lkz1uUwiZI7lN2gnzR4Q5f+mcne5k13zwcOz403/hZPOVcSfmTlP89c11AJLiUnf/iMV4fB4w/yZf973tCKgxMZdoZ/85ld8M4FbVP88w+MTC9U/7sSB+fCP1CBgZ9CHGX32LW8Eg' +
        'T1sNEo1QL22ubMlVf45vAy/OxIU7j9LmJat+tpsiVysrOaHDz1wXCuVrT2ucAMRLv8POuyEYZf88+Kv7/NX2MTTNAcCtHwRWJNkHKxkbp0BHeAAAAAA=';
}

function gmsServiceReceiptHtmlUI(data) {
    const w = data.workspace || data;
    const o = w.orden || {};
    const c = w.cliente || {};
    const m = w.moto || {};
    const sale = w.venta || null;
    const detail = w.detalle || [];
    const payments = data.payments || [];
    const paid = sale ? Number(sale.monto_pagado_cache || 0) : 0;
    const balance = sale ? Number(sale.saldo_cache || 0) : Number(o.total || 0);
    const subtotal = Number(o.subtotal || detail.reduce((sum, row) => sum + Number(row.precio_unitario || 0) * Number(row.cantidad || 0), 0));
    const discount = Number(o.descuento_total || 0);
    const tax = Number(o.impuesto_total || 0);
    const total = Number(o.total || 0);
    const state = gmsReceiptStateUI(w);
    const verification = gmsReceiptVerificationCodeUI(o);
    const paymentMethods = gmsReceiptPaymentMethodsUI(payments);
    const hasMembership = detail.some(row => !!row.membresia_id);
    const stateGood = state === 'PAGADO' || state === 'CUBIERTO';
    const stateBad = state === 'ANULADO';
    const statusColor = stateGood ? '#0f7b46' : (stateBad ? '#b42318' : '#9a6500');
    const statusBg = stateGood ? '#e7f7ee' : (stateBad ? '#fdecec' : '#fff4cf');
    const motoName = ((m.marca || '') + ' ' + (m.linea_modelo || '')).trim() || 'Motocicleta';
    const phone = c.whatsapp || c.celular || 'Sin teléfono';

    const lines = detail.length ? detail.map(row => `
      <tr>
        <td class="gms-r-line-desc">
          <strong>${escapeHtml(row.descripcion_snapshot || 'Servicio')}</strong>
          ${row.membresia_id ? '<span class="gms-r-chip">MEMBRESÍA</span>' : ''}
        </td>
        <td class="gms-r-center">${formatNumber(row.cantidad || 1)}</td>
        <td class="gms-r-money">${formatMoney(row.precio_unitario || 0)}</td>
        <td class="gms-r-money gms-r-line-total">${formatMoney(row.total_linea || 0)}</td>
      </tr>`).join('') : `<tr><td colspan="4" class="gms-r-empty">Sin servicios registrados</td></tr>`;

    return `
      <style>
        #gms-service-receipt{--gms-yellow:#ffd400;--gms-black:#0b0d0f;--gms-ink:#17191c;--gms-muted:#74777c;--gms-line:#e6e7e9;max-width:780px;margin:0 auto;background:#fff;color:var(--gms-ink);border-radius:22px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.28);font-family:Arial,Helvetica,sans-serif;position:relative}
        #gms-service-receipt *{box-sizing:border-box}
        #gms-service-receipt .gms-r-top{height:8px;background:linear-gradient(90deg,var(--gms-yellow) 0 68%,var(--gms-black) 68% 100%)}
        #gms-service-receipt .gms-r-head{background:linear-gradient(135deg,#090a0b 0%,#15171a 70%,#0c0d0f 100%);color:#fff;padding:22px 26px 20px;position:relative;overflow:hidden}
        #gms-service-receipt .gms-r-head:after{content:'GMS';position:absolute;right:-20px;top:-25px;font-size:118px;line-height:1;font-weight:900;color:rgba(255,212,0,.055);letter-spacing:-8px;transform:rotate(-6deg);pointer-events:none}
        #gms-service-receipt .gms-r-head-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(220px,.65fr);gap:22px;align-items:center;position:relative;z-index:1}
        #gms-service-receipt .gms-r-brand{display:flex;align-items:center;gap:16px;min-width:0}
        #gms-service-receipt .gms-r-logo-wrap{width:94px;height:94px;flex:0 0 94px;border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,.14);box-shadow:0 10px 28px rgba(0,0,0,.32);background:#050505}
        #gms-service-receipt .gms-r-logo{width:100%;height:100%;object-fit:cover;display:block}
        #gms-service-receipt .gms-r-brand-name{font-size:21px;font-weight:900;letter-spacing:.5px;line-height:1.05}
        #gms-service-receipt .gms-r-slogan{font-size:12px;color:var(--gms-yellow);font-weight:800;margin-top:5px;letter-spacing:.3px}
        #gms-service-receipt .gms-r-contact{font-size:10.5px;color:#c7c9cc;line-height:1.5;margin-top:9px}
        #gms-service-receipt .gms-r-doc{text-align:right;border-left:1px solid rgba(255,255,255,.16);padding-left:20px}
        #gms-service-receipt .gms-r-doc-label{font-size:10px;font-weight:900;letter-spacing:2px;color:#d7d9dc}
        #gms-service-receipt .gms-r-doc-number{font-size:25px;font-weight:900;margin-top:5px;letter-spacing:-.3px}
        #gms-service-receipt .gms-r-date{font-size:11px;color:#b6b9bd;margin-top:5px}
        #gms-service-receipt .gms-r-status{display:inline-block;margin-top:10px;padding:7px 11px;border-radius:999px;background:${statusBg};color:${statusColor};font-size:10px;font-weight:900;letter-spacing:1px}
        #gms-service-receipt .gms-r-identity{padding:20px 26px;background:linear-gradient(180deg,#fff 0%,#fafafa 100%);border-bottom:1px solid var(--gms-line);display:grid;grid-template-columns:1fr 1fr;gap:18px}
        #gms-service-receipt .gms-r-info-card{border:1px solid var(--gms-line);border-radius:14px;padding:14px 15px;background:#fff;min-height:92px}
        #gms-service-receipt .gms-r-kicker{font-size:9px;font-weight:900;letter-spacing:1.4px;color:#8b8e92;text-transform:uppercase}
        #gms-service-receipt .gms-r-name{font-size:18px;font-weight:900;margin-top:5px;line-height:1.15}
        #gms-service-receipt .gms-r-sub{font-size:11px;color:#6f7277;margin-top:4px}
        #gms-service-receipt .gms-r-moto-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:5px}
        #gms-service-receipt .gms-r-plate{background:#111;color:#fff;border:2px solid var(--gms-yellow);border-radius:8px;padding:5px 10px;font-size:13px;font-weight:900;letter-spacing:1.2px;box-shadow:0 2px 0 rgba(255,212,0,.35)}
        #gms-service-receipt .gms-r-section{padding:20px 26px 8px}
        #gms-service-receipt .gms-r-section-title{display:flex;align-items:center;gap:10px;font-size:11px;font-weight:900;letter-spacing:1.4px;color:#3f4246;margin-bottom:10px}
        #gms-service-receipt .gms-r-section-title:before{content:'';width:28px;height:4px;border-radius:999px;background:var(--gms-yellow)}
        #gms-service-receipt table{width:100%;border-collapse:separate;border-spacing:0;font-size:11.5px;border:1px solid var(--gms-line);border-radius:12px;overflow:hidden}
        #gms-service-receipt thead th{background:#111315;color:#fff;padding:10px 9px;font-size:10px;letter-spacing:.35px}
        #gms-service-receipt thead th:first-child{text-align:left}
        #gms-service-receipt thead th:not(:first-child){text-align:right}
        #gms-service-receipt tbody tr:nth-child(even){background:#fbfbfb}
        #gms-service-receipt td{padding:11px 9px;border-top:1px solid var(--gms-line);vertical-align:middle}
        #gms-service-receipt tbody tr:first-child td{border-top:0}
        #gms-service-receipt .gms-r-line-desc strong{display:block;color:#111;font-size:12px}
        #gms-service-receipt .gms-r-chip{display:inline-block;margin-top:5px;font-size:9px;font-weight:900;color:#665200;background:#fff2a5;padding:3px 7px;border-radius:999px}
        #gms-service-receipt .gms-r-center{text-align:center;color:#333}
        #gms-service-receipt .gms-r-money{text-align:right;color:#333;white-space:nowrap}
        #gms-service-receipt .gms-r-line-total{font-weight:900;color:#111}
        #gms-service-receipt .gms-r-empty{text-align:center;color:#777;padding:20px}
        #gms-service-receipt .gms-r-summary{padding:12px 26px 22px;display:grid;grid-template-columns:minmax(0,1fr) minmax(270px,320px);gap:22px;align-items:start}
        #gms-service-receipt .gms-r-note{border-left:4px solid var(--gms-yellow);background:#fff8d7;padding:10px 12px;border-radius:8px;font-size:11px;line-height:1.45}
        #gms-service-receipt .gms-r-meta{margin-top:10px;font-size:10.5px;color:#6e7175;line-height:1.5}
        #gms-service-receipt .gms-r-totalbox{background:#111315;color:#fff;border-radius:16px;padding:15px 16px;box-shadow:0 10px 24px rgba(17,19,21,.14);position:relative;overflow:hidden}
        #gms-service-receipt .gms-r-totalbox:after{content:'';position:absolute;left:0;right:0;top:0;height:4px;background:var(--gms-yellow)}
        #gms-service-receipt .gms-r-total-row{display:flex;justify-content:space-between;gap:16px;padding:5px 0;font-size:11px;color:#d3d5d7}
        #gms-service-receipt .gms-r-total-row strong{color:#fff}
        #gms-service-receipt .gms-r-grand{font-size:19px;font-weight:900;color:#fff;padding:8px 0 6px;border-top:1px solid rgba(255,255,255,.16);margin-top:5px}
        #gms-service-receipt .gms-r-grand strong{color:var(--gms-yellow)}
        #gms-service-receipt .gms-r-balance{color:${balance > 0 ? '#ffd061' : '#83e0ad'}}
        #gms-service-receipt .gms-r-foot{padding:16px 26px 19px;background:#f4f5f6;border-top:1px solid var(--gms-line);display:grid;grid-template-columns:1fr auto;gap:20px;align-items:end;position:relative;overflow:hidden}
        #gms-service-receipt .gms-r-foot:after{content:'GMS';position:absolute;right:14px;bottom:-20px;font-size:86px;font-weight:900;color:rgba(255,212,0,.18);letter-spacing:-6px;pointer-events:none}
        #gms-service-receipt .gms-r-code-label{font-size:9px;color:#85888c;letter-spacing:.5px}
        #gms-service-receipt .gms-r-code{font-size:12px;font-weight:900;letter-spacing:1.2px;color:#8b6900;margin-top:3px}
        #gms-service-receipt .gms-r-legal{font-size:9px;color:#8b8e92;margin-top:8px;max-width:580px;line-height:1.45}
        #gms-service-receipt .gms-r-thanks{font-size:11px;font-weight:900;color:#2a2c2f;margin-top:10px}
        @media(max-width:650px){#gms-service-receipt{border-radius:15px}#gms-service-receipt .gms-r-head{padding:18px}#gms-service-receipt .gms-r-head-grid{grid-template-columns:1fr}#gms-service-receipt .gms-r-doc{text-align:left;border-left:0;border-top:1px solid rgba(255,255,255,.14);padding:14px 0 0}#gms-service-receipt .gms-r-logo-wrap{width:78px;height:78px;flex-basis:78px}#gms-service-receipt .gms-r-brand-name{font-size:18px}#gms-service-receipt .gms-r-identity{grid-template-columns:1fr;padding:16px}#gms-service-receipt .gms-r-section{padding:18px 16px 6px}#gms-service-receipt .gms-r-summary{grid-template-columns:1fr;padding:10px 16px 18px}#gms-service-receipt .gms-r-foot{padding:15px 16px}#gms-service-receipt table{font-size:10.5px}#gms-service-receipt td,#gms-service-receipt thead th{padding:9px 6px}}
        @media print{#gms-service-receipt{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;box-shadow:none!important;border-radius:0!important;max-width:none!important}#gms-service-receipt .gms-r-head:after,#gms-service-receipt .gms-r-foot:after{display:block!important}}
      </style>
      <div id="gms-service-receipt">
        <div class="gms-r-top"></div>
        <header class="gms-r-head">
          <div class="gms-r-head-grid">
            <div class="gms-r-brand">
              <div class="gms-r-logo-wrap"><img class="gms-r-logo" src="${gmsReceiptLogoDataUI()}" alt="GARAJE MOTO SPA"></div>
              <div>
                <div class="gms-r-brand-name">GARAJE MOTO SPA</div>
                <div class="gms-r-slogan">Tu moto a otro nivel</div>
                <div class="gms-r-contact">Calle 13 # 19–30, Las Américas · Pasto<br>317 611 3282 · @garajemotospa</div>
              </div>
            </div>
            <div class="gms-r-doc">
              <div class="gms-r-doc-label">COMPROBANTE DE SERVICIO</div>
              <div class="gms-r-doc-number">${escapeHtml(o.numero_orden || 'ORDEN')}</div>
              <div class="gms-r-date">${o.fecha_orden ? formatDate(o.fecha_orden, true) : '—'}</div>
              <span class="gms-r-status">${escapeHtml(state)}</span>
            </div>
          </div>
        </header>

        <section class="gms-r-identity">
          <div class="gms-r-info-card">
            <div class="gms-r-kicker">Propietario</div>
            <div class="gms-r-name">${escapeHtml(c.nombre_completo || 'Cliente')}</div>
            <div class="gms-r-sub">${escapeHtml(phone)}</div>
          </div>
          <div class="gms-r-info-card">
            <div class="gms-r-kicker">Motocicleta</div>
            <div class="gms-r-moto-row"><span class="gms-r-name" style="margin-top:0">${escapeHtml(motoName)}</span><span class="gms-r-plate">${escapeHtml(m.placa || 'SIN PLACA')}</span></div>
            <div class="gms-r-sub">${m.cilindraje_cc ? `${escapeHtml(m.cilindraje_cc)} cc` : 'Cilindraje no registrado'}</div>
          </div>
        </section>

        <section class="gms-r-section">
          <div class="gms-r-section-title">Servicios registrados</div>
          <table>
            <thead><tr><th>Descripción</th><th>Cant.</th><th>Precio</th><th>Total</th></tr></thead>
            <tbody>${lines}</tbody>
          </table>
        </section>

        <section class="gms-r-summary">
          <div>
            ${hasMembership ? `<div class="gms-r-note"><strong>Membresía aplicada.</strong> El comprobante conserva el valor comercial y el total final registrado por GMS CONTROL.</div>` : ''}
            ${discount > 0 && !hasMembership ? `<div class="gms-r-note"><strong>Descuento / beneficio aplicado:</strong> ${formatMoney(discount)}</div>` : ''}
            ${o.observaciones_cliente ? `<div class="gms-r-meta"><strong>Nota:</strong> ${escapeHtml(o.observaciones_cliente)}</div>` : ''}
            ${paymentMethods ? `<div class="gms-r-meta"><strong>Método(s) de pago:</strong> ${escapeHtml(paymentMethods)}</div>` : ''}
          </div>
          <div class="gms-r-totalbox">
            <div class="gms-r-total-row"><span>Subtotal</span><strong>${formatMoney(subtotal)}</strong></div>
            ${discount > 0 ? `<div class="gms-r-total-row"><span>Descuento / beneficio</span><strong>− ${formatMoney(discount)}</strong></div>` : ''}
            ${tax > 0 ? `<div class="gms-r-total-row"><span>Impuestos</span><strong>${formatMoney(tax)}</strong></div>` : ''}
            <div class="gms-r-total-row gms-r-grand"><span>TOTAL</span><strong>${formatMoney(total)}</strong></div>
            <div class="gms-r-total-row"><span>Pagado</span><strong>${formatMoney(paid)}</strong></div>
            <div class="gms-r-total-row gms-r-balance"><span>Saldo</span><strong class="gms-r-balance">${formatMoney(balance)}</strong></div>
          </div>
        </section>

        <footer class="gms-r-foot">
          <div>
            <div class="gms-r-code-label">Código de verificación GMS</div>
            <div class="gms-r-code">${escapeHtml(verification)}</div>
            <div class="gms-r-legal">Comprobante informativo de los servicios registrados en GMS CONTROL. No constituye factura electrónica ni documento equivalente.</div>
            <div class="gms-r-thanks">Gracias por confiar en GARAJE MOTO SPA · Tu moto a otro nivel.</div>
          </div>
          <div style="width:58px"></div>
        </footer>
      </div>`;
}

async function loadServiceReceiptDataUI(orderId) {
    const workspace = await apiRead('orders.getWorkspace', { orden_id: orderId }, { ttlMs: 8000 });
    let payments = [];
    if (workspace.venta && workspace.venta.venta_id && hasPermission('PAYMENTS', 'VIEW')) {
        try {
            const payData = await apiRead('payments.list', { page: 1, pageSize: 100, filters: { venta_id: workspace.venta.venta_id } }, { ttlMs: 8000 });
            payments = payData.items || [];
        } catch (ignore) { payments = []; }
    }
    const data = { workspace, payments };
    GMS_SERVICE_RECEIPT_CACHE_UI[orderId] = data;
    return data;
}

async function openServiceReceiptUI(orderId) {
    try {
        const data = await loadServiceReceiptDataUI(orderId);
        const w = data.workspace || {};
        const o = w.orden || {};
        const c = w.cliente || {};
        openModal({
            title: 'Comprobante de servicio',
            subtitle: `${escapeHtml(o.numero_orden || '')} · ${escapeHtml(c.nombre_completo || '')}`,
            size: 'xl',
            closeOnBackdrop: false,
            body: `<div style="padding:4px">${gmsServiceReceiptHtmlUI(data)}</div>`,
            footer: `<button class="btn" data-close-modal>Cerrar</button><button class="btn" onclick="return GMSBusy.run(this,event,()=>(printServiceReceiptUI('${orderId}')))">Imprimir / Guardar PDF</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openServiceReceiptWhatsAppUI('${orderId}')))">WhatsApp</button>`
        });
    } catch (error) {
        toast(error.message || 'No fue posible generar el comprobante.', 'error');
    }
}

function printServiceReceiptUI(orderId) {
    const data = GMS_SERVICE_RECEIPT_CACHE_UI[orderId];
    if (!data) { toast('Abre primero el comprobante.', 'error'); return; }
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) { toast('El navegador bloqueó la ventana de impresión.', 'error'); return; }
    win.document.open();
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Comprobante GMS</title><style>body{margin:0;padding:28px;background:#ececec;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{body{padding:0;background:#fff;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}#gms-service-receipt{box-shadow:none!important;border-radius:0!important;max-width:none!important}@page{size:A4;margin:9mm}}</style></head><body>${gmsServiceReceiptHtmlUI(data)}<script>window.onload=function(){setTimeout(function(){window.print();},400)}<\/script></body></html>`);
    win.document.close();
}

function openServiceReceiptWhatsAppUI(orderId) {
    const data = GMS_SERVICE_RECEIPT_CACHE_UI[orderId];
    if (!data) { toast('Abre primero el comprobante.', 'error'); return; }
    const w = data.workspace || {};
    const o = w.orden || {};
    const c = w.cliente || {};
    const m = w.moto || {};
    const sale = w.venta || null;
    const paid = sale ? Number(sale.monto_pagado_cache || 0) : 0;
    const balance = sale ? Number(sale.saldo_cache || 0) : Number(o.total || 0);
    const phone = gmsReceiptPhoneUI(c);
    if (!phone) { toast('El cliente no tiene WhatsApp o teléfono registrado.', 'error'); return; }
    const verification = gmsReceiptVerificationCodeUI(o);
    const message = `Hola ${c.nombre_completo || ''} 👋\n\nTe compartimos el comprobante informativo de tu servicio en GARAJE MOTO SPA.\n\nOrden: ${o.numero_orden || ''}\nMoto: ${((m.marca || '') + ' ' + (m.linea_modelo || '')).trim()}\nPlaca: ${m.placa || 'Sin placa'}\nTotal: ${formatMoney(o.total || 0)}\nPagado: ${formatMoney(paid)}\nSaldo: ${formatMoney(balance)}\nCódigo GMS: ${verification}\n\nGracias por confiar en GARAJE MOTO SPA. Tu moto a otro nivel.`;
    window.open(`https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(message)}`, '_blank');
}

async function openOrderWorkspace(orderId) {
    const w = await apiRead('orders.getWorkspace', { orden_id: orderId }, { ttlMs: 8000 });
    const o = w.orden || {};
    const c = w.cliente || {};
    const benefitContext = c.cliente_id ? await getClientBenefitsUI(c.cliente_id) : { membresias: [], alianzas: [], descuentos_fidelizacion: [] };
    const m = w.moto || {};
    const sale = w.venta || null;
    const paid = sale ? Number(sale.monto_pagado_cache || 0) : 0;
    const balance = sale ? Number(sale.saldo_cache || 0) : Number(o.total || 0);
    const paidState = o.estado_orden === 'CANCELADA'
        ? 'ANULADA'
        : (sale ? (balance <= 0 ? 'PAGADA' : (paid > 0 ? 'PARCIAL' : 'PENDIENTE')) : 'PENDIENTE');
    const canEdit = o.estado_orden !== 'CANCELADA' && !sale;
    const canCancel = o.estado_orden !== 'CANCELADA' && (!sale || paid <= 0);

    openModal({
        title: `Orden ${escapeHtml(o.numero_orden || '')}`,
        subtitle: `${escapeHtml(c.nombre_completo || '')} · ${escapeHtml(m.placa || 'Sin placa')} · ${formatDate(o.fecha_orden, true)}`,
        size: 'xl',
        closeOnBackdrop: false,
        body: `
          <section class="order-checkout-head">
            <div>
              <span class="eyebrow">ATENCIÓN / VENTA</span>
              <h2>${escapeHtml(c.nombre_completo || 'Cliente')}</h2>
              <p>${escapeHtml((m.marca || '') + ' ' + (m.linea_modelo || ''))} · ${escapeHtml(m.placa || 'Sin placa')} · ${escapeHtml(m.cilindraje_cc || '')} cc</p>
            </div>
            <div class="order-checkout-total">
              <span>Total</span>
              <strong>${formatMoney(o.total)}</strong>
              ${statusBadge(paidState)}
            </div>
          </section>

          <div class="workspace-layout" style="margin-top:16px">
            <div class="grid" style="gap:16px">
              <section class="card">
                <div class="card-head">
                  <div><h3>Servicios</h3><p>Puedes corregirlos antes de generar el cobro.</p></div>
                  ${canEdit && hasPermission('ORDERS', 'EDIT') ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openAddOrderService('${o.orden_id}')))">+ Agregar servicio</button>` : ''}
                </div>
                <div class="card-body">
                  ${renderTable([
                      { label: 'Servicio', key: 'descripcion_snapshot' },
                      { label: 'Cant.', key: 'cantidad' },
                      { label: 'Precio', key: 'precio_unitario', render: v => formatMoney(v) },
                      { label: 'Total', key: 'total_linea', render: v => formatMoney(v) },
                      {
                          label: '',
                          key: 'orden_detalle_id',
                          render: (v, r) => canEdit && hasPermission('ORDERS', 'EDIT')
                              ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(removeOrderServiceUI('${v}','${o.orden_id}',${Number(r.version || 1)})))">Quitar</button>`
                              : ''
                      }
                  ], w.detalle || [], { emptyTitle: 'Sin servicios' })}
                </div>
              </section>

              <section class="card card-pad">
                <h3 style="margin-top:0">Nota de la orden</h3>
                <p>${escapeHtml(o.observaciones_cliente || 'Sin observaciones.')}</p>
                ${canEdit && hasPermission('ORDERS', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openSimpleOrderEdit('${o.orden_id}')))">Editar nota</button>` : ''}
              </section>
            </div>

            <aside class="grid" style="gap:16px">
              ${o.estado_orden !== 'CANCELADA' && !sale ? orderBenefitsHtmlUI(benefitContext, o) : ''}
              <section class="card card-pad">
                <h3 style="margin-top:0">Tiempo del servicio</h3>
                <div class="info-list">
                  <div class="info-row"><span>Inicio</span><strong>${o.started_at ? formatDate(o.started_at, true) : '—'}</strong></div>
                  <div class="info-row"><span>Fin</span><strong>${o.completed_at ? formatDate(o.completed_at, true) : '—'}</strong></div>
                  <div class="info-row"><span>Tiempo invertido</span><strong>${o.started_at && o.completed_at ? formatServiceDuration(o.started_at,o.completed_at) : (o.started_at ? 'En curso' : 'Sin iniciar')}</strong></div>
                </div>
                <div class="grid" style="margin-top:16px">
                  ${!o.started_at && o.estado_orden !== 'CANCELADA' && hasPermission('ORDERS','EDIT') ? `<button class="btn btn-primary btn-operation" onclick="return GMSBusy.run(this,event,()=>(startSimpleOrderUI('${o.orden_id}',${Number(o.version||1)})))">▶ INICIAR SERVICIO</button>` : ''}
                  ${o.started_at && !o.completed_at && o.estado_orden !== 'CANCELADA' && hasPermission('ORDERS','EDIT') ? `<button class="btn btn-primary btn-operation" onclick="return GMSBusy.run(this,event,()=>(finishSimpleOrderUI('${o.orden_id}',${Number(o.version||1)})))">■ TERMINAR SERVICIO</button>` : ''}
                </div>
              </section>

              <section class="card card-pad">
                <h3 style="margin-top:0">Cobro</h3>
                <div class="info-list">
                  <div class="info-row"><span>Total</span><strong>${formatMoney(o.total)}</strong></div>
                  <div class="info-row"><span>Pagado</span><strong>${formatMoney(paid)}</strong></div>
                  <div class="info-row"><span>Saldo</span><strong>${formatMoney(balance)}</strong></div>
                  <div class="info-row"><span>Estado</span><strong>${escapeHtml(paidState)}</strong></div>
                </div>
                <div class="grid" style="margin-top:16px">
                  ${o.estado_orden !== 'CANCELADA' && !sale && hasPermission('SALES', 'CREATE')
                      ? `<button class="btn btn-primary btn-operation" onclick="return GMSBusy.run(this,event,()=>(ensureSaleAndPay('${o.orden_id}')))">COBRAR ${formatMoney(balance)}</button>`
                      : ''}
                  ${sale && balance > 0 && hasPermission('PAYMENTS', 'CHARGE')
                      ? `<button class="btn btn-primary btn-operation" onclick="return GMSBusy.run(this,event,()=>(openPaymentModal('${sale.venta_id}',${balance},'${escapeHtml(sale.numero_venta || sale.venta_id)}','${o.orden_id}')))">COBRAR SALDO ${formatMoney(balance)}</button>`
                      : ''}
                  ${sale && hasPermission('PAYMENTS', 'VIEW')
                      ? `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openSalePayments('${sale.venta_id}')))">Ver pagos</button>`
                      : ''}
                </div>
              </section>

              <section class="card card-pad">
                <h3 style="margin-top:0">Comprobante de servicio</h3>
                <div class="row-secondary">Vista profesional con cliente, moto, placa, servicios, pagos y código GMS. Es informativo; no es factura DIAN.</div>
                <div class="grid" style="margin-top:12px">
                  <button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openServiceReceiptUI('${o.orden_id}')))">Ver comprobante</button>
                </div>
              </section>

              <section class="card card-pad">
                <h3 style="margin-top:0">Administración</h3>
                <div class="grid">
                  ${canCancel && hasPermission('ORDERS', 'CANCEL')
                      ? `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(cancelOrderUI('${o.orden_id}',${Number(o.version || 1)})))">Anular orden</button>`
                      : ''}
                  ${isAdministratorUI() ? `<button class="btn btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteOrderUI('${o.orden_id}',${Number(o.version || 1)},${paid})))">Eliminar definitivamente</button>` : ''}
                  ${o.estado_orden === 'CANCELADA' ? `<span class="row-secondary">La orden está anulada. Si fue una prueba o duplicado y nunca tuvo pagos, el Administrador puede eliminarla definitivamente.</span>` : ''}
                </div>
              </section>
            </aside>
          </div>
        `
    });
}

async function openSimpleOrderEdit(orderId) {
    const workspace = await apiRead('orders.getWorkspace', { orden_id: orderId }, { ttlMs: 8000 });
    const order = workspace.orden || {};
    openFormModal({
        title: 'Editar orden',
        values: { observaciones_cliente: order.observaciones_cliente || '' },
        fields: [
            { name: 'observaciones_cliente', label: 'Nota / observación', type: 'textarea', span: 2 }
        ],
        submitLabel: 'Guardar',
        onSubmit: async values => {
            await apiCall('orders.update', {
                orden_id: orderId,
                version: order.version,
                observaciones_cliente: values.observaciones_cliente || ''
            });
            closeModal();
            toast('Orden actualizada.', 'success');
            openOrderWorkspace(orderId);
        }
    });
}

async function deleteOrderUI(orderId, version, paid = 0) {
    if (!isAdministratorUI()) { toast('Solo el Administrador puede eliminar definitivamente una orden.', 'error'); return; }
    const hasMoney = Number(paid || 0) > 0;
    const ok = await confirmDialog({
        title: hasMoney ? 'Eliminar operación pagada definitivamente' : 'Eliminar orden definitivamente',
        message: hasMoney
          ? `Esta operación tiene pagos registrados por ${formatMoney(paid)}. Se eliminarán la venta, pagos, cuenta por cobrar y registros relacionados. Se generará un respaldo antes de continuar. Esta acción no se puede deshacer.`
          : 'Úsalo solo para pruebas, duplicados o registros creados por error. Esta acción no se puede deshacer.',
        confirmLabel: 'Eliminar definitivamente'
    });
    if (!ok) return;
    const action = hasMoney ? 'orders.adminPurge' : 'orders.deleteError';
    try {
        await apiCall(action, { orden_id: orderId, version }, { requestId: requestId('ORD-DELETE') });
        closeModal(); invalidateData('orders'); invalidateData('dashboard');
        toast('Operación eliminada definitivamente.', 'success');
        navigate('ordenes', orderListState, false);
    } catch (error) { toast(error.message || 'No fue posible eliminar la operación.', 'error'); }
}

function formatServiceDuration(startAt, endAt) {
  const ms = new Date(endAt).getTime() - new Date(startAt).getTime();
  const mins = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h} h ${m ? m + ' min' : ''}`.trim() : `${m} min`;
}
async function startSimpleOrderUI(orderId, version) {
  await apiCall('orders.start',{orden_id:orderId,version},{requestId:requestId('ORD-START')});
  toast('Servicio iniciado.', 'success'); openOrderWorkspace(orderId);
}
async function finishSimpleOrderUI(orderId, version) {
  const r=await apiCall('orders.finish',{orden_id:orderId,version},{requestId:requestId('ORD-FINISH')});
  toast(`Servicio terminado${r && r.tiempo_real_min !== undefined ? ': '+formatNumber(r.tiempo_real_min)+' min' : ''}.`,'success'); openOrderWorkspace(orderId);
}

async function openQuickInspectionModal(orderId) {
    const formId = `quick-inspection-${Date.now()}`;
    openModal({
        title: 'Registrar novedad',
        subtitle: 'Si la moto está normal no necesitas llenar este formulario: simplemente inicia el trabajo.',
        size: 'md',
        closeOnBackdrop: false,
        body: `<form id="${formId}" class="grid">
          <label class="field"><span>Novedad / daño encontrado</span><textarea name="observaciones" required placeholder="Ej. rayón previo en tanque, direccional partida..."></textarea></label>
          <label class="field"><span>Foto opcional</span><input name="foto" type="file" accept="image/*" capture="environment"></label>
        </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Guardar novedad</button>`
    });

    qs(`#${formId}`).addEventListener('submit', GMSBusy.handler(async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const note = form.elements.observaciones.value.trim();
        await apiCall('operations.quickInspection', {
            orden_id: orderId,
            hay_novedad: true,
            observaciones: note
        }, { requestId: requestId('QINSP') });

        const file = form.elements.foto.files && form.elements.foto.files[0];
        if (file) {
            await uploadOrderPhoto(orderId, 'INSPECCION', file);
        }

        closeModal();
        toast('Novedad registrada.', 'success');
        openOrderWorkspace(orderId);
    }));
}

async function quickStartWorkUI(orderId) {
    if (!await confirmDialog({
        message: '¿Iniciar el trabajo? Si no registraste una novedad, GMS CONTROL guardará automáticamente “sin novedades”.',
        confirmLabel: 'Iniciar trabajo'
    })) return;

    await apiCall('operations.quickStart', { orden_id: orderId }, { requestId: requestId('QSTART') });
    toast('Trabajo iniciado. Ya puedes dedicarte a la moto.', 'success');
    openOrderWorkspace(orderId);
}

async function quickFinishWorkUI(orderId) {
    const result = await apiCall('operations.quickFinish', { orden_id: orderId }, { requestId: requestId('QFIN') });
    const minutes = result && Number(result.tiempo_real_min || 0);
    toast(minutes ? `Trabajo finalizado: ${formatNumber(minutes)} min registrados.` : 'Trabajo finalizado.', 'success');
    openOrderWorkspace(orderId);
}

async function quickApproveQualityUI(orderId) {
    await apiCall('operations.quickApprove', { orden_id: orderId }, { requestId: requestId('QOK') });
    toast('Revisión final aprobada. Moto lista para cobrar y entregar.', 'success');
    openOrderWorkspace(orderId);
}

async function quickCorrectionUI(orderId) {
    const reason = prompt('¿Qué necesitas corregir?');
    if (!reason || !reason.trim()) return;
    await apiCall('operations.quickCorrection', { orden_id: orderId, motivo: reason.trim() }, { requestId: requestId('QCOR') });
    toast('La moto volvió a trabajo para corrección.', 'success');
    openOrderWorkspace(orderId);
}

async function openAddOrderService(orderId) {
    const services = await getServices();
    openFormModal({ title: 'Agregar servicio adicional', fields: [{ name: 'servicio_id', label: 'Servicio', type: 'select', required: true, options: optionList(services.filter(s => s.estado === 'ACTIVO'), 'servicio_id', s => s.nombre), span: 2 }], submitLabel: 'Agregar', onSubmit: async (v) => { await apiCall('orders.addService', { orden_id: orderId, servicio_id: v.servicio_id }, { requestId: requestId('ADD') }); closeModal(); toast('Servicio agregado.', 'success'); openOrderWorkspace(orderId); } });
}
async function removeOrderServiceUI(lineId, orderId, version) { if (!await confirmDialog({ message: '¿Retirar este servicio de la orden?', confirmLabel: 'Retirar', danger: true }))
    return; await apiCall('orders.removeService', { orden_detalle_id: lineId, version }); toast('Servicio retirado.', 'success'); openOrderWorkspace(orderId); }
async function startOrderUI(orderId, version) { await apiCall('orders.start', { orden_id: orderId, version }, { requestId: requestId('START') }); toast('Orden iniciada.', 'success'); openOrderWorkspace(orderId); }
async function openStageModal(orderId) { openFormModal({ title: 'Cambiar etapa', fields: [{ name: 'etapa', label: 'Nueva etapa', type: 'select', required: true, options: ['PRELAVADO', 'LAVADO', 'DETAILING', 'ACABADOS', 'CONTROL_CALIDAD'], span: 2 }], submitLabel: 'Cambiar etapa', onSubmit: async (v) => { await apiCall('process.changeStage', { orden_id: orderId, etapa: v.etapa }, { requestId: requestId('STAGE') }); closeModal(); toast('Etapa actualizada.', 'success'); openOrderWorkspace(orderId); } }); }
async function cancelOrderUI(orderId, version) {
    const ok = await confirmDialog({
        title: 'Anular orden',
        message: 'La orden quedará anulada y conservará su trazabilidad. Si fue una prueba o duplicado, usa “Eliminar definitivamente”.',
        confirmLabel: 'Anular orden'
    });
    if (!ok) return;
    await apiCall('orders.cancel', {
        orden_id: orderId,
        version,
        motivo: 'Anulada desde Órdenes'
    }, { requestId: requestId('CANCEL') });
    closeModal();
    toast('Orden anulada.', 'success');
    navigate('ordenes', orderListState || {}, false);
}
GMSViews.recepcion = async function () {
    const data = await apiRead('orders.list', { page: 1, pageSize: 100, filters: { estado_orden: 'ABIERTA' } });
    setPageContent(`${pageHeader('Recepción', 'Motocicletas recibidas que requieren inspección o inicio de servicio.', hasPermission('ORDERS', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openNewOrderModal()))">+ Llegada sin reserva</button>` : '')}
  <div class="grid grid-auto">${(data.items || []).length ? (data.items || []).map(o => `<article class="card card-pad"><div style="display:flex;justify-content:space-between;gap:10px"><div><div class="row-primary">${escapeHtml(o.numero_orden)}</div><div class="row-secondary">${formatDate(o.recepcion_at, true)}</div></div>${statusBadge(o.etapa_actual)}</div><div class="page-actions" style="justify-content:flex-start;margin-top:16px"><button class="btn btn-sm" data-prefetch-order="${o.orden_id}" onclick="return GMSBusy.run(this,event,()=>(openOrderWorkspace('${o.orden_id}')))">Abrir</button><button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openInspectionModal('${o.orden_id}')))">Inspección</button></div></article>`).join('') : emptyState('No hay motos pendientes en recepción')}</div>`);
};
GMSViews.inspecciones = async function () {
    const data = await apiRead('orders.list', { page: 1, pageSize: 100, filters: { estado_orden: 'ABIERTA' } });
    setPageContent(`${pageHeader('Inspecciones', 'Checklist profesional de recepción antes de intervenir la motocicleta.')}
  ${renderTable([
        { label: 'Orden', key: 'numero_orden' },
        { label: 'Recepción', key: 'recepcion_at', render: v => formatDate(v, true) },
        { label: 'Etapa', key: 'etapa_actual', render: v => statusBadge(v) },
        { label: 'Acción', key: 'orden_id', render: v => `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openInspectionModal('${v}')))">Abrir inspección</button>` }
    ], data.items || [], { emptyTitle: 'No hay inspecciones pendientes' })}`);
};
async function openInspectionModal(orderId) {
    const data = await apiRead('inspection.get', { orden_id: orderId });
    const answerMap = Object.fromEntries((data.items || []).map(x => [x.checklist_item_id, x]));
    const formId = `inspection-${Date.now()}`;
    openModal({ title: 'Inspección inicial', subtitle: `Orden ${orderId}`, size: 'xl', closeOnBackdrop: false, body: `<form id="${formId}">
    <div class="card card-pad" style="margin-bottom:18px"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><strong>Fotografías de recepción</strong><div class="row-secondary">Toma fotos de rayones, golpes, accesorios y estado general.</div></div><label class="btn">📷 Tomar / subir<input id="inspection-photo" type="file" accept="image/*" capture="environment" style="display:none"></label></div><div id="inspection-photo-list" style="margin-top:12px"></div></div><div class="form-grid" style="margin-bottom:18px">${fieldHtml({ name: 'estado_general', label: 'Estado general' }, data.inspeccion && data.inspeccion.estado_general || '')}${fieldHtml({ name: 'nivel_combustible', label: 'Nivel de combustible' }, data.inspeccion && data.inspeccion.nivel_combustible || '')}${fieldHtml({ name: 'observaciones', label: 'Observaciones generales', type: 'textarea', span: 2 }, data.inspeccion && data.inspeccion.observaciones || '')}</div>
    <div class="grid">${(data.checklist || []).map(q => { const a = answerMap[q.checklist_item_id] || {}; const opts = String(q.opciones || 'OK|OBSERVACION|NO_APLICA').split('|'); return `<div class="card card-pad"><div class="form-grid"><div class="field"><span>${escapeHtml(q.nombre)}</span><select data-check-answer="${q.checklist_item_id}">${opts.map(o => `<option value="${o}" ${a.respuesta === o ? 'selected' : ''}>${o.replace(/_/g, ' ')}</option>`).join('')}</select></div><label class="field"><span>Observación</span><input data-check-note="${q.checklist_item_id}" value="${escapeHtml(a.observacion || '')}"></label></div></div>`; }).join('')}</div>
    <div class="form-grid" style="margin-top:18px">${fieldHtml({ name: 'aceptado_cliente', label: 'Cliente acepta la inspección', type: 'checkbox' }, data.inspeccion && data.inspeccion.aceptado_cliente)}${fieldHtml({ name: 'aceptante_nombre', label: 'Nombre de quien acepta' }, data.inspeccion && data.inspeccion.aceptante_nombre || '')}${fieldHtml({ name: 'aceptante_documento', label: 'Documento' }, data.inspeccion && data.inspeccion.aceptante_documento || '')}</div>
  </form>`, footer: `<button class="btn" data-close-modal>Cerrar</button><button class="btn" data-save-inspection>Guardar</button><button class="btn btn-primary" data-complete-inspection>Completar inspección</button>` });
    loadOrderPhotoThumbs(orderId, 'INSPECCIONES', '#inspection-photo-list');
    qs('#inspection-photo').addEventListener('change', async (e) => { const file = e.target.files && e.target.files[0]; if (!file)
        return; try {
        await uploadOrderPhoto(orderId, 'INSPECCIONES', file);
        toast('Fotografía guardada.', 'success');
        await loadOrderPhotoThumbs(orderId, 'INSPECCIONES', '#inspection-photo-list');
    }
    catch (err) {
        toast(err.message, 'error');
    } e.target.value = ''; });
    const buildPayload = () => { const form = qs(`#${formId}`); const p = readForm(form); p.orden_id = orderId; p.items = qsa('[data-check-answer]', form).map(sel => ({ checklist_item_id: sel.dataset.checkAnswer, respuesta: sel.value, observacion: qs(`[data-check-note="${sel.dataset.checkAnswer}"]`, form).value })); return p; };
    qs('[data-save-inspection]').addEventListener('click', GMSBusy.handler(async () => { await apiCall('inspection.save', buildPayload(), { requestId: requestId('INSP') }); toast('Inspección guardada.', 'success'); }));
    qs('[data-complete-inspection]').addEventListener('click', GMSBusy.handler(async () => { await apiCall('inspection.complete', buildPayload(), { requestId: requestId('INSP') }); toast('Inspección completada.', 'success'); closeModal(); }));
}
function shiftQuickOperationDay(delta) {
    const input = qs('#quick-operation-date');
    const current = input && input.value ? input.value : toInputDate(new Date());
    const date = new Date(`${current}T12:00:00`);
    date.setDate(date.getDate() + delta);
    navigate('proceso', { date: toInputDate(date) }, false);
}

function quickReservationCardHtml(booking, selectedDate) {
    const receiveAllowed = hasPermission('ORDERS', 'CREATE');
    const noShowAllowed = hasPermission('BOOKINGS', 'EDIT');
    const vehicle = [booking.placa, booking.moto].filter(Boolean).join(' · ') || 'Motocicleta por completar';
    const price = Number(booking.total_estimado || 0);

    return `<article class="quick-booking-card">
      <div class="quick-booking-time"><strong>${formatTime(booking.fecha_inicio)}</strong><small>${formatTime(booking.fecha_fin_estimada)}</small></div>
      <div class="quick-booking-info">
        <h4>${escapeHtml(booking.cliente || 'Cliente')}</h4>
        <p>${escapeHtml(vehicle)}</p>
        <p><strong>${escapeHtml(booking.servicio || '')}</strong>${booking.adicionales_count ? ` · +${booking.adicionales_count} adicional(es)` : ''}${price ? ` · ${formatMoney(price)}` : ''}</p>
      </div>
      <div class="quick-booking-actions">
        ${statusBadge(booking.estado)}
        ${receiveAllowed ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(quickReceiveBookingUI('${booking.reserva_id}',${Number(booking.version || 1)},'${escapeHtml(selectedDate)}')))">RECIBIR</button>` : ''}
        ${noShowAllowed ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(quickNoShowBookingUI('${booking.reserva_id}',${Number(booking.version || 1)},'${escapeHtml(selectedDate)}')))">No asistió</button>` : ''}
      </div>
    </article>`;
}

GMSViews.proceso = async function (params = {}) {
    const selectedDate = params.date || GMSUI.routeParams.date || toInputDate(new Date());
    const selectedIso = `${selectedDate}T12:00:00-05:00`;
    const data = await apiRead('operations.quickBoard', { fecha: selectedIso });
    const rows = data.ordenes || [];
    const bookings = data.reservas || [];

    const groups = [
        {
            code: 'POR_INICIAR',
            label: 'Por iniciar',
            match: row => ['RECIBIDA', 'INSPECCION'].includes(row.etapa_actual || 'RECIBIDA')
        },
        {
            code: 'TRABAJO',
            label: 'En trabajo',
            match: row => row.etapa_actual === 'TRABAJO' || ['PRELAVADO', 'LAVADO', 'DETAILING', 'ACABADOS'].includes(row.etapa_actual)
        },
        {
            code: 'CONTROL_CALIDAD',
            label: 'Revisión final',
            match: row => row.etapa_actual === 'CONTROL_CALIDAD'
        },
        {
            code: 'LISTA_ENTREGA',
            label: 'Lista para entrega',
            match: row => row.etapa_actual === 'LISTA_ENTREGA'
        }
    ];

    const actionFor = row => {
        const stage = row.etapa_actual || 'RECIBIDA';
        if (['RECIBIDA', 'INSPECCION'].includes(stage)) {
            return `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>{event.stopPropagation();return quickStartWorkUI('${row.orden_id}')})">Iniciar</button>`;
        }
        if (stage === 'TRABAJO' || ['PRELAVADO', 'LAVADO', 'DETAILING', 'ACABADOS'].includes(stage)) {
            return `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>{event.stopPropagation();return quickFinishWorkUI('${row.orden_id}')})">Finalizar</button>`;
        }
        if (stage === 'CONTROL_CALIDAD') {
            return `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>{event.stopPropagation();return quickApproveQualityUI('${row.orden_id}')})">Todo correcto</button>`;
        }
        if (stage === 'LISTA_ENTREGA') {
            return `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>{event.stopPropagation();return ensureSaleAndPay('${row.orden_id}')})">Cobrar</button>`;
        }
        return '';
    };

    setPageContent(`${pageHeader(
        'Operación rápida',
        'Tu centro de trabajo diario: las reservas llegan aquí y las motos avanzan con pocos toques.',
        `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(navigate('agenda',{date:'${escapeHtml(selectedDate)}'})))">Ver agenda</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openNewOrderModal()))">+ Llegada directa</button>`
    )}

    <section class="card quick-bookings-section">
      <div class="card-head quick-date-head">
        <div><h3>Reservas del día</h3><p>${formatNumber(bookings.length)} pendientes de llegada</p></div>
        <div class="quick-date-controls">
          <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(shiftQuickOperationDay(-1)))">←</button>
          <input id="quick-operation-date" type="date" value="${escapeHtml(selectedDate)}">
          <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(shiftQuickOperationDay(1)))">→</button>
          <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(navigate('proceso',{date:toInputDate(new Date())},false)))">Hoy</button>
        </div>
      </div>
      <div class="card-body">
        ${bookings.length ? `<div class="quick-bookings-list">${bookings.map(booking => quickReservationCardHtml(booking, selectedDate)).join('')}</div>` : emptyState('Sin reservas pendientes', 'Las llegadas directas siguen disponibles desde el botón superior.')}
      </div>
    </section>

    <div class="quick-flow-strip">
      <span>RECIBIR</span><b>→</b><span>INICIAR</span><b>→</b><span>FINALIZAR</span><b>→</b><span>TODO CORRECTO</span><b>→</b><span>COBRAR</span><b>→</b><span>ENTREGAR</span>
    </div>

    <div class="kanban quick-kanban">
      ${groups.map(group => {
          const items = rows.filter(group.match);
          return `<section class="kanban-column">
            <div class="kanban-head"><strong>${escapeHtml(group.label)}</strong><span class="badge">${items.length}</span></div>
            <div class="kanban-cards">
              ${items.map(row => `<article class="kanban-card" onclick="return GMSBusy.run(this,event,()=>(openOrderWorkspace('${row.orden_id}')))" style="cursor:pointer">
                <h4>${escapeHtml(row.numero_orden)} · ${escapeHtml(row.placa || '')}</h4>
                <p>${escapeHtml(row.cliente || '')}</p>
                <p>${escapeHtml(row.moto || '')}</p>
                ${row.started_at ? `<p>Inicio: ${formatDate(row.started_at, true)}</p>` : ''}
                <div class="page-actions" style="justify-content:flex-start;margin-top:10px">${actionFor(row)}</div>
              </article>`).join('') || '<div class="empty-state" style="padding:18px 8px">Sin motos</div>'}
            </div>
          </section>`;
      }).join('')}
    </div>

    <details class="card advanced-details" style="margin-top:16px">
      <summary>¿Necesitas seguimiento por etapas?</summary>
      <div class="card-body"><p class="row-secondary">Puedes abrir cualquier orden y usar Controles detallados para documentar fases específicas. El modo rápido no te obliga a hacerlo.</p></div>
    </details>`);

    const dateInput = qs('#quick-operation-date');
    if (dateInput) {
        dateInput.addEventListener('change', event => navigate('proceso', { date: event.target.value }, false));
    }
};

async function openQualityModal(orderId) {
    const data = await apiRead('quality.get', { orden_id: orderId });
    const ans = Object.fromEntries((data.items || []).map(x => [x.checklist_item_id, x]));
    const formId = `quality-${Date.now()}`;
    openModal({ title: 'Control de calidad', subtitle: `Orden ${orderId} · Ronda ${(data.rondas || []).length + ((data.actual && data.actual.estado !== 'COMPLETADA') ? 0 : 1)}`, size: 'lg', closeOnBackdrop: false, body: `<form id="${formId}" class="grid"><div class="card card-pad"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap"><div><strong>Fotografías finales</strong><div class="row-secondary">Registra el resultado terminado antes de aprobar.</div></div><label class="btn">📷 Tomar / subir<input id="quality-photo" type="file" accept="image/*" capture="environment" style="display:none"></label></div><div id="quality-photo-list" style="margin-top:12px"></div></div>${(data.checklist || []).map(q => { const a = ans[q.checklist_item_id] || {}; return `<div class="card card-pad"><div class="form-grid"><div class="field"><span>${escapeHtml(q.nombre)}</span><select data-qc-answer="${q.checklist_item_id}"><option value="SI" ${a.respuesta === 'SI' ? 'selected' : ''}>Sí</option><option value="NO" ${a.respuesta === 'NO' ? 'selected' : ''}>No</option><option value="NO_APLICA" ${a.respuesta === 'NO_APLICA' ? 'selected' : ''}>No aplica</option></select></div><label class="field"><span>Observación</span><input data-qc-note="${q.checklist_item_id}" value="${escapeHtml(a.observacion || '')}"></label></div></div>`; }).join('')}<div class="form-grid">${fieldHtml({ name: 'resultado', label: 'Resultado final', type: 'select', options: ['APROBADO', 'REQUIERE_CORRECCION'], required: true })}${fieldHtml({ name: 'etapa_retorno', label: 'Etapa de retorno', type: 'select', options: ['PRELAVADO', 'LAVADO', 'DETAILING', 'ACABADOS'] })}${fieldHtml({ name: 'motivo_correccion', label: 'Motivo de corrección', type: 'textarea', span: 2 })}</div></form>`, footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Finalizar control</button>` });
    loadOrderPhotoThumbs(orderId, 'CALIDAD', '#quality-photo-list');
    qs('#quality-photo').addEventListener('change', async (e) => { const file = e.target.files && e.target.files[0]; if (!file)
        return; try {
        await uploadOrderPhoto(orderId, 'CALIDAD', file);
        toast('Fotografía final guardada.', 'success');
        await loadOrderPhotoThumbs(orderId, 'CALIDAD', '#quality-photo-list');
    }
    catch (err) {
        toast(err.message, 'error');
    } e.target.value = ''; });
    qs(`#${formId}`).addEventListener('submit', GMSBusy.handler(async (e) => { e.preventDefault(); const p = readForm(e.currentTarget); p.orden_id = orderId; p.items = qsa('[data-qc-answer]', e.currentTarget).map(sel => ({ checklist_item_id: sel.dataset.qcAnswer, respuesta: sel.value, observacion: qs(`[data-qc-note="${sel.dataset.qcAnswer}"]`, e.currentTarget).value })); await apiCall('quality.complete', p, { requestId: requestId('QC') }); closeModal(); toast('Control de calidad registrado.', 'success'); openOrderWorkspace(orderId); }));
}
/* =========================================================
 * CATÁLOGO COMERCIAL R18
 * Servicios, adicionales, paquetes y productos de venta.
 * ======================================================= */
let commercialCatalogFilterUI = 'TODOS';

function commercialBoolUI(value) {
    return value === true || value === 1 || String(value || '').toLowerCase() === 'true' || String(value || '') === '1';
}

function commercialServiceCodeUI(name, type) {
    const prefix = type === 'ADICIONAL' ? 'ADI' : (type === 'PAQUETE' ? 'PAQ' : 'SRV');
    const slug = String(name || 'ITEM')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
        .slice(0, 14);
    return `${prefix}_${slug || 'ITEM'}_${String(Date.now()).slice(-5)}`;
}

function applyCommercialCatalogFilterUI(kind) {
    commercialCatalogFilterUI = kind || 'TODOS';
    qsa('[data-commercial-filter]').forEach(btn => {
        btn.classList.toggle('btn-primary', btn.dataset.commercialFilter === commercialCatalogFilterUI);
    });
    qsa('[data-commercial-kind]').forEach(card => {
        const show = commercialCatalogFilterUI === 'TODOS' || card.dataset.commercialKind === commercialCatalogFilterUI;
        card.style.display = show ? '' : 'none';
    });
}

GMSViews.servicios = async function () {
    const [serviceData, retailData] = await apiBatchRead([
        { action: 'services.list', payload: { page: 1, pageSize: 100 }, ttlMs: 120000 },
        { action: 'commercial.products.list', payload: {}, ttlMs: 15000 }
    ]);

    const services = (serviceData.items || []).filter(s => String(s.estado || '').toUpperCase() === 'ACTIVO');
    const retailProducts = retailData.items || [];

    const serviceCards = services.map(s => {
        const cylinderPricing = commercialBoolUI(s.permite_precio_cilindrada);
        let priceLabel = 'Precio general';
        let priceValue = formatMoney(s.precio_desde !== undefined ? s.precio_desde : s.precio_base);

        if (cylinderPricing) {
            priceLabel = 'Precio por cilindrada';
            priceValue = Number(s.precio_desde || 0) > 0
                ? `Desde ${formatMoney(s.precio_desde)}`
                : 'Configurar Baja / Media / Alta';
        }

        const kind = String(s.tipo || 'SERVICIO').toUpperCase();
        return `
          <article class="card card-pad" data-commercial-kind="${escapeHtml(kind)}">
            <div style="display:flex;justify-content:space-between;gap:10px">
              <div>
                <span class="eyebrow">${escapeHtml(kind)}</span>
                <h3 style="margin:7px 0 5px">${escapeHtml(s.nombre)}</h3>
                <p style="color:var(--muted);font-size:10px;min-height:32px">${escapeHtml(s.descripcion || '')}</p>
              </div>
              ${statusBadge(s.estado)}
            </div>
            <div class="info-list" style="margin-top:14px">
              <div class="info-row"><span>Espacio en Agenda</span><strong>${formatNumber(s.duracion_total_min || 0)} min</strong></div>
              <div class="info-row"><span>${escapeHtml(priceLabel)}</span><strong>${priceValue}</strong></div>
            </div>
            <div class="page-actions" style="justify-content:flex-start;margin-top:15px">
              <button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openServiceDetail('${s.servicio_id}')))">Configurar</button>
              ${hasPermission('SERVICES', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openServiceForm('${s.servicio_id}')))">Editar</button>` : ''}
              ${isAdministratorUI() ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteServiceErrorUI('${s.servicio_id}','${escapeHtml(s.nombre)}')))">Eliminar definitivamente</button>` : ''}
            </div>
          </article>`;
    }).join('');

    const productCards = retailProducts.map(p => {
        const saleEnabled = commercialBoolUI(p.venta_publico) && Number(p.precio_venta || 0) > 0 && Number(p.stock_venta_asignado || 0) > 0;
        const totalStock = Math.max(0, Number(p.stock_total ?? p.stock_actual_cache ?? 0));
        const saleStock = Math.max(0, Math.min(totalStock, Number(p.stock_venta_asignado || 0)));
        const internalStock = Math.max(0, totalStock - saleStock);
        return `
          <article class="card card-pad" data-commercial-kind="PRODUCTO">
            <div style="display:flex;justify-content:space-between;gap:10px">
              <div>
                <span class="eyebrow">PRODUCTO DE VENTA</span>
                <h3 style="margin:7px 0 5px">${escapeHtml(p.nombre)}</h3>
                <p style="color:var(--muted);font-size:10px;min-height:32px">${escapeHtml([p.marca_referencia, p.categoria].filter(Boolean).join(' · '))}</p>
              </div>
              ${statusBadge(saleEnabled ? 'ACTIVO' : 'CONFIGURAR')}
            </div>
            <div class="info-list" style="margin-top:14px">
              <div class="info-row"><span>Stock físico total</span><strong>${formatNumber(totalStock, 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
              <div class="info-row"><span>Destinado a venta</span><strong>${formatNumber(saleStock, 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
              <div class="info-row"><span>Disponible para procedimientos</span><strong>${formatNumber(internalStock, 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
              <div class="info-row"><span>Precio de venta</span><strong>${Number(p.precio_venta || 0) > 0 ? formatMoney(p.precio_venta) : 'Sin configurar'}</strong></div>
              <div class="info-row"><span>Cada unidad vendida descuenta</span><strong>${formatNumber(Number(p.cantidad_base_por_unidad_venta || 1), 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
            </div>
            <div class="page-actions" style="justify-content:flex-start;margin-top:15px">
              ${saleEnabled && saleStock > 0 && hasPermission('SALES', 'CREATE') ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openRetailSaleUI('${p.producto_id}')))">Vender</button>` : ''}
              ${hasPermission('INVENTORY', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openRetailAllocationUI('${p.producto_id}')))">Configurar venta</button>` : ''}
            </div>
          </article>`;
    }).join('');

    setPageContent(`
      ${pageHeader(
          'Catálogo comercial',
          'Administra servicios y productos. En productos, solo destinas una parte del stock a venta; el resto sigue disponible para los procedimientos.',
          (hasPermission('SERVICES', 'CREATE') || hasPermission('INVENTORY', 'EDIT'))
              ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openCommercialItemForm()))">+ Nuevo</button>`
              : ''
      )}

      <div class="toolbar" style="margin-bottom:16px;gap:8px;flex-wrap:wrap">
        <button class="btn btn-sm" data-commercial-filter="TODOS">Todos</button>
        <button class="btn btn-sm" data-commercial-filter="SERVICIO">Servicios</button>
        <button class="btn btn-sm" data-commercial-filter="ADICIONAL">Adicionales</button>
        <button class="btn btn-sm" data-commercial-filter="PRODUCTO">Productos</button>
        <button class="btn btn-sm" data-commercial-filter="PAQUETE">Paquetes</button>
      </div>

      <div class="grid grid-3">
        ${serviceCards}${productCards || ''}
        ${(!serviceCards && !productCards) ? emptyState('No hay elementos en el catálogo') : ''}
      </div>
    `);

    qsa('[data-commercial-filter]').forEach(btn => {
        btn.addEventListener('click', GMSBusy.handler(() => applyCommercialCatalogFilterUI(btn.dataset.commercialFilter)));
    });
    applyCommercialCatalogFilterUI(commercialCatalogFilterUI);
};

function openCommercialItemForm() {
    openModal({
        title: 'Agregar al catálogo',
        subtitle: 'Elige qué vas a ofrecer. GMS mostrará únicamente los campos que correspondan.',
        size: 'lg',
        body: `
          <div class="grid grid-2">
            <button class="card card-pad" type="button" data-new-commercial="SERVICIO" style="text-align:left;cursor:pointer">
              <span class="eyebrow">SERVICIO</span><h3>Nivel de lavado / detailing</h3><p class="row-secondary">Reserva tiempo en Agenda y puede manejar precio por cilindrada.</p>
            </button>
            <button class="card card-pad" type="button" data-new-commercial="ADICIONAL" style="text-align:left;cursor:pointer">
              <span class="eyebrow">ADICIONAL</span><h3>Servicio adicional</h3><p class="row-secondary">Polichado, cadena, kit de arrastre u otro extra.</p>
            </button>
            <button class="card card-pad" type="button" data-new-commercial="PRODUCTO" style="text-align:left;cursor:pointer">
              <span class="eyebrow">PRODUCTO</span><h3>Producto para venta</h3><p class="row-secondary">Selecciona un producto que ya existe en Inventario y destina solo la cantidad que quieras vender.</p>
            </button>
            <button class="card card-pad" type="button" data-new-commercial="PAQUETE" style="text-align:left;cursor:pointer">
              <span class="eyebrow">PAQUETE</span><h3>Paquete comercial</h3><p class="row-secondary">Úsalo para ofertas o combinaciones comerciales.</p>
            </button>
          </div>`,
        footer: `<button class="btn" data-close-modal>Cerrar</button>`
    });

    qsa('[data-new-commercial]').forEach(btn => {
        btn.addEventListener('click', GMSBusy.handler(() => {
            const type = btn.dataset.newCommercial;
            closeModal();
            if (type === 'PRODUCTO') {
                openRetailAllocationUI('');
            } else {
                openServiceForm('', type);
            }
        }));
    });
}

async function openServiceForm(serviceId = '', presetType = 'SERVICIO') {
    const current = serviceId
        ? (await apiRead('services.get', { servicio_id: serviceId }, { ttlMs: 60000 })).servicio
        : {
            tipo: presetType || 'SERVICIO',
            permite_precio_cilindrada: true,
            precio_base: 0,
            visible_publico: true,
            requiere_inspeccion: false,
            requiere_calidad: false,
            duracion_total_min: presetType === 'ADICIONAL' ? 15 : (presetType === 'PAQUETE' ? 60 : 45)
        };

    const formId = `service-commercial-${Date.now()}`;
    const usesCylinder = commercialBoolUI(current.permite_precio_cilindrada);

    openModal({
        title: serviceId ? `Editar ${String(current.tipo || 'servicio').toLowerCase()}` : `Nuevo ${String(current.tipo || presetType || 'servicio').toLowerCase()}`,
        subtitle: 'Configura lo comercial y lo necesario para Agenda. El código interno lo maneja GMS.',
        size: 'lg',
        closeOnBackdrop: false,
        body: `
          <form id="${formId}" class="grid">
            <section class="card card-pad">
              <div class="form-grid">
                ${fieldHtml({
                    name: 'tipo',
                    label: 'Tipo de elemento',
                    type: 'select',
                    required: true,
                    options: [
                        { value: 'SERVICIO', label: 'Servicio principal' },
                        { value: 'ADICIONAL', label: 'Servicio adicional' },
                        { value: 'PAQUETE', label: 'Paquete comercial' }
                    ]
                }, current.tipo || presetType || 'SERVICIO')}
                ${fieldHtml({ name: 'nombre', label: 'Nombre comercial', required: true, placeholder: 'Ej. Nivel Pro' }, current.nombre)}
                ${fieldHtml({ name: 'categoria', label: 'Categoría', placeholder: 'Ej. Lavado, detailing, polichado' }, current.categoria)}
                ${fieldHtml({
                    name: 'duracion_total_min',
                    label: 'Espacio estimado en Agenda (min)',
                    type: 'number',
                    min: 0,
                    help: 'Solo reserva espacio; no obliga a que el trabajo dure exactamente ese tiempo.'
                }, current.duracion_total_min || 0)}
              </div>
            </section>

            <section class="card card-pad">
              <h3 style="margin-top:0">Precio</h3>
              <label class="form-check" style="margin-bottom:12px">
                <input type="checkbox" name="permite_precio_cilindrada" ${usesCylinder ? 'checked' : ''}>
                <span>Manejar precios diferentes para Baja / Media / Alta</span>
              </label>
              <div id="service-general-price" class="${usesCylinder ? 'is-hidden' : ''}">
                ${fieldHtml({ name: 'precio_base', label: 'Precio general', type: 'number', min: 0, required: !usesCylinder }, current.precio_base || 0)}
              </div>
              <div id="service-cylinder-note" class="notice ${usesCylinder ? '' : 'is-hidden'}">
                Después de guardar podrás entrar en <b>Configurar</b> y definir las tarifas Baja / Media / Alta sin alterar históricos.
              </div>
            </section>

            <section class="card card-pad">
              <div class="form-grid">
                <label class="form-check">
                  <input type="checkbox" name="visible_publico" ${commercialBoolUI(current.visible_publico) ? 'checked' : ''}>
                  <span>Visible para reservas / catálogo público</span>
                </label>
                <div></div>
                ${fieldHtml({ name: 'descripcion', label: 'Descripción', type: 'textarea', span: 2, placeholder: 'Qué incluye, alcance o condiciones.' }, current.descripcion)}
              </div>
            </section>
          </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">${serviceId ? 'Guardar cambios' : 'Crear'}</button>`
    });

    const form = qs(`#${formId}`);
    const cylinderCheck = form.elements.permite_precio_cilindrada;
    const generalBox = qs('#service-general-price');
    const cylinderNote = qs('#service-cylinder-note');

    const togglePriceMode = () => {
        const cylinder = cylinderCheck.checked;
        generalBox.classList.toggle('is-hidden', cylinder);
        cylinderNote.classList.toggle('is-hidden', !cylinder);
        const priceInput = form.elements.precio_base;
        if (priceInput) priceInput.required = !cylinder;
    };
    cylinderCheck.addEventListener('change', togglePriceMode);

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const values = readForm(form);
        values.requiere_inspeccion = false;
        values.requiere_calidad = false;
        values.codigo = serviceId ? current.codigo : commercialServiceCodeUI(values.nombre, values.tipo);
        if (values.permite_precio_cilindrada) values.precio_base = 0;

        const submit = qs(`[form="${formId}"]`);
        submit.disabled = true;
        try {
            if (serviceId) {
                values.servicio_id = serviceId;
                values.version = current.version;
                await apiCall('services.update', values);
            } else {
                await apiCall('services.create', values, { requestId: requestId('SRV') });
            }
            closeModal();
            invalidateData('services');
            invalidateData('commercial-products');
            toast('Elemento del catálogo guardado.', 'success');
            navigate('servicios', {}, false);
        } catch (error) {
            toast(error.message, 'error');
            submit.disabled = false;
        }
    }));
}

async function deleteServiceErrorUI(serviceId, name) {
    const ok = await confirmDialog({
        title: 'Retirar del catálogo',
        message: `Si “${name || 'este servicio'}” fue creado por error y nunca se utilizó, GMS lo eliminará definitivamente. Si ya aparece en reservas, órdenes, membresías o cualquier historial, no se borrará: quedará inactivo para conservar la trazabilidad.`,
        confirmLabel: 'Continuar'
    });
    if (!ok) return;

    try {
        const result = await apiCall('services.deleteError', { servicio_id: serviceId }, { requestId: requestId('DELSRV') });
        invalidateData('services');
        if (result && result.archived) {
            toast('El servicio tenía historial: quedó inactivo y se conservaron todos sus registros.', 'success');
        } else {
            toast('Servicio sin historial eliminado definitivamente.', 'success');
        }
        navigate('servicios', {}, false);
    } catch (error) {
        toast(error.message || 'No fue posible retirar el servicio.', 'error');
    }
}

async function openRetailAllocationUI(productId = '') {
    const inventoryData = await apiRead('inventory.list', { page: 1, pageSize: 100 }, { ttlMs: 15000 });
    const products = rowsOf(inventoryData).filter(p => String(p.estado || '').toUpperCase() === 'ACTIVO');
    if (!products.length) {
        openModal({
            title: 'Producto para venta',
            body: `<div class="notice">Primero crea el producto en Inventario. Después regresa aquí para destinar parte de su existencia a venta.</div>`,
            footer: `<button class="btn" data-close-modal>Cerrar</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>{closeModal();return navigate('inventario')})">Ir a Inventario</button>`
        });
        return;
    }

    const initial = products.find(p => String(p.producto_id) === String(productId)) || products[0];
    const formId = `retail-allocation-${Date.now()}`;
    const options = products.map(p => ({
        value: p.producto_id,
        label: `${p.nombre} · ${formatNumber(Number(p.stock_actual_cache || 0), 2)} ${inventoryUnitLabelUI(p.unidad_base || 'UNIDAD')}`
    }));

    openModal({
        title: productId ? 'Configurar producto de venta' : 'Destinar producto a venta',
        subtitle: 'No se crea otro inventario ni se descuenta nada. Solo separas una parte del stock total para venta.',
        size: 'lg',
        closeOnBackdrop: false,
        body: `
          <form id="${formId}" class="grid">
            <div class="form-grid">
              ${fieldHtml({ name: 'producto_id', label: 'Producto de Inventario', type: 'select', required: true, options }, initial.producto_id)}
              ${fieldHtml({ name: 'precio_venta', label: 'Precio de venta', type: 'number', min: 0, step: 'any', required: true }, initial.precio_venta || 0)}
              ${fieldHtml({ name: 'stock_venta_asignado', label: 'Cantidad destinada a venta', type: 'number', min: 0, step: 'any', required: true, help: 'Ej.: de 48 microfibras puedes destinar 10 a venta y quedan 38 para uso interno.' }, initial.stock_venta_asignado || 0)}
              ${fieldHtml({ name: 'cantidad_base_por_unidad_venta', label: 'Cada unidad vendida descuenta del inventario', type: 'number', min: 0.000001, step: 'any', required: true, help: `Microfibra: 1 ${inventoryUnitLabelUI(initial.unidad_base || 'UNIDAD')}. Botella de 1 L controlada en mL: 1000 mL.` }, initial.cantidad_base_por_unidad_venta || 1)}
              <label class="form-check" style="align-self:end;min-height:44px">
                <input type="checkbox" name="venta_publico" ${commercialBoolUI(initial.venta_publico) ? 'checked' : ''}>
                <span>Habilitado para vender</span>
              </label>
            </div>
            <div id="retail-allocation-preview" class="notice"></div>
          </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Guardar distribución</button>`
    });

    const form = qs(`#${formId}`);
    const preview = qs('#retail-allocation-preview');
    const productSelect = form.elements.producto_id;

    const selectedProduct = () => products.find(p => String(p.producto_id) === String(productSelect.value)) || products[0];
    const syncSelected = () => {
        const p = selectedProduct();
        form.elements.precio_venta.value = Number(p.precio_venta || 0);
        form.elements.stock_venta_asignado.value = Number(p.stock_venta_asignado || 0);
        form.elements.cantidad_base_por_unidad_venta.value = Number(p.cantidad_base_por_unidad_venta || 1);
        form.elements.venta_publico.checked = commercialBoolUI(p.venta_publico);
        updatePreview();
    };
    const updatePreview = () => {
        const p = selectedProduct();
        const total = Math.max(0, Number(p.stock_actual_cache || 0));
        const saleQty = Math.max(0, Number(form.elements.stock_venta_asignado.value || 0));
        const basePerSaleUnit = Math.max(0.000001, Number(form.elements.cantidad_base_por_unidad_venta.value || 1));
        const internal = Math.max(0, total - Math.min(total, saleQty));
        const saleUnits = basePerSaleUnit > 0 ? Math.floor((saleQty + 0.000001) / basePerSaleUnit) : 0;
        preview.innerHTML = `<div class="info-list">
          <div class="info-row"><span>Stock físico total</span><strong>${formatNumber(total, 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
          <div class="info-row"><span>Destinado a venta</span><strong>${formatNumber(saleQty, 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
          <div class="info-row"><span>Disponible para procedimientos</span><strong>${formatNumber(internal, 2)} ${escapeHtml(inventoryUnitLabelUI(p.unidad_base || 'UNIDAD'))}</strong></div>
          <div class="info-row"><span>Unidades de venta disponibles</span><strong>${formatNumber(saleUnits, 0)}</strong></div>
          <div class="row-secondary" style="margin-top:8px">Destinar no mueve el Kardex. La salida real solo ocurre cuando efectivamente vendes el producto.</div>
        </div>`;
    };

    productSelect.addEventListener('change', syncSelected);
    form.elements.stock_venta_asignado.addEventListener('input', updatePreview);
    form.elements.cantidad_base_por_unidad_venta.addEventListener('input', updatePreview);
    updatePreview();

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const values = readForm(form);
        const p = selectedProduct();
        const total = Math.max(0, Number(p.stock_actual_cache || 0));
        const saleQty = Math.max(0, Number(values.stock_venta_asignado || 0));
        const price = Math.max(0, Number(values.precio_venta || 0));
        const basePerSaleUnit = Math.max(0.000001, Number(values.cantidad_base_por_unidad_venta || 1));
        if (saleQty > total + 0.000001) {
            toast(`No puedes destinar ${formatNumber(saleQty, 2)} si el stock total es ${formatNumber(total, 2)}.`, 'error');
            return;
        }
        if (values.venta_publico && price <= 0) {
            toast('Indica un precio de venta mayor a cero.', 'error');
            return;
        }
        if (values.venta_publico && saleQty <= 0) {
            toast('Destina una cantidad a venta o desactiva “Habilitado para vender”.', 'error');
            return;
        }
        const submit = qs(`[form="${formId}"]`);
        submit.disabled = true;
        try {
            await apiCall('commercial.products.configure', {
                producto_id: p.producto_id,
                version: p.version,
                precio_venta: price,
                stock_venta_asignado: saleQty,
                cantidad_base_por_unidad_venta: basePerSaleUnit,
                venta_publico: !!values.venta_publico
            });
            closeModal();
            invalidateData('commercial-products');
            invalidateData('inventory');
            toast('Distribución guardada. El stock total no fue modificado.', 'success');
            navigate('servicios', {}, false);
        } catch (error) {
            toast(error.message, 'error');
            submit.disabled = false;
        }
    }));
}

async function openRetailSaleUI(productId) {
    const [catalog, clients] = await Promise.all([
        apiRead('commercial.products.list', {}),
        getClients()
    ]);
    const product = (catalog.items || []).find(item => String(item.producto_id) === String(productId));
    if (!product) {
        toast('El producto ya no está disponible para venta.', 'error');
        return;
    }

    const totalStock = Math.max(0, Number(product.stock_total ?? product.stock_actual_cache ?? 0));
    const saleStock = Math.max(0, Math.min(totalStock, Number(product.stock_venta_asignado || 0)));
    const price = Math.max(0, Number(product.precio_venta || 0));
    const basePerSaleUnit = Math.max(0.000001, Number(product.cantidad_base_por_unidad_venta || 1));
    const saleUnitsAvailable = Math.floor((saleStock + 0.000001) / basePerSaleUnit);
    const formId = `retail-sale-${Date.now()}`;

    openModal({
        title: `Vender · ${escapeHtml(product.nombre)}`,
        subtitle: `Disponible para venta: ${formatNumber(saleStock, 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))} · ${formatNumber(saleUnitsAvailable, 0)} unidad(es) de venta`,
        size: 'lg',
        closeOnBackdrop: false,
        body: `
          <form id="${formId}" class="grid">
            <section class="card card-pad">
              <div class="info-list">
                <div class="info-row"><span>Precio de venta</span><strong>${formatMoney(price)}</strong></div>
                <div class="info-row"><span>Destinado a venta</span><strong>${formatNumber(saleStock, 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))}</strong></div>
                <div class="info-row"><span>Reservado para procedimientos</span><strong>${formatNumber(Math.max(0, totalStock - saleStock), 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))}</strong></div>
                <div class="info-row"><span>Cada unidad vendida descuenta</span><strong>${formatNumber(basePerSaleUnit, 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))}</strong></div>
              </div>
            </section>
            <div class="form-grid">
              ${fieldHtml({ name: 'cantidad', label: 'Unidades de venta', type: 'number', min: 1, step: 1, required: true, help: `Máximo disponible: ${formatNumber(saleUnitsAvailable, 0)}` }, 1)}
              ${fieldHtml({
                  name: 'cliente_id',
                  label: 'Cliente (opcional)',
                  type: 'select',
                  options: [{ value: '', label: 'Venta de mostrador / sin cliente' }].concat(optionList(clients, 'cliente_id', c => `${c.nombre_completo} · ${c.celular || ''}`))
              }, '')}
            </div>
            <div id="retail-sale-preview" class="notice"></div>
          </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">CREAR VENTA Y COBRAR</button>`
    });

    const form = qs(`#${formId}`);
    const preview = qs('#retail-sale-preview');
    const updatePreview = () => {
        const qty = Math.max(0, Number(form.elements.cantidad.value || 0));
        const baseQty = qty * basePerSaleUnit;
        const total = qty * price;
        preview.innerHTML = `<div class="info-list">
          <div class="info-row"><span>Total venta</span><strong>${formatMoney(total)}</strong></div>
          <div class="info-row"><span>Se descontará del inventario</span><strong>${formatNumber(baseQty, 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))}</strong></div>
          <div class="info-row"><span>Quedará destinado a venta</span><strong>${formatNumber(Math.max(0, saleStock - baseQty), 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))}</strong></div>
          <div class="info-row"><span>Stock físico después</span><strong>${formatNumber(Math.max(0, totalStock - baseQty), 2)} ${escapeHtml(inventoryUnitLabelUI(product.unidad_base || 'UNIDAD'))}</strong></div>
        </div>`;
    };
    form.elements.cantidad.addEventListener('input', updatePreview);
    updatePreview();

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const values = readForm(form);
        const qty = Number(values.cantidad || 0);
        if (!(qty > 0) || qty > saleUnitsAvailable + 0.000001) {
            toast(`Cantidad inválida. Unidades de venta disponibles: ${formatNumber(saleUnitsAvailable, 0)}.`, 'error');
            return;
        }

        const submit = qs(`[form="${formId}"]`);
        submit.disabled = true;
        try {
            const sale = await apiCall('commercial.products.sell', {
                cliente_id: values.cliente_id || '',
                items: [{ producto_id: product.producto_id, cantidad: qty }]
            }, { requestId: requestId('RETAIL') });

            closeModal();
            invalidateData('commercial-products');
            invalidateData('inventory');
            toast(`Venta ${sale.numero_venta || ''} creada. Se descontó únicamente la cantidad vendida.`, 'success');
            openPaymentModal(sale.venta_id, Number(sale.saldo_cache || sale.total || 0), sale.numero_venta || sale.venta_id);
        } catch (error) {
            toast(error.message, 'error');
            submit.disabled = false;
        }
    }));
}

async function openServiceDetail(serviceId) {
    const [data, categories] = await Promise.all([
        apiRead('services.get', { servicio_id: serviceId }, { ttlMs: 60000 }),
        apiRead('cylinder.list', {}, { ttlMs: 300000 })
    ]);

    const service = data.servicio;
    const activePrices = (data.precios || [])
        .filter(price => price.activo)
        .sort((a, b) => {
            const categoryA = categories.find(c => c.categoria_cilindrada_id === a.categoria_cilindrada_id);
            const categoryB = categories.find(c => c.categoria_cilindrada_id === b.categoria_cilindrada_id);
            return Number(categoryA?.orden || 999) - Number(categoryB?.orden || 999);
        });

    const linkedProducts = (data.insumos || []).filter(item => item.activo);

    openModal({
        title: service.nombre,
        subtitle: `${service.codigo} · precios y relación con inventario`,
        size: 'xl',
        body: `
          <div class="grid grid-2">
            <section class="card">
              <div class="card-head"><div><h3>Precios vigentes</h3><p>${service.permite_precio_cilindrada ? 'Tarifas por cilindrada' : 'Tarifa general'}</p></div></div>
              <div class="card-body">
                ${renderTable([
                    {
                        label: 'Cilindrada',
                        key: 'categoria_cilindrada_id',
                        render: value => escapeHtml((categories.find(c => c.categoria_cilindrada_id === value) || {}).nombre || 'General')
                    },
                    { label: 'Precio', key: 'precio', render: value => formatMoney(value) },
                    { label: 'Desde', key: 'fecha_desde', render: value => formatDate(value) }
                ], activePrices, {
                    emptyTitle: service.permite_precio_cilindrada ? 'Faltan precios por cilindrada' : 'Sin precio vigente'
                })}
                ${hasPermission('SERVICES', 'PRICE_CHANGE')
                    ? `<button class="btn btn-primary" style="margin-top:12px" onclick="return GMSBusy.run(this,event,()=>(openServicePriceForm('${serviceId}')))">Cambiar precio</button>`
                    : ''}
              </div>
            </section>

            <section class="card">
              <div class="card-head"><div><h3>Información</h3><p>Datos operativos y comerciales</p></div></div>
              <div class="card-body info-list">
                <div class="info-row"><span>Tipo</span><strong>${escapeHtml(service.tipo || 'SERVICIO')}</strong></div>
                <div class="info-row"><span>Espacio sugerido en Agenda</span><strong>${formatNumber(service.duracion_total_min || 0)} min</strong></div>
                <div class="info-row"><span>Reserva pública</span><strong>${service.visible_publico ? 'Sí' : 'No'}</strong></div>
                <div class="info-row"><span>Estado</span><strong>${escapeHtml(service.estado || '')}</strong></div>
                ${service.descripcion ? `<div class="notice" style="margin-top:12px">${escapeHtml(service.descripcion)}</div>` : ''}
              </div>
            </section>
          </div>

          <section class="card" style="margin-top:16px">
            <div class="card-head">
              <div><h3>Productos relacionados</h3><p>Sirven para estimar cuánto cuesta realmente prestar este servicio.</p></div>
              <button class="btn btn-sm" onclick="navigate('inventario');closeModal()">Configurar en Inventario</button>
            </div>
            <div class="card-body">
              ${linkedProducts.length
                  ? renderTable([
                      { label: 'Producto', key: 'producto_nombre' },
                      { label: 'Unidad', key: 'producto_unidad' },
                      { label: 'Costo actual', key: 'producto_costo_promedio', render: v => formatMoney(v) }
                    ], linkedProducts)
                  : emptyState('Todavía no hay productos relacionados con este servicio')}
              <div class="notice" style="margin-top:12px">
                El consumo se estima con inventario y conteos físicos; no necesitas registrar mililitros por cada moto.
              </div>
            </div>
          </section>
        `
    });
}

async function openServicePriceForm(serviceId) {
    const [data, categories] = await Promise.all([
        apiRead('services.get', { servicio_id: serviceId }, { ttlMs: 60000 }),
        apiRead('cylinder.list', {}, { ttlMs: 300000 })
    ]);
    const service = data.servicio;
    const options = service.permite_precio_cilindrada
        ? optionList(categories, 'categoria_cilindrada_id', category => category.nombre)
        : [{ value: '', label: 'Precio general' }];

    openFormModal({
        title: service.permite_precio_cilindrada ? 'Cambiar precio por cilindrada' : 'Cambiar precio general',
        fields: [
            {
                name: 'categoria_cilindrada_id',
                label: service.permite_precio_cilindrada ? 'Categoría de cilindrada' : 'Tipo de precio',
                type: 'select',
                options: options,
                required: service.permite_precio_cilindrada,
                span: 2
            },
            { name: 'precio', label: 'Nuevo precio', type: 'number', min: 0, required: true },
            { name: 'fecha_desde', label: 'Vigente desde', type: 'date' }
        ],
        submitLabel: 'Aplicar nuevo precio',
        onSubmit: async values => {
            values.servicio_id = serviceId;
            await apiCall('services.price', values, { requestId: requestId('PRICE') });
            closeModal();
            invalidateData('services');
            toast('Precio actualizado sin alterar históricos.', 'success');
            openServiceDetail(serviceId);
        }
    });
}


/* =========================================================
 * PRECIOS EN VISTA PREVIA R14
 * Consulta la tarifa vigente real por servicio/cilindrada.
 * ======================================================= */
const GMS_SERVICE_PRICE_CACHE_UI = {};
const GMS_SERVICE_PRICE_PROMISE_CACHE_UI = {};

async function getServicePriceUI(service, categoryId) {
    if (!service) return 0;

    const serviceId = String(service.servicio_id || '');
    const categoryKey = String(categoryId || '');
    const cacheKey = `${serviceId}::${categoryKey}`;

    if (Object.prototype.hasOwnProperty.call(GMS_SERVICE_PRICE_CACHE_UI, cacheKey)) {
        return Number(GMS_SERVICE_PRICE_CACHE_UI[cacheKey] || 0);
    }
    if (GMS_SERVICE_PRICE_PROMISE_CACHE_UI[cacheKey]) {
        return GMS_SERVICE_PRICE_PROMISE_CACHE_UI[cacheKey];
    }

    const loadPromise = (async () => {
        let price = Number(service.precio_base || 0);

        try {
            const data = await apiRead('services.get', { servicio_id: serviceId }, { ttlMs: 60000 });
            const prices = (data && data.precios ? data.precios : []).filter(row => row && row.activo !== false);

            const asTime = value => {
                const d = parseDateSafe(value);
                return d ? d.getTime() : 0;
            };

            const today = Date.now();
            const candidates = prices.filter(row => {
                const from = row.fecha_desde ? asTime(row.fecha_desde) : 0;
                const to = row.fecha_hasta ? asTime(row.fecha_hasta) : 0;
                return (!from || from <= today) && (!to || to >= today);
            });

            const exact = candidates
                .filter(row => String(row.categoria_cilindrada_id || '') === categoryKey)
                .sort((a, b) => asTime(b.fecha_desde) - asTime(a.fecha_desde));

            const general = candidates
                .filter(row => !String(row.categoria_cilindrada_id || ''))
                .sort((a, b) => asTime(b.fecha_desde) - asTime(a.fecha_desde));

            const chosen = exact[0] || general[0];
            if (chosen) price = Number(chosen.precio || 0);
            else if (data && data.servicio) price = Number(data.servicio.precio_base || price || 0);
        } catch (error) {
            console.warn('No fue posible consultar el precio vigente del servicio', serviceId, error);
        }

        GMS_SERVICE_PRICE_CACHE_UI[cacheKey] = Math.max(0, Number(price || 0));
        return GMS_SERVICE_PRICE_CACHE_UI[cacheKey];
    })();

    GMS_SERVICE_PRICE_PROMISE_CACHE_UI[cacheKey] = loadPromise;
    try {
        return await loadPromise;
    } finally {
        delete GMS_SERVICE_PRICE_PROMISE_CACHE_UI[cacheKey];
    }
}

/* =========================================================
 * BENEFICIOS CRM R9 — membresías, fidelización y alianzas
 * ======================================================= */
async function getClientBenefitsUI(clientId) {
    if (!clientId) return { membresias: [], alianzas: [], descuentos_fidelizacion: [] };
    return await apiRead('benefits.clientContext', { cliente_id: clientId }, { ttlMs: 15000 });
}

function benefitPreviewHtmlUI(container, radioName, baseTotal, mainPrice) {
    const total = Math.max(0, Number(baseTotal || 0));
    const principal = Math.max(0, Number(mainPrice || 0));
    const selected = container ? (qs(`input[name="${radioName}"]:checked`, container) || {}) : {};
    const mode = selected.value || 'NORMAL';
    const data = (container && container._gmsBenefitData) || { membresias: [], alianzas: [] };

    if (mode === 'DISC') {
        const typeEl = container && qs(`[name="${radioName}_discount_type"]`, container);
        const valueEl = container && qs(`[name="${radioName}_discount_value"]`, container);
        const type = String((typeEl && typeEl.value) || 'PORCENTAJE').toUpperCase();
        const value = Math.max(0, Number((valueEl && valueEl.value) || 0));
        const discount = Math.min(total, type === 'MONTO' ? value : total * Math.min(100, value) / 100);
        const finalTotal = Math.max(0, total - discount);
        return `<div class="info-list" style="margin-top:8px"><div class="info-row"><span>Subtotal</span><strong>${formatMoney(total)}</strong></div><div class="info-row"><span>Descuento ${type === 'MONTO' ? '' : `(${formatNumber(value)}%)`}</span><strong>− ${formatMoney(discount)}</strong></div><div class="info-row"><span>Total estimado</span><strong>${formatMoney(finalTotal)}</strong></div></div>`;
    }

    if (mode.indexOf('MEM:') === 0) {
        const id = mode.slice(4);
        const membership = (data.membresias || []).find(m => String(m.membresia_id) === String(id));
        const available = membership ? Number(membership.cantidad_disponible || 0) : 0;
        const extras = Math.max(0, total - principal);
        return `<div class="info-list" style="margin-top:8px"><div class="info-row"><span>Membresía</span><strong>Consume 1 uso</strong></div><div class="info-row"><span>Disponibles después</span><strong>${formatNumber(Math.max(0, available - 1))}</strong></div>${extras > 0 ? `<div class="info-row"><span>Adicionales a pagar</span><strong>${formatMoney(extras)}</strong></div>` : `<div class="info-row"><span>A pagar por esta atención</span><strong>${formatMoney(0)}</strong></div>`}</div>`;
    }

    if (mode.indexOf('ALI:') === 0) {
        const id = mode.slice(4);
        let benefit = null;
        (data.alianzas || []).some(a => {
            benefit = (a.beneficios || []).find(b => String(b.alianza_beneficio_id) === String(id));
            return !!benefit;
        });
        if (benefit) {
            const scope = String(benefit.aplica_a || 'TODO').toUpperCase();
            const target = scope === 'ADICIONAL' ? Math.max(0, total - principal) : (scope === 'PRINCIPAL' ? principal : total);
            let discount = 0;
            if (Number(benefit.descuento_pct || 0) > 0) discount = target * Math.min(100, Number(benefit.descuento_pct || 0)) / 100;
            else if (Number(benefit.valor_bono || 0) > 0) discount = Math.min(target, Number(benefit.valor_bono || 0));
            const finalTotal = Math.max(0, total - discount);
            return `<div class="info-list" style="margin-top:8px"><div class="info-row"><span>Subtotal</span><strong>${formatMoney(total)}</strong></div><div class="info-row"><span>Beneficio alianza</span><strong>− ${formatMoney(discount)}</strong></div><div class="info-row"><span>Total estimado</span><strong>${formatMoney(finalTotal)}</strong></div></div>`;
        }
    }

    return `<div class="info-list" style="margin-top:8px"><div class="info-row"><span>Total estimado</span><strong>${formatMoney(total)}</strong></div></div>`;
}

function bindBenefitPreviewEventsUI(container) {
    if (!container) return;
    qsa('input[type="radio"], input[type="number"], select', container).forEach(el => {
        const eventName = el.tagName === 'INPUT' && el.type === 'number' ? 'input' : 'change';
        el.addEventListener(eventName, () => container.dispatchEvent(new CustomEvent('gmsbenefitchange')));
    });
}

function membershipChoiceLabelUI(m) {
    return `${m.plan_nombre || 'Membresía'} · ${formatNumber(m.cantidad_disponible || 0)} de ${formatNumber(m.cantidad_incluida || 0)} usos disponibles`;
}

async function renderClientBenefitChooserUI(container, clientId, serviceId, radioName) {
    if (!container) return;
    if (!clientId) {
        container._gmsBenefitData = { membresias: [], alianzas: [], descuentos_fidelizacion: [] };
        container.innerHTML = `<div class="card card-pad" style="margin-top:12px"><strong>Forma de cobro</strong><div class="row-secondary">Para clientes nuevos puedes cobrar normal o aplicar un descuento en porcentaje o en pesos. Membresías y alianzas aparecen al seleccionar un cliente existente.</div><div class="grid" style="gap:8px;margin-top:12px"><label class="quick-addon"><input type="radio" name="${escapeHtml(radioName)}" value="NORMAL" checked><span><strong>Cobro normal</strong><small>Tarifa completa del servicio.</small></span></label><label class="quick-addon"><input type="radio" name="${escapeHtml(radioName)}" value="DISC"><span><strong>Aplicar descuento</strong><small>En porcentaje o en pesos.</small></span></label><div class="form-grid" style="margin:0 0 4px 28px;max-width:460px"><label class="field"><span>Tipo</span><select name="${escapeHtml(radioName)}_discount_type"><option value="PORCENTAJE">% Porcentaje</option><option value="MONTO">$ Valor fijo</option></select></label><label class="field"><span>Valor</span><input type="number" name="${escapeHtml(radioName)}_discount_value" min="0" step="0.1" placeholder="Ej. 10 o 10000"></label></div></div></div>`;
        bindBenefitPreviewEventsUI(container);
        return;
    }
    container.innerHTML = `<div class="row-secondary">Consultando beneficios del cliente…</div>`;
    try {
        const data = await getClientBenefitsUI(clientId);
        container._gmsBenefitData = data;
        const memberships = (data.membresias || []).filter(m => !serviceId || !m.servicio_id || m.servicio_id === serviceId);
        const alliances = data.alianzas || [];
        const activeMemberships = memberships.filter(m => m.estado === 'ACTIVA' && Number(m.cantidad_disponible || 0) > 0);
        const allianceBenefits = [];
        alliances.forEach(a => (a.beneficios || []).filter(b => b.disponible).forEach(b => {
            if (!serviceId || !b.servicio_id || b.servicio_id === serviceId || String(b.aplica_a || '').toUpperCase() === 'ADICIONAL') {
                allianceBenefits.push({ alianza: a, beneficio: b });
            }
        }));
        container.innerHTML = `
          <div class="card card-pad" style="margin-top:12px">
            <div data-benefits-ui="R11"><strong>Forma de cobro / beneficio</strong><div class="row-secondary">Cobro normal, membresía, descuento en % o pesos, o alianza. Elige una sola opción.</div></div>
            <div class="grid" style="gap:8px;margin-top:12px">
              <label class="quick-addon"><input type="radio" name="${escapeHtml(radioName)}" value="NORMAL" checked><span><strong>Cobro normal</strong><small>Tarifa completa del servicio.</small></span></label>
              ${activeMemberships.map(m => `<label class="quick-addon"><input type="radio" name="${escapeHtml(radioName)}" value="MEM:${escapeHtml(m.membresia_id)}"><span><strong>Usar membresía</strong><small>${escapeHtml(membershipChoiceLabelUI(m))}</small></span></label>`).join('')}
              <label class="quick-addon"><input type="radio" name="${escapeHtml(radioName)}" value="DISC"><span><strong>Aplicar descuento</strong><small>Descuento manual en porcentaje o pesos.</small></span></label>
              <div class="form-grid" style="margin:0 0 4px 28px;max-width:460px"><label class="field"><span>Tipo</span><select name="${escapeHtml(radioName)}_discount_type"><option value="PORCENTAJE">% Porcentaje</option><option value="MONTO">$ Valor fijo</option></select></label><label class="field"><span>Valor</span><input type="number" name="${escapeHtml(radioName)}_discount_value" min="0" step="0.1" placeholder="Ej. 10 o 10000"></label></div>
              ${allianceBenefits.map(x => `<label class="quick-addon"><input type="radio" name="${escapeHtml(radioName)}" value="ALI:${escapeHtml(x.beneficio.alianza_beneficio_id)}"><span><strong>${escapeHtml(x.alianza.nombre)}</strong><small>${escapeHtml(x.beneficio.nombre)}${Number(x.beneficio.descuento_pct||0)>0 ? ` · ${formatNumber(x.beneficio.descuento_pct)}%` : ''}${Number(x.beneficio.valor_bono||0)>0 ? ` · bono ${formatMoney(x.beneficio.valor_bono)}` : ''}</small></span></label>`).join('')}
            </div>
            ${memberships.length && !activeMemberships.length ? `<div class="notice" style="margin-top:10px">La membresía existe, pero está agotada, vencida o no cubre el servicio seleccionado.</div>` : ''}
            ${alliances.length ? `<div class="row-secondary" style="margin-top:10px"><strong>Alianzas:</strong> ${alliances.map(a => escapeHtml(a.nombre)).join(' · ')}</div>` : ''}
          </div>`;
        bindBenefitPreviewEventsUI(container);
        container.dispatchEvent(new CustomEvent('gmsbenefitchange'));
    } catch (error) {
        container.innerHTML = `<div class="notice">No fue posible consultar beneficios: ${escapeHtml(error.message)}</div>`;
    }
}

function orderBenefitsHtmlUI(data, order) {
    const memberships = data.membresias || [];
    const alliances = data.alianzas || [];
    const loyalty = data.descuentos_fidelizacion || [];
    const membershipHtml = memberships.length ? memberships.map(m => `
      <div class="info-row"><span>${escapeHtml(m.plan_nombre || 'Membresía')}</span><strong>${formatNumber(m.cantidad_disponible || 0)}/${formatNumber(m.cantidad_incluida || 0)}</strong></div>
      ${m.estado === 'ACTIVA' && Number(m.cantidad_disponible || 0) > 0 ? `<button class="btn btn-sm btn-primary" style="width:100%;margin-bottom:8px" onclick="return GMSBusy.run(this,event,()=>(applyOrderMembershipUI('${order.orden_id}','${m.membresia_id}')))">Usar membresía</button>` : `<div class="row-secondary" style="margin-bottom:8px">${escapeHtml(m.estado || 'Sin disponibilidad')}</div>`}
    `).join('') : `<div class="row-secondary">Sin membresía activa.</div>`;
    const loyaltyHtml = loyalty.length ? `<div style="margin-top:12px"><strong>Descuentos configurados</strong><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${loyalty.map(r => `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(applyOrderLoyaltyUI('${order.orden_id}','${r.regla_id}',${Number(r.descuento_pct || 0)},'${escapeHtml((r.nombre || 'Fidelización').replace(/'/g, '&#39;'))}')))">${formatNumber(r.descuento_pct)}%</button>`).join('')}</div></div>` : '';
    const allianceButtons = [];
    alliances.forEach(a => (a.beneficios || []).filter(b => b.disponible).forEach(b => allianceButtons.push(`<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(applyOrderAllianceUI('${order.orden_id}','${b.alianza_beneficio_id}')))">${escapeHtml(a.nombre)} · ${escapeHtml(b.nombre)}</button>`)));
    const alliancesHtml = alliances.length ? `<div style="margin-top:12px"><strong>Alianzas</strong><div class="row-secondary">${alliances.map(a => escapeHtml(a.nombre)).join(' · ')}</div>${allianceButtons.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${allianceButtons.join('')}</div>` : '<div class="row-secondary">Sin beneficios disponibles.</div>'}</div>` : '';
    return `<section class="card card-pad"><h3 style="margin-top:0">Beneficios del cliente</h3>${membershipHtml}${loyaltyHtml}<div style="margin-top:12px"><strong>Descuento manual</strong><div style="margin-top:8px"><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openOrderManualDiscountUI('${order.orden_id}')))">Aplicar descuento</button></div></div>${alliancesHtml}<div class="row-secondary" style="margin-top:10px">Aplica el beneficio antes de cobrar. GMS conserva el valor original, el descuento y el total final.</div></section>`;
}

async function applyOrderMembershipUI(orderId, membershipId) {
    if (!await confirmDialog({ title: 'Usar membresía', message: 'Este servicio quedará cubierto por la membresía y no se cobrará nuevamente.', confirmLabel: 'Usar membresía' })) return;
    try {
        await apiCall('benefits.membership.apply', { orden_id: orderId, membresia_id: membershipId }, { requestId: requestId('MBRUSE') });
        toast('Membresía aplicada. Se descontó un uso disponible.', 'success');
        openOrderWorkspace(orderId);
    } catch (error) { toast(error.message, 'error'); }
}

async function applyOrderLoyaltyUI(orderId, ruleId, pct, name) {
    if (!await confirmDialog({ title: 'Aplicar descuento', message: `Aplicar ${pct}% de descuento de fidelización a esta orden?`, confirmLabel: 'Aplicar' })) return;
    try {
        await apiCall('benefits.loyalty.apply', { orden_id: orderId, regla_id: ruleId, descuento_pct: pct, origen: 'FIDELIZACION', nombre }, { requestId: requestId('LOYUSE') });
        toast('Descuento aplicado.', 'success'); openOrderWorkspace(orderId);
    } catch (error) { toast(error.message, 'error'); }
}

async function openOrderManualDiscountUI(orderId) {
    openFormModal({
      title: 'Aplicar descuento',
      fields: [
        {name:'descuento_tipo',label:'Tipo de descuento',type:'select',options:[{value:'PORCENTAJE',label:'% Porcentaje'},{value:'MONTO',label:'$ Valor fijo'}],required:true},
        {name:'descuento_valor',label:'Valor',type:'number',min:0.1,step:'0.1',required:true},
        {name:'motivo',label:'Motivo / referencia',placeholder:'Ej. fidelización, cortesía, promoción',span:2}
      ],
      values:{descuento_tipo:'PORCENTAJE'},
      submitLabel:'Aplicar descuento',
      onSubmit: async values => {
        const tipo = String(values.descuento_tipo || 'PORCENTAJE').toUpperCase();
        const valor = Number(values.descuento_valor || 0);
        if (!(valor > 0)) { toast('Escribe un valor de descuento mayor que cero.','error'); return; }
        if (tipo === 'PORCENTAJE' && valor > 100) { toast('El descuento porcentual no puede superar 100%.','error'); return; }
        const payload = { orden_id: orderId, descuento_tipo: tipo, origen:'MANUAL', nombre: values.motivo || 'Descuento manual' };
        if (tipo === 'MONTO') payload.descuento_monto = valor; else payload.descuento_pct = valor;
        await apiCall('benefits.discount.apply', payload, { requestId: requestId('DISCOUNT') });
        closeModal(); toast('Descuento aplicado.','success'); openOrderWorkspace(orderId);
      }
    });
}

async function applyOrderAllianceUI(orderId, benefitId) {
    if (!await confirmDialog({ title: 'Aplicar beneficio de alianza', message: 'El beneficio se aplicará a esta orden y quedará registrado.', confirmLabel: 'Aplicar' })) return;
    try {
        await apiCall('alliances.benefit.apply', { orden_id: orderId, alianza_beneficio_id: benefitId }, { requestId: requestId('ALIUSE') });
        toast('Beneficio de alianza aplicado.', 'success'); openOrderWorkspace(orderId);
    } catch (error) { toast(error.message, 'error'); }
}

async function openClientBenefitsUI(clientId) {
    const data = await getClientBenefitsUI(clientId);
    const memberships = data.membresias || [];
    const alliances = data.alianzas || [];
    openModal({
      title: 'Control de beneficios del cliente', size: 'lg',
      body: `<div class="grid" style="gap:16px">
        <section class="card"><div class="card-head"><div><h3>Membresías</h3><p>Usos incluidos, consumidos y disponibles.</p></div></div><div class="card-body">${memberships.length ? renderTable([
          {label:'Membresía',key:'plan_nombre'},
          {label:'Incluidos',key:'cantidad_incluida'},
          {label:'Usados',key:'cantidad_usada'},
          {label:'Disponibles',key:'cantidad_disponible'},
          {label:'Vence',key:'fecha_vencimiento',render:v=>formatDate(v)},
          {label:'Estado',key:'estado',render:v=>statusBadge(v)},
          {label:'',key:'membresia_id',render:v=>isAdministratorUI()?`<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>{closeModal();return deleteMembershipErrorUI('${v}')})">Eliminar definitivamente</button>`:''}
        ], memberships) : emptyState('Sin membresías con usos')}</div></section>
        <section class="card"><div class="card-head"><div><h3>Alianzas</h3></div></div><div class="card-body">${alliances.length ? alliances.map(a => `<div class="card card-pad" style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><strong>${escapeHtml(a.nombre)}</strong><div class="row-secondary">${escapeHtml(a.tipo || '')}</div></div>${isAdministratorUI() && a.cliente_alianza_id ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>{closeModal();return deleteClientAlliancePermanentUI('${a.cliente_alianza_id}')})">Eliminar vínculo</button>` : ''}</div><div style="margin-top:6px">${(a.beneficios||[]).map(b=>`${escapeHtml(b.nombre)} ${b.disponible ? '· disponible' : '· utilizado/agotado'}`).join('<br>')}</div></div>`).join('') : emptyState('Sin alianzas asignadas')}</div></section>
      </div>`,
      footer: `<button class="btn" data-close-modal>Cerrar</button>`
    });
}

async function openAllianceForm(r = {}) {
    openFormModal({
      title: r.alianza_id ? 'Editar alianza' : 'Nueva alianza',
      values: Object.assign({ estado:'ACTIVA', tipo:'GRUPO_MOTERO', meta_servicios_mes:0, alerta_meses_baja:2 }, r),
      fields: [
        {name:'nombre',label:'Nombre de la alianza',required:true,span:2},
        {name:'tipo',label:'Tipo',type:'select',options:[
          {value:'EMPRESA',label:'Empresa'}, {value:'GRUPO_MOTERO',label:'Grupo motero'},
          {value:'CDA',label:'CDA / tecnomecánica'}, {value:'ACEITES',label:'Aceites / lubricantes'},
          {value:'LLANTAS',label:'Llantas'}, {value:'ESTACION_SERVICIO',label:'Estación de servicio / gasolina'},
          {value:'TALLER',label:'Taller / concesionario'}, {value:'OTRO',label:'Otro'}
        ],required:true},
        {name:'contacto',label:'Contacto'}, {name:'telefono',label:'Teléfono'},
        {name:'fecha_inicio',label:'Inicio',type:'date'}, {name:'fecha_fin',label:'Fin',type:'date'},
        {name:'meta_servicios_mes',label:'Meta de servicios por mes',type:'number',min:0,help:'0 = solo seguimiento, sin meta'},
        {name:'alerta_meses_baja',label:'Meses de baja actividad para revisar',type:'number',min:1,max:12},
        {name:'descripcion',label:'Descripción / acuerdo / condiciones',type:'textarea',span:2},
        {name:'estado',label:'Estado',type:'select',options:['ACTIVA','INACTIVA']}
      ],
      submitLabel:'Guardar alianza',
      onSubmit: async values => { if (r.alianza_id) { values.alianza_id=r.alianza_id; values.version=r.version; } await apiCall('alliances.save', values); closeModal(); toast('Alianza guardada.','success'); navigate('membresias',{},false); }
    });
}

async function openAllianceBenefitForm() {
    const [alliances, services] = await Promise.all([apiRead('alliances.list',{}, { ttlMs: 30000 }), getServices()]);
    openFormModal({ title:'Agregar beneficio de alianza', fields:[
      {name:'alianza_id',label:'Alianza',type:'select',required:true,options:optionList(alliances.items||[],'alianza_id',a=>a.nombre),span:2},
      {name:'nombre',label:'Nombre del beneficio',required:true,span:2},
      {name:'tipo_beneficio',label:'Tipo',type:'select',required:true,options:[
        {value:'DESCUENTO',label:'Descuento %'}, {value:'BONO_MONTO',label:'Bono por valor $'}, {value:'PRECIO_ESPECIAL',label:'Precio especial'}
      ]},
      {name:'aplica_a',label:'Aplica a',type:'select',options:[{value:'TODO',label:'Cualquier ítem'},{value:'SERVICIO',label:'Servicio principal'},{value:'ADICIONAL',label:'Servicios adicionales'}]},
      {name:'servicio_id',label:'Servicio específico (opcional)',type:'select',options:optionList(services.filter(s=>s.estado==='ACTIVO'),'servicio_id',s=>s.nombre)},
      {name:'descuento_pct',label:'Descuento %',type:'number',min:0,max:100},
      {name:'valor_bono',label:'Valor del bono $',type:'number',min:0},
      {name:'precio_especial',label:'Precio especial $',type:'number',min:0},
      {name:'usos_max_cliente',label:'Máximo usos por cliente (0 = sin límite)',type:'number',min:0},
      {name:'descripcion',label:'Condiciones / descripción',type:'textarea',span:2}
    ], submitLabel:'Guardar beneficio', onSubmit:async values=>{ await apiCall('alliances.benefit.save',values); closeModal(); toast('Beneficio guardado.','success'); navigate('membresias',{},false); }});
}

async function openAssignAllianceForm() {
    const [alliances, clients] = await Promise.all([apiRead('alliances.list',{}, { ttlMs: 30000 }), getClients()]);
    openFormModal({ title:'Vincular cliente a alianza', fields:[
      {name:'cliente_id',label:'Cliente',type:'select',required:true,options:optionList(clients,'cliente_id',c=>`${c.nombre_completo} · ${c.celular||''}`),span:2},
      {name:'alianza_id',label:'Alianza',type:'select',required:true,options:optionList((alliances.items||[]).filter(a=>a.estado==='ACTIVA'),'alianza_id',a=>a.nombre),span:2},
      {name:'fecha_inicio',label:'Inicio',type:'date'}, {name:'fecha_fin',label:'Fin',type:'date'},
      {name:'identificacion_afiliado',label:'Referencia / código del afiliado',span:2}
    ], submitLabel:'Vincular', onSubmit:async values=>{ await apiCall('alliances.client.assign',values); closeModal(); toast('Cliente vinculado a la alianza.','success'); navigate('membresias',{},false); }});
}

async function openAllianceTrackingUI(allianceId, month) {
    const data = await apiRead('alliances.metrics', { alianza_id: allianceId, mes: month || toInputDate(new Date()).slice(0,7) }, { ttlMs: 30000 });
    const r = (data.items || [])[0];
    if (!r) { toast('No fue posible cargar el seguimiento de la alianza.','error'); return; }
    openModal({
      title:`Seguimiento · ${escapeHtml(r.nombre)}`, size:'lg',
      body:`<div class="grid grid-2">
        <section class="card card-pad"><div class="info-list">
          <div class="info-row"><span>Mes</span><strong>${escapeHtml(r.mes)}</strong></div>
          <div class="info-row"><span>Miembros vinculados</span><strong>${formatNumber(r.miembros_vinculados)}</strong></div>
          <div class="info-row"><span>Miembros atendidos</span><strong>${formatNumber(r.miembros_atendidos)}</strong></div>
          <div class="info-row"><span>Órdenes</span><strong>${formatNumber(r.ordenes_mes)}</strong></div>
          <div class="info-row"><span>Servicios</span><strong>${formatNumber(r.servicios_mes)}</strong></div>
          <div class="info-row"><span>Ventas generadas</span><strong>${formatMoney(r.ventas_mes)}</strong></div>
          <div class="info-row"><span>Beneficios aplicados</span><strong>${formatNumber(r.beneficios_aplicados)}</strong></div>
          <div class="info-row"><span>Meta mensual</span><strong>${Number(r.meta_servicios_mes||0)>0 ? formatNumber(r.meta_servicios_mes)+' servicios' : 'Sin meta'}</strong></div>
        </div></section>
        <section class="card"><div class="card-head"><div><h3>Servicios del mes</h3></div></div><div class="card-body">${(r.desglose_servicios||[]).length ? renderTable([{label:'Servicio',key:'servicio'},{label:'Cantidad',key:'cantidad'}],r.desglose_servicios) : emptyState('Sin servicios registrados')}</div></section>
      </div><div class="notice" style="margin-top:12px">${r.actividad==='SIN_ACTIVIDAD'?'Sin actividad este mes. Revisa si conviene mantener la alianza.':r.actividad==='BAJA_ACTIVIDAD'?'La alianza está por debajo de la meta mensual configurada.':'La alianza presenta actividad dentro de la meta configurada.'}</div>`,
      footer:`<button class="btn" data-close-modal>Cerrar</button>`
    });
}

/* =========================================================
 * MEMBRESÍAS
 * ======================================================= */
GMSViews.membresias = async function () {
    const currentMonth = toInputDate(new Date()).slice(0,7);
    const [memberships, plans, clientData, alliances, allianceMetrics] = await apiBatchRead([
        { action: 'memberships.list', payload: { page: 1, pageSize: 100 }, ttlMs: 30000 },
        { action: 'membershipPlans.list', payload: { page: 1, pageSize: 100 }, ttlMs: 120000 },
        { action: 'clients.list', payload: { page: 1, pageSize: 100, sortBy: 'created_at', sortDir: 'desc' }, ttlMs: 30000 },
        { action: 'alliances.list', payload: {}, ttlMs: 30000 },
        { action: 'alliances.metrics', payload: { mes: currentMonth }, ttlMs: 30000 }
    ]);
    const clients = rowsOf(clientData);
    GMSUI.cache.clients = { at: Date.now(), data: clients };
    const membershipRows = memberships.items || [], planRows = rowsOf(plans), allianceRows = alliances.items || [];
    const metricMap = Object.fromEntries((allianceMetrics.items || []).map(x=>[x.alianza_id,x]));
    const clientMap = Object.fromEntries(clients.map(c => [c.cliente_id, c.nombre_completo]));
    const planMap = Object.fromEntries(planRows.map(p => [p.plan_id, p.nombre]));
    setPageContent(`
      ${pageHeader('Planes y beneficios','Membresías, fidelización y alianzas conectadas con Agenda y Órdenes.',`${hasPermission('MEMBERSHIPS','CONFIGURE')?`<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openPlanForm()))">+ Nuevo plan / beneficio</button>`:''}${hasPermission('MEMBERSHIPS','CREATE')?`<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openMembershipForm()))">+ Asignar a cliente</button>`:''}`)}
      <div class="grid grid-2">
        <section class="card"><div class="card-head"><div><h3>Planes disponibles</h3><p>Membresías y paquetes con control de usos.</p></div></div><div class="card-body">${renderTable([
          {label:'Plan / beneficio',key:'nombre'}, {label:'Precio',key:'precio',render:v=>formatMoney(v)},
          {label:'Vigencia',key:'duracion_dias',render:v=>`${formatNumber(v)} días`}, {label:'Estado',key:'estado',render:v=>statusBadge(v)},
          {label:'Acciones',key:'plan_id',render:(v,r)=>actionsHtml([hasPermission('MEMBERSHIPS','CONFIGURE')?`<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openPlanForm(${JSON.stringify(r).replace(/'/g,"&#39;")})))'>Editar</button>`:'',isAdministratorUI()?`<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteMembershipPlanPermanentUI('${v}')))">Eliminar definitivamente</button>`:''])}
        ],planRows,{emptyTitle:'Todavía no hay planes o beneficios'})}</div></section>
        <section class="card"><div class="card-head"><div><h3>Asignados a clientes</h3><p>Consulta vigencia y control de usos.</p></div></div><div class="card-body">${renderTable([
          {label:'Cliente',key:'cliente_id',render:v=>escapeHtml(clientMap[v]||v)}, {label:'Beneficio',key:'plan_id',render:v=>escapeHtml(planMap[v]||v)},
          {label:'Inicio',key:'fecha_inicio',render:v=>formatDate(v)}, {label:'Vence',key:'fecha_vencimiento',render:v=>formatDate(v)}, {label:'Estado',key:'estado',render:v=>statusBadge(v)},
          {label:'Acciones',key:'membresia_id',render:(v,r)=>actionsHtml([`<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openClientBenefitsUI('${r.cliente_id}')))">Control</button>`,hasPermission('MEMBERSHIPS','EDIT')?`<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(renewMembershipUI('${v}',${Number(r.version||1)})))">Renovar</button>`:'',hasPermission('MEMBERSHIPS','CANCEL')&&!['CANCELADA','VENCIDA'].includes(r.estado)?`<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(cancelMembershipUI('${v}',${Number(r.version||1)})))">Cancelar</button>`:'',isAdministratorUI()?`<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteMembershipErrorUI('${v}')))">Eliminar definitivamente</button>`:''])}
        ],membershipRows,{emptyTitle:'No hay beneficios asignados'})}</div></section>
      </div>
      <section class="card" style="margin-top:16px">
        <div class="card-head"><div><h3>Alianzas · seguimiento ${escapeHtml(currentMonth)}</h3><p>Mide miembros atendidos, servicios y ventas para decidir si la alianza se mantiene.</p></div><div class="page-actions"><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openAllianceForm()))">+ Alianza</button><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openAllianceBenefitForm()))">+ Beneficio</button><button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openAssignAllianceForm()))">Vincular cliente</button></div></div>
        <div class="card-body">${renderTable([
          {label:'Alianza',key:'nombre'}, {label:'Tipo',key:'tipo'},
          {label:'Miembros',key:'alianza_id',render:v=>formatNumber((metricMap[v]||{}).miembros_vinculados||0)},
          {label:'Atendidos mes',key:'alianza_id',render:v=>formatNumber((metricMap[v]||{}).miembros_atendidos||0)},
          {label:'Servicios mes',key:'alianza_id',render:v=>formatNumber((metricMap[v]||{}).servicios_mes||0)},
          {label:'Ventas mes',key:'alianza_id',render:v=>formatMoney((metricMap[v]||{}).ventas_mes||0)},
          {label:'Actividad',key:'alianza_id',render:v=>{const m=metricMap[v]||{};return statusBadge(m.actividad||'SIN_ACTIVIDAD');}},
          {label:'Estado',key:'estado',render:v=>statusBadge(v)},
          {label:'Acciones',key:'alianza_id',render:(v,r)=>actionsHtml([`<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openAllianceTrackingUI('${v}','${currentMonth}')))">Seguimiento</button>`,`<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openAllianceForm(${JSON.stringify(r).replace(/'/g,"&#39;")})))'>Editar</button>`,isAdministratorUI()?`<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteAlliancePermanentUI('${v}')))">Eliminar definitivamente</button>`:''])}
        ],allianceRows,{emptyTitle:'No hay alianzas registradas'})}</div>
      </section>`);
};

async function deleteMembershipPlanPermanentUI(planId) {
    if (!isAdministratorUI()) { toast('Solo el Administrador puede eliminar definitivamente un plan.', 'error'); return; }
    const ok = await confirmDialog({
      title:'Eliminar plan definitivamente',
      message:'Se eliminará el plan, sus beneficios y las asignaciones de prueba que puedan purgarse con seguridad. Si una membresía ya fue usada en una orden activa, GMS bloqueará la eliminación. Se genera respaldo.',
      confirmLabel:'Eliminar definitivamente', danger:true
    });
    if(!ok) return;
    try {
      await apiCall('membershipPlans.deletePermanent',{plan_id:planId},{requestId:requestId('DELPLAN')});
      toast('Plan eliminado definitivamente.','success');
      navigate('membresias',{},false);
    } catch(error) { toast(error.message || 'No fue posible eliminar el plan.','error'); }
}
async function deleteAlliancePermanentUI(allianceId) {
    if (!isAdministratorUI()) { toast('Solo el Administrador puede eliminar definitivamente una alianza.', 'error'); return; }
    const ok = await confirmDialog({
      title:'Eliminar alianza definitivamente',
      message:'Se eliminarán la alianza, sus beneficios y vínculos con clientes. Las órdenes ya cobradas conservarán sus totales históricos. Se genera respaldo antes de continuar.',
      confirmLabel:'Eliminar definitivamente', danger:true
    });
    if(!ok) return;
    await apiCall('alliances.deletePermanent',{alianza_id:allianceId},{requestId:requestId('DELALI')});
    toast('Alianza eliminada definitivamente.','success');
    navigate('membresias',{},false);
}
async function deleteClientAlliancePermanentUI(linkId) {
    if (!isAdministratorUI()) { toast('Solo el Administrador puede eliminar definitivamente el vínculo.', 'error'); return; }
    const ok = await confirmDialog({
      title:'Eliminar vínculo de alianza',
      message:'El cliente dejará de pertenecer a la alianza. Los beneficios ya aplicados quedan como historial de la orden.',
      confirmLabel:'Eliminar vínculo', danger:true
    });
    if(!ok) return;
    await apiCall('alliances.client.deletePermanent',{cliente_alianza_id:linkId},{requestId:requestId('DELCLALI')});
    toast('Vínculo de alianza eliminado.','success');
    navigate('membresias',{},false);
}

async function openMembershipForm() {
    const [clients, plans] = await Promise.all([getClients(), apiRead('membershipPlans.list', { page: 1, pageSize: 100 }, { ttlMs: 120000 })]);
    openFormModal({ title:'Asignar plan o beneficio', fields:[
      {name:'cliente_id',label:'Cliente',type:'select',required:true,options:optionList(clients,'cliente_id',c=>`${c.nombre_completo} · ${c.celular||''}`),span:2},
      {name:'plan_id',label:'Plan / beneficio',type:'select',required:true,options:optionList(rowsOf(plans).filter(p=>p.estado==='ACTIVO'),'plan_id',p=>`${p.nombre} · ${formatMoney(p.precio)}`),span:2},
      {name:'fecha_inicio',label:'Fecha de inicio',type:'date'}, {name:'renovacion_automatica',label:'Renovación automática',type:'checkbox'}
    ], submitLabel:'Asignar', onSubmit:async values=>{ await apiCall('memberships.create',values,{requestId:requestId('MEM')}); closeModal(); toast('Plan o beneficio asignado al cliente.','success'); navigate('membresias',{},false); }});
}
async function renewMembershipUI(id, version) { if (!await confirmDialog({message:'¿Generar una renovación del plan o beneficio?',confirmLabel:'Renovar'})) return; await apiCall('memberships.renew',{membresia_id:id,version},{requestId:requestId('REN')}); toast('Renovación creada.','success'); navigate('membresias',{},false); }
async function cancelMembershipUI(id, version) {
    const ok = await confirmDialog({
      title:'Cancelar membresía',
      message:'Cancelar detiene el beneficio, pero conserva la venta y los pagos como historial real. Si fue una prueba, duplicado o registro creado por error, usa “Eliminar definitivamente”.',
      confirmLabel:'Cancelar membresía'
    });
    if(!ok) return;
    const motivo=prompt('Motivo de cancelación:');
    if(!motivo)return;
    await apiCall('memberships.cancel',{membresia_id:id,version,motivo});
    toast('Membresía cancelada. La trazabilidad financiera se conserva.','success');
    navigate('membresias',{},false);
}
async function deleteMembershipErrorUI(id) {
    if(!isAdministratorUI()) { toast('Solo el Administrador puede eliminar definitivamente una membresía.','error'); return; }
    const ok = await confirmDialog({
      title:'Eliminar membresía definitivamente',
      message:'Úsalo solo para pruebas, duplicados o registros creados por error. Se eliminarán la membresía y, si corresponde, su venta, pagos, cuenta por cobrar y movimientos financieros vinculados. Se genera un respaldo antes de continuar. Esta acción no se puede deshacer.',
      confirmLabel:'Eliminar definitivamente',
      danger:true
    });
    if(!ok) return;
    await apiCall('memberships.deleteError',{membresia_id:id},{requestId:requestId('DELMEM')});
    toast('Membresía de error eliminada definitivamente.','success');
    navigate('membresias',{},false);
}
function openCashOpen() { openFormModal({ title: 'Abrir caja', fields: [{ name: 'base_inicial', label: 'Base inicial', type: 'number', min: 0, required: true, span: 2 }, { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }], submitLabel: 'Abrir caja', onSubmit: async (v) => { await apiCall('cash.open', v, { requestId: requestId('CASH') }); closeModal(); toast('Caja abierta.', 'success'); navigate('caja', {}, false); } }); }
function openCashAdjustment() { openFormModal({ title: 'Ajuste de caja', fields: [{ name: 'naturaleza', label: 'Naturaleza', type: 'select', options: ['INGRESO', 'EGRESO'], required: true }, { name: 'monto', label: 'Monto', type: 'number', min: 1, required: true }, { name: 'concepto', label: 'Concepto', required: true, span: 2 }, { name: 'referencia', label: 'Referencia', span: 2 }], submitLabel: 'Registrar ajuste', onSubmit: async (v) => { await apiCall('cash.adjust', v, { requestId: requestId('ADJ') }); closeModal(); toast('Ajuste registrado.', 'success'); navigate('caja', {}, false); } }); }
function openCashClose() { openFormModal({ title: 'Cerrar caja', fields: [{ name: 'efectivo_contado', label: 'Efectivo contado', type: 'number', min: 0, required: true, span: 2 }, { name: 'observaciones', label: 'Observaciones de cierre', type: 'textarea', span: 2 }], submitLabel: 'Cerrar caja', onSubmit: async (v) => { await apiCall('cash.close', v, { requestId: requestId('CLOSE') }); closeModal(); toast('Caja cerrada.', 'success'); navigate('caja', {}, false); } }); }
let salesState = { page: 1 };
GMSViews.ventas = async function (params = {}) {
    salesState = Object.assign(salesState, params || {});
    const data = await apiRead('sales.list', { page: salesState.page, pageSize: 25 });
    setPageContent(`${pageHeader('Ventas', 'Ventas de servicios, membresías, productos, pagos y devoluciones.')}
    ${renderTable([
        { label: 'Venta', key: 'numero_venta', render: (v, r) => `<div class="row-primary">${escapeHtml(v)}</div><div class="row-secondary">${formatDate(r.fecha_venta, true)}</div>` },
        { label: 'Tipo', key: 'tipo_venta' },
        { label: 'Total', key: 'total', render: v => formatMoney(v) },
        { label: 'Pagado', key: 'monto_pagado_cache', render: v => formatMoney(v) },
        { label: 'Saldo', key: 'saldo_cache', render: v => formatMoney(v) },
        { label: 'Pago', key: 'estado_pago', render: v => statusBadge(v) },
        { label: 'Estado', key: 'estado_venta', render: v => statusBadge(v) },
        { label: 'Acciones', key: 'venta_id', className: 'actions-cell', render: (v, r) => actionsHtml([
            r.estado_venta === 'ACTIVA' && Number(r.saldo_cache) > 0 && hasPermission('PAYMENTS', 'CHARGE')
              ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openPaymentModal('${v}',${Number(r.saldo_cache || 0)},'${escapeHtml(r.numero_venta)}')))">Cobrar</button>` : '',
            hasPermission('PAYMENTS', 'VIEW') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openSalePayments('${v}')))">Pagos</button>` : '',
            String(r.tipo_venta || '').toUpperCase() === 'PRODUCTO' && r.estado_venta === 'ACTIVA' && Number(r.monto_pagado_cache || 0) <= 0 && hasPermission('SALES', 'VOID')
              ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(voidRetailSaleUI('${v}','${escapeHtml(r.numero_venta || v)}')))">Anular</button>` : ''
        ]) }
    ], data.items || [], { emptyTitle: 'No hay ventas' })}${pagination(data, 'goSalesPage')}`);
};
function goSalesPage(p) { salesState.page = p; navigate('ventas', salesState, false); }

async function voidRetailSaleUI(ventaId, numero) {
    const motivo = prompt(`Motivo para anular ${numero || 'la venta'}:`);
    if (!motivo) return;
    try {
        await apiCall('commercial.products.voidSale', { venta_id: ventaId, motivo });
        toast('Venta de producto anulada y stock reintegrado.', 'success');
        navigate('ventas', salesState, false);
    } catch (error) {
        toast(error.message || 'No fue posible anular la venta.', 'error');
    }
}

async function ensureSaleAndPay(orderId) { const sale = await apiCall('sales.create', { orden_id: orderId }, { requestId: requestId('SALE') }); closeModal(); openPaymentModal(sale.venta_id, Number(sale.saldo_cache || 0), sale.numero_venta, orderId); }
async function openPaymentModal(ventaId, saldo, numeroVenta, returnOrderId = '') {
    const paymentMethods = await getCatalog('METODO_PAGO');
    const formId = `payment-${Date.now()}`;
    openModal({ title: `Cobrar ${numeroVenta || ventaId}`, subtitle: `Saldo pendiente ${formatMoney(saldo)}`, size: 'lg', closeOnBackdrop: false, body: `<form id="${formId}" class="grid"><div id="payment-rows" class="grid"></div><button class="btn" type="button" id="add-payment-row">+ Agregar método de pago</button><div class="card card-pad"><div class="info-row"><span>Total a registrar</span><strong id="payment-total">${formatMoney(0)}</strong></div><div class="info-row"><span>Saldo disponible</span><strong>${formatMoney(saldo)}</strong></div></div></form>`, footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Registrar pago</button>` });
    const root = qs('#payment-rows');
    const addRow = (suggestedAmount = '') => { const id = Math.random().toString(36).slice(2, 6); root.insertAdjacentHTML('beforeend', `<div class="form-grid card card-pad" data-pay-row><label class="field"><span>Método</span><select data-method required>${paymentMethods.map(m => `<option value="${escapeHtml(m.codigo)}">${escapeHtml(m.nombre || m.codigo)}</option>`).join('')}</select></label><label class="field"><span>Monto</span><input data-amount type="number" min="1" value="${escapeHtml(suggestedAmount)}" required></label><label class="field span-2"><span>Referencia</span><input data-ref></label><button class="btn btn-sm btn-danger" type="button" onclick="this.closest('[data-pay-row]').remove();updatePaymentTotal()">Quitar</button></div>`); updatePaymentTotal(); };
    addRow(saldo);
    qs('#add-payment-row').addEventListener('click', GMSBusy.handler(() => addRow('')));
    root.addEventListener('input', updatePaymentTotal);
    qs(`#${formId}`).addEventListener('submit', GMSBusy.handler(async (e) => { e.preventDefault(); const pagos = qsa('[data-pay-row]', root).map(r => ({ metodo_pago_codigo: qs('[data-method]', r).value, monto: Number(qs('[data-amount]', r).value || 0), referencia_externa: qs('[data-ref]', r).value })).filter(x => x.monto > 0); await apiCall('payments.create', { venta_id: ventaId, pagos }, { requestId: requestId('PAY') }); closeModal(); toast('Pago registrado correctamente.', 'success'); if (returnOrderId) openOrderWorkspace(returnOrderId); else if (GMSUI.route === 'ventas')
        navigate('ventas', salesState, false); }));
}
function updatePaymentTotal() { const total = qsa('[data-pay-row]').reduce((a, r) => a + Number((qs('[data-amount]', r) || {}).value || 0), 0); const el = qs('#payment-total'); if (el)
    el.textContent = formatMoney(total); }
async function openSalePayments(ventaId) { const data = await apiRead('payments.list', { page: 1, pageSize: 100, filters: { venta_id: ventaId } }, { ttlMs: 8000 }); openModal({ title: 'Pagos de la venta', size: 'lg', body: renderTable([{ label: 'Fecha', key: 'fecha_pago', render: v => formatDate(v, true) }, { label: 'Tipo', key: 'tipo', render: v => statusBadge(v) }, { label: 'Método', key: 'metodo_pago_codigo' }, { label: 'Monto', key: 'monto', render: v => formatMoney(v) }, { label: 'Referencia', key: 'referencia_externa' }], data.items || [], { emptyTitle: 'Sin pagos' }) }); }
GMSViews.cobrar = async function () {
    const data = await apiRead('receivables.list', { page: 1, pageSize: 100 }, { ttlMs: 10000 });
    const pending = (data.items || []).filter(r => Number(r.saldo_cache || 0) > 0 && !['PAGADA','ANULADA'].includes(String(r.estado || '').toUpperCase()));
    setPageContent(`${pageHeader('Cuentas por cobrar', 'Vista informativa: aquí solo aparecen ventas que realmente tienen saldo pendiente.')}${renderTable([{ label: 'Cliente', key: 'cliente_nombre' }, { label: 'Venta', key: 'numero_venta' }, { label: 'Origen', key: 'fecha_origen', render: v => formatDate(v) }, { label: 'Vence', key: 'fecha_vencimiento', render: v => formatDate(v) }, { label: 'Saldo pendiente', key: 'saldo_cache', render: v => formatMoney(v) }, { label: 'Días mora', key: 'dias_mora_cache' }, { label: 'Estado', key: 'estado', render: v => statusBadge(v) }, { label: 'Acción', key: 'cxc_id', render: (v, r) => `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openPaymentModal('${r.venta_id}',${Number(r.saldo_cache || 0)},'${escapeHtml(r.numero_venta || r.venta_id)}')))">Abonar</button>` }], pending, { emptyTitle: 'No hay cuentas por cobrar', emptyText: 'Cuando todos estén al día, esta pantalla permanecerá vacía.' })}`);
};
let expenseState = { page: 1 };
GMSViews.gastos = async function (params = {}) {
    expenseState = Object.assign(expenseState, params || {});
    const data = await apiRead('expenses.list', { page: expenseState.page, pageSize: 25 }, { ttlMs: 10000 });
    setPageContent(`${pageHeader('Gastos', 'Registra salidas reales de dinero y corrige errores humanos sin perder trazabilidad.', hasPermission('EXPENSES', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openExpenseForm()))">+ Registrar gasto</button>` : '')}${renderTable([
        { label: 'Fecha', key: 'fecha_gasto', render: v => formatDate(v, true) },
        { label: 'Categoría', key: 'categoria_codigo' },
        { label: 'Descripción', key: 'descripcion' },
        { label: 'Proveedor / tercero', key: 'proveedor_nombre', render: v => escapeHtml(v || 'Sin proveedor') },
        { label: 'Cuenta', key: 'cuenta_dinero_nombre', render: (v, r) => escapeHtml(v || r.metodo_pago_codigo || '—') },
        { label: 'Valor', key: 'valor', render: v => formatMoney(v) },
        { label: 'Estado', key: 'estado', render: v => statusBadge(v) },
        { label: 'Acciones', key: 'gasto_id', render: (v, r) => actionsHtml([
            hasPermission('EXPENSES', 'EDIT') && r.estado === 'ACTIVO' ? `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openExpenseForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button>` : '',
            hasPermission('EXPENSES', 'VOID') && r.estado === 'ACTIVO' ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(voidExpenseUI('${v}')))">Anular</button>` : '',
            hasPermission('ADMIN', 'EXECUTE') ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteExpenseErrorUI('${v}',${Number(r.valor || 0)})))">Eliminar definitivamente</button>` : ''
        ]) }
    ], data.items || [], { emptyTitle: 'No hay gastos registrados' })}${pagination(data, 'goExpensePage')}`);
};
function goExpensePage(p) { expenseState.page = p; navigate('gastos', expenseState, false); }
async function openExpenseForm(row = {}) {
    const isEdit = !!row.gasto_id;
    const [suppliers, expenseCategories, paymentMethods] = await Promise.all([getSuppliers(), getCatalog('CATEGORIA_GASTO'), getCatalog('METODO_PAGO')]);
    openFormModal({
        title: isEdit ? 'Corregir gasto' : 'Registrar gasto',
        values: row,
        fields: [
            { name: 'categoria_codigo', label: 'Categoría', type: 'select', options: catalogOptions(expenseCategories), required: true },
            { name: 'valor', label: 'Valor', type: 'number', min: 1, required: true },
            { name: 'descripcion', label: 'Descripción', required: true, span: 2 },
            { name: 'proveedor_id', label: 'Proveedor registrado (opcional)', type: 'select', options: [{value:'',label:'Sin proveedor / no aplica'},{value:'__OTRO__',label:'Otro / no registrado'}].concat(optionList(suppliers, 'proveedor_id', x => x.nombre)) },
            { name: 'proveedor_otro', label: 'Otro proveedor / tercero (opcional)', help: 'Ej. peaje, parqueadero, mensajería o un tercero no registrado.' },
            { name: 'metodo_pago_codigo', label: 'Cuenta / medio de salida', type: 'select', options: catalogOptions(paymentMethods), required: true },
            { name: 'fecha_gasto', label: 'Fecha', type: 'date' },
            { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }
        ],
        submitLabel: isEdit ? 'Guardar corrección' : 'Registrar gasto',
        onSubmit: async (v) => {
            if (v.proveedor_id === '__OTRO__') v.proveedor_id = '';
            if (v.proveedor_id) v.proveedor_otro = '';
            if (isEdit) {
                v.gasto_id = row.gasto_id;
                v.version = row.version;
                await apiCall('expenses.update', v);
            } else {
                await apiCall('expenses.create', v, { requestId: requestId('GAS') });
            }
            closeModal();
            toast(isEdit ? 'Gasto corregido.' : 'Gasto registrado.', 'success');
            navigate('gastos', expenseState, false);
        }
    });
}
async function voidExpenseUI(id) {
    const motivo = prompt('Motivo de anulación:');
    if (!motivo) return;
    await apiCall('expenses.void', { gasto_id: id, motivo }, { requestId: requestId('VOID') });
    toast('Gasto anulado mediante trazabilidad.', 'success');
    navigate('gastos', expenseState, false);
}
async function deleteExpenseErrorUI(id, amount) {
    const ok = await confirmDialog({
        title: 'Eliminar gasto creado por error',
        message: `Se eliminará definitivamente este gasto de ${formatMoney(amount)} y dejará de afectar Analítica y saldos. Usa esta opción solo si el registro nunca debió existir.`,
        confirmLabel: 'Eliminar definitivamente'
    });
    if (!ok) return;
    await apiCall('expenses.deleteError', { gasto_id: id }, { requestId: requestId('DELGAS') });
    toast('Gasto eliminado definitivamente.', 'success');
    navigate('gastos', expenseState, false);
}
/* =========================================================
 * INVENTARIO / COMPRAS / PROVEEDORES
 * ======================================================= */
let inventoryState = { page: 1, search: '' };
function inventoryBaseLabel(product) {
    const type = String(product.base_consumo_tipo || 'TODAS_MOTOS').toUpperCase();
    if (type === 'TODAS_MOTOS') return 'por moto';
    if (type === 'SERVICIOS_VINCULADOS' || type === 'SERVICIO') return 'por servicio vinculado';
    if (type === 'MANUAL') return 'por unidad base';
    return 'sin promedio';
}

const INVENTORY_UNITS_UI = {
    L: { label: 'Litros (L)', dimension: 'VOLUMEN', factor: 1 },
    ML: { label: 'Mililitros (mL)', dimension: 'VOLUMEN', factor: 0.001 },
    GAL_US: { label: 'Galón US', dimension: 'VOLUMEN', factor: 3.785411784 },
    GAL_IMP: { label: 'Galón imperial', dimension: 'VOLUMEN', factor: 4.54609 },
    OZ_FL: { label: 'Onza líquida', dimension: 'VOLUMEN', factor: 0.0295735295625 },
    KG: { label: 'Kilogramos (kg)', dimension: 'MASA', factor: 1 },
    G: { label: 'Gramos (g)', dimension: 'MASA', factor: 0.001 },
    MG: { label: 'Miligramos (mg)', dimension: 'MASA', factor: 0.000001 },
    M: { label: 'Metros (m)', dimension: 'LONGITUD', factor: 1 },
    CM: { label: 'Centímetros (cm)', dimension: 'LONGITUD', factor: 0.01 },
    MM: { label: 'Milímetros (mm)', dimension: 'LONGITUD', factor: 0.001 },
    UNIDAD: { label: 'Unidades', dimension: 'UNIDAD', factor: 1 },
    APLICACION: { label: 'Aplicaciones', dimension: 'APLICACION', factor: 1 },
    DOSIS: { label: 'Dosis', dimension: 'DOSIS', factor: 1 },
    PAR: { label: 'Pares', dimension: 'PAR', factor: 1 },
    PAQUETE: { label: 'Paquetes', dimension: 'PAQUETE', factor: 1 },
    CAJA: { label: 'Cajas', dimension: 'CAJA', factor: 1 },
    ROLLO: { label: 'Rollos', dimension: 'ROLLO', factor: 1 }
};

function inventoryNormalizeUnitUI(value) {
    const raw = String(value || '').trim().toUpperCase().replace(/\./g, '').replace(/\s+/g, '_');
    const aliases = {
        LITRO: 'L', LITROS: 'L', LT: 'L', LTS: 'L',
        MILILITRO: 'ML', MILILITROS: 'ML', CC: 'ML',
        GALON: 'GAL_US', GALONES: 'GAL_US', GALON_US: 'GAL_US',
        GALON_IMPERIAL: 'GAL_IMP',
        KILO: 'KG', KILOS: 'KG', KILOGRAMO: 'KG', KILOGRAMOS: 'KG',
        GRAMO: 'G', GRAMOS: 'G',
        METRO: 'M', METROS: 'M', CENTIMETRO: 'CM', CENTIMETROS: 'CM',
        UN: 'UNIDAD', UND: 'UNIDAD', UNIDADES: 'UNIDAD',
        APLICACIONES: 'APLICACION', APLIC: 'APLICACION',
        PARES: 'PAR', PAQUETES: 'PAQUETE', CAJAS: 'CAJA', ROLLOS: 'ROLLO'
    };
    return aliases[raw] || raw;
}

function inventoryUnitLabelUI(value) {
    const code = inventoryNormalizeUnitUI(value);
    return (INVENTORY_UNITS_UI[code] || {}).label || code || 'Unidad';
}

function inventoryCompatibleUnitsUI(baseUnit) {
    const baseCode = inventoryNormalizeUnitUI(baseUnit);
    const base = INVENTORY_UNITS_UI[baseCode];
    if (!base) return [{ value: baseCode || 'UNIDAD', label: baseCode || 'Unidad' }];
    return Object.entries(INVENTORY_UNITS_UI)
        .filter(([, info]) => info.dimension === base.dimension)
        .map(([value, info]) => ({ value, label: info.label }));
}

function inventoryConvertQuantityUI(quantity, fromUnit, toUnit) {
    const qty = Number(quantity || 0);
    const fromCode = inventoryNormalizeUnitUI(fromUnit);
    const toCode = inventoryNormalizeUnitUI(toUnit);
    if (fromCode === toCode) return qty;
    const from = INVENTORY_UNITS_UI[fromCode];
    const to = INVENTORY_UNITS_UI[toCode];
    if (!from || !to || from.dimension !== to.dimension) return NaN;
    return qty * from.factor / to.factor;
}

function inventoryBaseUnitOptionsUI() {
    return [
        { value: 'L', label: 'Litros (L)' },
        { value: 'ML', label: 'Mililitros (mL)' },
        { value: 'KG', label: 'Kilogramos (kg)' },
        { value: 'G', label: 'Gramos (g)' },
        { value: 'UNIDAD', label: 'Unidades' },
        { value: 'APLICACION', label: 'Aplicaciones' },
        { value: 'DOSIS', label: 'Dosis' },
        { value: 'M', label: 'Metros (m)' },
        { value: 'CM', label: 'Centímetros (cm)' },
        { value: 'PAR', label: 'Pares' },
        { value: 'ROLLO', label: 'Rollos' }
    ];
}


GMSViews.inventario = async function (params = {}) {
    inventoryState = Object.assign(inventoryState, params || {});
    const data = await apiRead('inventory.list', {
        page: inventoryState.page,
        pageSize: 25,
        search: inventoryState.search || ''
    }, { ttlMs: 15000 });

    setPageContent(`
      ${pageHeader(
          'Inventario inteligente',
          'Compra normalmente y realiza conteos físicos periódicos. GMS calcula consumo, rendimiento y costo promedio sin pedirte ml por cada moto.',
          `${hasPermission('PURCHASES', 'CREATE') ? `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openPurchaseForm()))">+ Nueva compra</button>` : ''}
           ${hasPermission('PURCHASES', 'VIEW') ? `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(navigate('compras')))">Historial compras</button>` : ''}
           ${hasPermission('INVENTORY', 'EDIT') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openProductForm()))">+ Nuevo producto</button>` : ''}`
      )}

      <section class="card efficiency-banner">
        <div>
          <span class="eyebrow">MODO EFICIENTE</span>
          <h3>Compra → trabaja → cuenta lo que queda</h3>
          <p>El Kardex conserva la trazabilidad y el promedio se ajusta con tus consumos reales.</p>
        </div>
        <button class="btn" onclick="return GMSBusy.run(this,event,()=>(openInventoryCounts()))">Historial de conteos</button>
      </section>

      <div class="toolbar" style="margin-top:16px">
        <input id="inventory-search" class="search-box" type="search" value="${escapeHtml(inventoryState.search)}" placeholder="Buscar producto o SKU">
        <div class="toolbar-spacer"></div>
        <button class="btn" onclick="return GMSBusy.run(this,event,()=>(openInventoryMovements()))">Ver Kardex</button>
      </div>

      ${renderTable([
          {
              label: 'Producto',
              key: 'nombre',
              render: (v, r) => `<div class="row-primary">${escapeHtml(v)}</div><div class="row-secondary">${escapeHtml(r.sku)}${r.marca_referencia ? ' · ' + escapeHtml(r.marca_referencia) : ''} · ${escapeHtml(inventoryUnitLabelUI(r.unidad_base || ''))}</div>`
          },
          {
              label: 'Se usa en',
              key: 'servicios_vinculados',
              render: value => (value || []).length
                  ? `<div class="row-secondary">${(value || []).map(item => escapeHtml(item.nombre)).join(' · ')}</div>`
                  : '<span class="row-secondary">Uso general / manual</span>'
          },
          {
              label: 'Stock registrado',
              key: 'stock_actual_cache',
              render: (v, r) => { const low = Number(r.stock_min || 0) > 0 && Number(v) <= Number(r.stock_min || 0); return `<strong style="color:${low ? 'var(--red)' : 'var(--text)'}">${formatNumber(v, 2)} ${escapeHtml(inventoryUnitLabelUI(r.unidad_base || ''))}</strong>${low ? '<div class="row-secondary" style="color:var(--red)">Stock bajo</div>' : ''}`; }
          },
          {
              label: 'Distribución',
              key: 'stock_venta_asignado',
              render: (v, r) => {
                  const total = Math.max(0, Number(r.stock_actual_cache || 0));
                  const sale = Math.max(0, Math.min(total, Number(v || 0)));
                  const internal = Math.max(0, total - sale);
                  if (sale <= 0) return `<span class="row-secondary">Todo disponible para procedimientos</span>`;
                  return `<strong>Venta: ${formatNumber(sale, 2)}</strong><div class="row-secondary">Procedimientos: ${formatNumber(internal, 2)} ${escapeHtml(inventoryUnitLabelUI(r.unidad_base || ''))}</div>`;
              }
          },
          {
              label: 'Consumo promedio',
              key: 'promedio_consumo_cache',
              render: (v, r) => Number(v || 0) > 0
                  ? `<strong>${formatNumber(v, 3)} ${escapeHtml(inventoryUnitLabelUI(r.unidad_base || ''))}</strong><div class="row-secondary">${escapeHtml(inventoryBaseLabel(r))}</div>`
                  : '<span class="row-secondary">Esperando conteos</span>'
          },
          {
              label: 'Rinde aprox.',
              key: 'rendimiento_estimado_cache',
              render: v => Number(v || 0) > 0 ? `<strong>${formatNumber(v, 0)}</strong><div class="row-secondary">motos / servicios</div>` : '—'
          },
          {
              label: 'Costo promedio',
              key: 'costo_promedio_cache',
              render: (v, r) => Number(v || 0) > 0 ? `<strong>${formatMoney(v)}</strong><div class="row-secondary">por ${escapeHtml(inventoryUnitLabelUI(r.unidad_base || ''))}</div>` : '—'
          },
          {
              label: 'Venta',
              key: 'precio_venta',
              render: (v, r) => {
                  const price = Number(v || 0);
                  const saleQty = Math.max(0, Number(r.stock_venta_asignado || 0));
                  if (price <= 0 && saleQty <= 0) return '<span class="row-secondary">No configurado</span>';
                  return `${price > 0 ? `<strong>${formatMoney(price)}</strong>` : '<strong>Sin precio</strong>'}<div class="row-secondary">${r.venta_publico && saleQty > 0 ? 'Habilitado' : 'No habilitado'}</div>`;
              }
          },
          {
              label: 'Último conteo',
              key: 'ultimo_conteo_at',
              render: v => v ? formatDate(v, true) : '—'
          },
          {
              label: 'Acciones',
              key: 'producto_id',
              render: (v, r) => actionsHtml([
                  hasPermission('INVENTORY', 'ADJUST') ? `<button class="btn btn-sm btn-primary" onclick='return GMSBusy.run(this,event,()=>(openInventoryCount(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Conteo físico</button>` : '',
                  hasPermission('INVENTORY', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openProductForm('${v}')))">Editar</button>` : '',
                  hasPermission('INVENTORY', 'ADJUST') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openInventoryAdjustment('${v}','${escapeHtml(r.nombre)}')))">Ajuste excepcional</button>` : '',
                  isAdministratorUI() ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deleteProductErrorUI('${v}','${escapeHtml(r.nombre)}')))">Eliminar error</button>` : ''
              ])
          }
      ], data.items || [], { emptyTitle: 'No hay productos' })}
      ${pagination(data, 'goInventoryPage')}
    `);

    qs('#inventory-search').addEventListener('input', debounce(event => {
        inventoryState.search = event.target.value;
        inventoryState.page = 1;
        navigate('inventario', inventoryState, false);
    }, 300));
};

function goInventoryPage(page) {
    inventoryState.page = page;
    navigate('inventario', inventoryState, false);
}

async function openProductForm(id = '', presetType = '', returnRoute = 'inventario') {
    const [detail, servicesData, suppliers] = await Promise.all([
        id ? apiRead('products.get', { producto_id: id }) : Promise.resolve(null),
        apiRead('services.list', { page: 1, pageSize: 100 }),
        getSuppliers()
    ]);

    const current = detail?.producto || {
        controla_stock: true,
        permite_consumo_servicio: true,
        base_consumo_tipo: 'TODAS_MOTOS',
        tipo: presetType || 'INSUMO_SERVICIO',
        unidad_base: (presetType === 'VENTA' ? 'UNIDAD' : 'ML'),
        stock_min: 0,
        precio_venta: 0,
        venta_publico: false,
        stock_venta_asignado: 0
    };
    if (!id && presetType) current.tipo = presetType;
    current.unidad_base = inventoryNormalizeUnitUI(current.unidad_base || (current.tipo === 'VENTA' ? 'UNIDAD' : 'ML'));

    const services = rowsOf(servicesData).filter(service => service.estado === 'ACTIVO');
    const selected = new Set((detail?.servicios_vinculados || []).map(item => item.servicio_id));
    if (String(current.base_consumo_tipo || '').toUpperCase() === 'SERVICIO' && current.base_consumo_servicio_id) {
        selected.add(current.base_consumo_servicio_id);
        current.base_consumo_tipo = 'SERVICIOS_VINCULADOS';
    }

    const formId = `product-${Date.now()}`;
    const serviceChecks = services.map(service => `
      <label class="inventory-service-check">
        <input type="checkbox" data-product-service value="${escapeHtml(service.servicio_id)}" ${selected.has(service.servicio_id) ? 'checked' : ''}>
        <span><strong>${escapeHtml(service.nombre)}</strong><small>${escapeHtml(service.tipo || 'SERVICIO')}</small></span>
      </label>`).join('');

    openModal({
        title: id ? 'Editar producto' : 'Nuevo producto',
        subtitle: 'Define qué producto es y cómo quieres medir su existencia. La presentación y el precio se registran en cada compra.',
        size: 'xl',
        closeOnBackdrop: false,
        body: `
          <form id="${formId}" class="grid">
            <div class="form-grid">
              ${fieldHtml({ name: 'nombre', label: 'Nombre del producto', required: true, placeholder: 'Ej. Shampoo pH neutro' }, current.nombre)}
              ${fieldHtml({ name: 'marca_referencia', label: 'Marca / referencia', placeholder: 'Opcional. Ej. Marca X · Ref. ABC' }, current.marca_referencia)}
              ${fieldHtml({ name: 'categoria', label: 'Categoría', placeholder: 'Ej. Shampoo, desengrasante, cera, microfibra' }, current.categoria)}
              ${fieldHtml({
                  name: 'tipo',
                  label: 'Uso del producto',
                  type: 'select',
                  required: true,
                  options: [
                      { value: 'INSUMO_SERVICIO', label: 'Insumo usado en servicios' },
                      { value: 'VENTA', label: 'Producto para venta' },
                      { value: 'AMBOS', label: 'Insumo y producto para venta' },
                      { value: 'SOLO_EXISTENCIA', label: 'Solo controlar existencia' }
                  ]
              }, current.tipo || 'INSUMO_SERVICIO')}
              ${fieldHtml({
                  name: 'unidad_base',
                  label: 'Unidad de control del inventario',
                  type: 'select',
                  required: true,
                  options: inventoryBaseUnitOptionsUI(),
                  help: 'Es la unidad en la que GMS guardará el stock y calculará el consumo. Ej.: mL para químicos, unidades para microfibras.'
              }, current.unidad_base || 'ML')}
              ${fieldHtml({
                  name: 'stock_min',
                  label: 'Stock mínimo para alerta',
                  type: 'number',
                  min: 0,
                  step: 'any',
                  help: `Cuando el conteo deje el producto en este nivel o por debajo, GMS marcará stock bajo.`
              }, current.stock_min)}
              <div id="product-sale-fields" class="span-2 ${['VENTA','AMBOS'].includes(String(current.tipo || '').toUpperCase()) ? '' : 'is-hidden'}">
                <section class="card card-pad" style="margin-top:4px">
                  <div class="card-head"><div><h3>Venta al público</h3><p>Destinar a venta no descuenta inventario. Solo separa una parte del stock total.</p></div></div>
                  <div class="form-grid">
                    ${fieldHtml({
                        name: 'precio_venta',
                        label: 'Precio de venta',
                        type: 'number',
                        min: 0,
                        step: 'any'
                    }, current.precio_venta || 0)}
                    ${fieldHtml({
                        name: 'stock_venta_asignado',
                        label: 'Cantidad destinada a venta',
                        type: 'number',
                        min: 0,
                        step: 'any',
                        help: `Stock físico actual: ${formatNumber(Number(current.stock_actual_cache || 0), 2)} ${inventoryUnitLabelUI(current.unidad_base || 'UNIDAD')}`
                    }, current.stock_venta_asignado || 0)}
                    ${fieldHtml({
                        name: 'cantidad_base_por_unidad_venta',
                        label: 'Cada unidad vendida descuenta',
                        type: 'number',
                        min: 0.000001,
                        step: 'any',
                        help: `Microfibra: 1. Botella de 1 L controlada en mL: 1000.`
                    }, current.cantidad_base_por_unidad_venta || 1)}
                    <label class="form-check span-2" style="min-height:44px">
                      <input type="checkbox" name="venta_publico" ${commercialBoolUI(current.venta_publico) ? 'checked' : ''}>
                      <span>Habilitado para vender</span>
                    </label>
                  </div>
                  <div id="product-sale-allocation-preview" class="notice" style="margin-top:12px"></div>
                </section>
              </div>
              ${fieldHtml({
                  name: 'proveedor_principal_id',
                  label: 'Proveedor habitual',
                  type: 'select',
                  options: optionList(suppliers, 'proveedor_id', item => item.nombre),
                  help: 'Opcional. No amarra el producto a un solo proveedor; en cada compra puedes escoger otro.'
              }, current.proveedor_principal_id || '')}
              ${fieldHtml({
                  name: 'base_consumo_tipo',
                  label: 'Calcular consumo según',
                  type: 'select',
                  required: true,
                  options: [
                      { value: 'TODAS_MOTOS', label: 'Todas las motos atendidas' },
                      { value: 'SERVICIOS_VINCULADOS', label: 'Solo servicios seleccionados' },
                      { value: 'MANUAL', label: 'Yo indicaré la base en cada conteo' },
                      { value: 'SIN_PROMEDIO', label: 'Solo controlar existencia' }
                  ]
              }, current.base_consumo_tipo || 'TODAS_MOTOS')}
            </div>

            <section id="product-service-links" class="card inventory-service-links ${String(current.base_consumo_tipo || '').toUpperCase() === 'SERVICIOS_VINCULADOS' ? '' : 'is-hidden'}">
              <div class="card-head"><div><h3>¿En qué servicios se usa?</h3><p>Selecciona solo los servicios que realmente consumen este producto.</p></div></div>
              <div class="card-body inventory-service-checks">
                ${serviceChecks || emptyState('No hay servicios activos')}
              </div>
            </section>

            <div class="notice">
              ${id ? `Código interno: ${escapeHtml(current.sku || 'automático')}. ` : 'El SKU se genera automáticamente. '}
              No registres aquí “caneca de 20 L” ni el precio: eso puede cambiar de proveedor o de compra. En Nueva compra podrás indicar cuántos envases compraste, cuánto trae cada uno y cuánto costó.
            </div>
          </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Guardar producto</button>`
    });

    const form = qs(`#${formId}`);
    const typeSelect = qs('[name="base_consumo_tipo"]', form);
    const usageSelect = qs('[name="tipo"]', form);
    const linksBox = qs('#product-service-links');
    const saleFields = qs('#product-sale-fields');
    const salePriceInput = form.elements.precio_venta;
    const saleAllocationInput = form.elements.stock_venta_asignado;
    const saleBasePerUnitInput = form.elements.cantidad_base_por_unidad_venta;
    const saleEnabledInput = form.elements.venta_publico;
    const salePreview = qs('#product-sale-allocation-preview');
    const physicalStock = Math.max(0, Number(current.stock_actual_cache || 0));

    const toggleLinks = () => {
        linksBox.classList.toggle('is-hidden', typeSelect.value !== 'SERVICIOS_VINCULADOS');
    };
    const updateSalePreview = () => {
        if (!salePreview) return;
        const allocated = Math.max(0, Number((saleAllocationInput && saleAllocationInput.value) || 0));
        const basePerSaleUnit = Math.max(0.000001, Number((saleBasePerUnitInput && saleBasePerUnitInput.value) || 1));
        const internal = Math.max(0, physicalStock - Math.min(physicalStock, allocated));
        salePreview.innerHTML = `<div class="info-list">
          <div class="info-row"><span>Stock físico total</span><strong>${formatNumber(physicalStock, 2)} ${escapeHtml(inventoryUnitLabelUI(current.unidad_base || 'UNIDAD'))}</strong></div>
          <div class="info-row"><span>Destinado a venta</span><strong>${formatNumber(allocated, 2)}</strong></div>
          <div class="info-row"><span>Disponible para procedimientos</span><strong>${formatNumber(internal, 2)}</strong></div>
          <div class="info-row"><span>Unidades de venta posibles</span><strong>${formatNumber(Math.floor((allocated + 0.000001) / basePerSaleUnit), 0)}</strong></div>
        </div>`;
    };
    const toggleSaleFields = () => {
        const usage = String(usageSelect.value || '').toUpperCase();
        const saleMode = usage === 'VENTA' || usage === 'AMBOS';
        if (saleFields) saleFields.classList.toggle('is-hidden', !saleMode);
        if (!saleMode && saleEnabledInput) saleEnabledInput.checked = false;
        if (usage === 'VENTA' || usage === 'SOLO_EXISTENCIA') {
            typeSelect.value = 'SIN_PROMEDIO';
        }
        toggleLinks();
        updateSalePreview();
    };

    typeSelect.addEventListener('change', toggleLinks);
    usageSelect.addEventListener('change', toggleSaleFields);
    if (salePriceInput) salePriceInput.addEventListener('input', updateSalePreview);
    if (saleAllocationInput) saleAllocationInput.addEventListener('input', updateSalePreview);
    if (saleBasePerUnitInput) saleBasePerUnitInput.addEventListener('input', updateSalePreview);
    toggleSaleFields();

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const values = readForm(form);
        values.controla_stock = true;
        values.permite_consumo_servicio = values.base_consumo_tipo !== 'SIN_PROMEDIO';
        values.base_consumo_servicio_id = '';
        const usageType = String(values.tipo || '').toUpperCase();
        const saleMode = usageType === 'VENTA' || usageType === 'AMBOS';
        values.precio_venta = saleMode ? Math.max(0, Number(values.precio_venta || 0)) : 0;
        values.stock_venta_asignado = saleMode ? Math.max(0, Number(values.stock_venta_asignado || 0)) : 0;
        values.cantidad_base_por_unidad_venta = saleMode ? Math.max(0.000001, Number(values.cantidad_base_por_unidad_venta || 1)) : 1;
        values.venta_publico = saleMode && !!values.venta_publico;
        values.servicios_vinculados = values.base_consumo_tipo === 'SERVICIOS_VINCULADOS'
            ? qsa('[data-product-service]:checked', form).map(input => input.value)
            : [];

        if (values.stock_venta_asignado > physicalStock + 0.000001) {
            toast(`La cantidad destinada a venta no puede superar el stock físico total (${formatNumber(physicalStock, 2)}).`, 'error');
            return;
        }
        if (values.venta_publico && values.precio_venta <= 0) {
            toast('Indica un precio de venta mayor a cero o desactiva “Habilitado para vender”.', 'error');
            return;
        }
        if (values.venta_publico && values.stock_venta_asignado <= 0) {
            toast('Destina una cantidad a venta o desactiva “Habilitado para vender”.', 'error');
            return;
        }

        if (values.base_consumo_tipo === 'SERVICIOS_VINCULADOS' && !values.servicios_vinculados.length) {
            toast('Selecciona al menos un servicio para este producto.', 'error');
            return;
        }

        const submit = qs(`[form="${formId}"]`);
        submit.disabled = true;
        try {
            if (id) {
                values.producto_id = id;
                values.version = current.version;
                await apiCall('products.update', values);
            } else {
                await apiCall('products.create', values, { requestId: requestId('PRD') });
            }
            closeModal();
            invalidateData('commercial-products');
            invalidateData('inventory');
            toast('Producto guardado.', 'success');
            navigate(returnRoute || 'inventario', returnRoute === 'inventario' ? inventoryState : {}, false);
        } catch (error) {
            toast(error.message, 'error');
            submit.disabled = false;
        }
    }));
}

async function deleteProductErrorUI(id, name) {
    const ok = await confirmDialog({
        title: 'Retirar producto',
        message: `Si “${name || 'este producto'}” nunca tuvo historial, GMS podrá eliminarlo físicamente. Si ya tuvo compras, conteos, movimientos o uso operativo, no se borrará esa historia: el producto quedará inactivo y desaparecerá del inventario de trabajo. Una compra real jamás será eliminada por retirar un producto.`,
        confirmLabel: 'Continuar'
    });
    if (!ok) return;
    try {
        const result = await apiCall('products.deleteError', { producto_id: id }, { requestId: requestId('DELPRD') });
        if (result?.archived) {
            toast(`Producto retirado del inventario activo. Se conservaron ${formatNumber(result.compras_conservadas || 0)} compra(s) y todo su historial.`, 'success');
        } else {
            toast('Producto sin historial eliminado definitivamente.', 'success');
        }
        navigate('inventario', inventoryState, false);
    } catch (error) {
        toast(error.message || 'No fue posible retirar el producto.', 'error');
    }
}

function openInventoryCount(product) {
    const manualBase = String(product.base_consumo_tipo || '').toUpperCase() === 'MANUAL';
    const baseUnit = inventoryNormalizeUnitUI(product.unidad_base || 'UNIDAD');
    const unitOptions = inventoryCompatibleUnitsUI(baseUnit);
    const formId = `inventory-count-${Date.now()}`;

    openModal({
        title: `Conteo físico · ${product.nombre}`,
        subtitle: `GMS tiene registrado ${formatNumber(product.stock_actual_cache, 3)} ${inventoryUnitLabelUI(baseUnit)}. Escribe lo que realmente queda; GMS hará la conversión y reconciliación.`,
        size: 'lg',
        closeOnBackdrop: false,
        body: `<form id="${formId}" class="form-grid">
          ${fieldHtml({ name: 'conteo_real', label: 'Cantidad que queda', type: 'number', min: 0, step: 'any', required: true }, '')}
          ${fieldHtml({ name: 'conteo_unidad', label: 'Unidad del conteo', type: 'select', required: true, options: unitOptions }, baseUnit)}
          ${manualBase ? fieldHtml({ name: 'base_unidades', label: 'Motos / servicios atendidos desde el conteo anterior', type: 'number', min: 0, step: 'any', required: true, span: 2 }, '') : ''}
          ${fieldHtml({ name: 'observaciones', label: 'Observación opcional', type: 'textarea', span: 2 }, '')}
          <div id="inventory-count-preview" class="notice span-2">Ingresa el conteo real para ver la diferencia antes de guardar.</div>
        </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Registrar conteo</button>`
    });

    const form = qs(`#${formId}`);
    const qtyInput = qs('[name="conteo_real"]', form);
    const unitSelect = qs('[name="conteo_unidad"]', form);
    const preview = qs('#inventory-count-preview');

    const refreshPreview = () => {
        if (qtyInput.value === '') {
            preview.textContent = 'Ingresa el conteo real para ver la diferencia antes de guardar.';
            return;
        }
        const entered = Number(qtyInput.value || 0);
        const converted = inventoryConvertQuantityUI(entered, unitSelect.value, baseUnit);
        if (!Number.isFinite(converted)) {
            preview.textContent = 'La unidad seleccionada no es compatible con este producto.';
            return;
        }
        const difference = converted - Number(product.stock_actual_cache || 0);
        const diffText = difference === 0
            ? 'sin diferencia'
            : `${difference > 0 ? '+' : ''}${formatNumber(difference, 3)} ${inventoryUnitLabelUI(baseUnit)}`;
        preview.innerHTML = `Equivale a <strong>${formatNumber(converted, 3)} ${escapeHtml(inventoryUnitLabelUI(baseUnit))}</strong> en inventario. Diferencia frente a GMS: <strong>${escapeHtml(diffText)}</strong>.`;
    };
    qtyInput.addEventListener('input', refreshPreview);
    unitSelect.addEventListener('change', refreshPreview);

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const submit = qs(`[form="${formId}"]`);
        submit.disabled = true;
        try {
            const values = readForm(form);
            values.producto_id = product.producto_id;
            const result = await apiCall('inventory.count', values, { requestId: requestId('COUNT') });
            closeModal();

            const r = result.resumen || {};
            const services = r.servicios || [];
            openModal({
                title: 'Conteo registrado',
                size: 'xl',
                body: `
                  <div class="grid grid-2">
                    <section class="card"><div class="card-body info-list">
                      <div class="info-row"><span>Existencia real</span><strong>${formatNumber(r.conteo_real, 3)} ${escapeHtml(inventoryUnitLabelUI(baseUnit))}</strong></div>
                      <div class="info-row"><span>Consumido desde conteo anterior</span><strong>${formatNumber(r.consumo_periodo, 3)} ${escapeHtml(inventoryUnitLabelUI(baseUnit))}</strong></div>
                      <div class="info-row"><span>Costo del producto consumido</span><strong>${formatMoney(r.costo_consumo_periodo)}</strong></div>
                      <div class="info-row"><span>Motos / servicios relacionados</span><strong>${formatNumber(r.base_unidades, 0)}</strong></div>
                      <div class="info-row"><span>Consumo promedio ponderado</span><strong>${formatNumber(r.promedio_ponderado, 3)} ${escapeHtml(inventoryUnitLabelUI(baseUnit))} ${escapeHtml(inventoryBaseLabel(product))}</strong></div>
                      <div class="info-row"><span>Rendimiento restante</span><strong>${formatNumber(r.rendimiento_estimado, 0)} aprox.</strong></div>
                    </div></section>
                    <section class="card"><div class="card-body info-list">
                      <div class="info-row"><span>Ventas de servicios relacionados</span><strong>${formatMoney(r.ventas_servicios_asociados)}</strong></div>
                      <div class="info-row"><span>Menos costo de este producto</span><strong>− ${formatMoney(r.costo_consumo_periodo)}</strong></div>
                      <div class="info-row"><span>Margen de contribución estimado</span><strong>${formatMoney(r.margen_contribucion_estimado)}</strong></div>
                      <div class="notice" style="margin-top:12px">El costo usa el costo promedio ponderado vigente del inventario. El promedio de consumo se calcula como consumo total / motos o servicios totales, no como promedio de promedios.</div>
                    </div></section>
                  </div>
                  <section class="card" style="margin-top:16px">
                    <div class="card-head"><div><h3>Distribución por servicio</h3><p>Estimación basada en servicios realizados desde el conteo anterior.</p></div></div>
                    <div class="card-body">${renderTable([
                        { label: 'Servicio', key: 'servicio' },
                        { label: 'Veces', key: 'cantidad', render: v => formatNumber(v) },
                        { label: 'Consumo asignado', key: 'consumo_asignado', render: v => `${formatNumber(v, 3)} ${escapeHtml(inventoryUnitLabelUI(baseUnit))}` },
                        { label: 'Costo asignado', key: 'costo_asignado', render: v => formatMoney(v) },
                        { label: 'Ventas', key: 'ventas', render: v => formatMoney(v) },
                        { label: 'Margen estimado', key: 'margen_contribucion_estimado', render: v => formatMoney(v) }
                    ], services, { emptyTitle: 'Este producto no tiene servicios relacionados en el período' })}</div>
                  </section>`,
                footer: `<button class="btn btn-primary" data-close-modal>Listo</button>`
            });
            toast('Inventario reconciliado automáticamente.', 'success');
        } catch (error) {
            toast(error.message, 'error');
            submit.disabled = false;
        }
    }));
}

function openInventoryAdjustment(id, name) {
    openFormModal({
        title: `Ajuste excepcional · ${name}`,
        subtitle: 'Úsalo solo para pérdidas, devoluciones o correcciones. Para el control normal usa Conteo físico.',
        fields: [
            { name: 'cantidad', label: 'Cantidad (+ ingreso / - salida)', type: 'number', required: true, span: 2, step: 'any' },
            { name: 'costo_unitario', label: 'Costo unitario', type: 'number', min: 0, step: 'any' },
            { name: 'motivo', label: 'Motivo', required: true, span: 2 }
        ],
        submitLabel: 'Registrar ajuste',
        onSubmit: async values => {
            values.producto_id = id;
            await apiCall('inventory.adjust', values, { requestId: requestId('STK') });
            closeModal();
            toast('Ajuste registrado en Kardex.', 'success');
            navigate('inventario', inventoryState, false);
        }
    });
}

async function openInventoryCounts() {
    const [counts, products] = await Promise.all([
        apiRead('inventory.counts', { page: 1, pageSize: 100 }),
        apiRead('inventory.list', { page: 1, pageSize: 100, includeInactive: true }, { ttlMs: 15000 })
    ]);
    const productMap = Object.fromEntries(rowsOf(products).map(product => [product.producto_id, product]));

    openModal({
        title: 'Historial de conteos físicos',
        size: 'xl',
        body: renderTable([
            { label: 'Fecha', key: 'periodo_hasta', render: value => formatDate(value, true) },
            { label: 'Producto', key: 'producto_id', render: value => escapeHtml((productMap[value] || {}).nombre || value) },
            { label: 'Real', key: 'conteo_real', render: (value, row) => `${formatNumber(value, 3)} ${escapeHtml((productMap[row.producto_id] || {}).unidad_base || '')}` },
            { label: 'Consumido', key: 'consumo_periodo', render: (value, row) => `${formatNumber(value, 3)} ${escapeHtml((productMap[row.producto_id] || {}).unidad_base || '')}` },
            { label: 'Costo consumido', key: 'costo_consumo_periodo', render: v => formatMoney(v) },
            { label: 'Ventas asociadas', key: 'ventas_servicios_asociados', render: v => formatMoney(v) },
            { label: 'Motos / servicios', key: 'base_unidades' },
            { label: 'Promedio', key: 'consumo_promedio_ponderado', render: value => formatNumber(value, 3) },
            { label: 'Rinde aprox.', key: 'rendimiento_estimado', render: value => formatNumber(value, 0) }
        ], counts.items || [], { emptyTitle: 'Todavía no hay conteos' })
    });
}

async function openInventoryMovements() {
    const data = await apiRead('inventory.movements', { page: 1, pageSize: 100 });
    openModal({
        title: 'Kardex de inventario',
        size: 'xl',
        body: renderTable([
            { label: 'Fecha', key: 'fecha_mov', render: v => formatDate(v, true) },
            { label: 'Producto', key: 'producto_id' },
            { label: 'Tipo', key: 'tipo_mov' },
            { label: 'Entrada', key: 'cantidad_entrada' },
            { label: 'Salida', key: 'cantidad_salida' },
            { label: 'Stock', key: 'stock_resultante' },
            { label: 'Costo', key: 'costo_unitario', render: v => formatMoney(v) }
        ], data.items || [], { emptyTitle: 'Sin movimientos' })
    });
}

let purchaseState = { page: 1 };
GMSViews.compras = async function (params = {}) {
    purchaseState = Object.assign(purchaseState, params || {});
    const d = await apiRead('purchases.list', { page: purchaseState.page, pageSize: 25 });
    setPageContent(`${pageHeader('Compras de inventario', 'Las compras confirmadas aumentan inventario y registran una salida de dinero.', `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(navigate('inventario')))">← Inventario</button>${hasPermission('PURCHASES', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openPurchaseForm()))">+ Nueva compra</button>` : ''}`)}${renderTable([
        { label: 'Compra', key: 'numero_compra' },
        { label: 'Fecha', key: 'fecha_compra', render: v => formatDate(v) },
        { label: 'Proveedor', key: 'proveedor_nombre' },
        { label: 'Productos', key: 'productos_resumen', render: (v, r) => v ? `<div class="row-primary">${escapeHtml(v)}</div><div class="row-secondary">${formatNumber(r.cantidad_productos || 0)} línea(s)</div>` : '<span class="row-secondary">Sin detalle</span>' },
        { label: 'Cuenta', key: 'cuenta_dinero_nombre', render: (v, r) => escapeHtml(v || r.metodo_pago_codigo || '—') },
        { label: 'Total', key: 'total', render: v => formatMoney(v) },
        { label: 'Estado', key: 'estado', render: v => statusBadge(v) },
        { label: 'Acciones', key: 'compra_id', render: (v, r) => actionsHtml([
            `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openPurchaseDetailUI('${v}')))">Ver detalle</button>`,
            hasPermission('PURCHASES', 'EDIT') && r.estado === 'BORRADOR' ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openPurchaseForm('${v}')))">Editar</button>` : '',
            hasPermission('PURCHASES', 'APPROVE') && r.estado === 'BORRADOR' ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(confirmPurchaseUI('${v}')))">Confirmar</button>` : '',
            hasPermission('PURCHASES', 'VOID') && !['ANULADA'].includes(r.estado) ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(voidPurchaseUI('${v}')))">Anular</button>` : '',
            hasPermission('ADMIN', 'EXECUTE') && r.estado === 'BORRADOR' ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(deletePurchaseErrorUI('${v}')))">Eliminar borrador</button>` : ''
        ]) }
    ], d.items || [], { emptyTitle: 'No hay compras' })}${pagination(d, 'goPurchasePage')}`);
};
function goPurchasePage(p) { purchaseState.page = p; navigate('compras', purchaseState, false); }

async function openPurchaseDetailUI(purchaseId) {
    const data = await apiRead('purchases.get', { compra_id: purchaseId });
    const purchase = data?.compra || {};
    const items = data?.items || [];

    openModal({
        title: `Compra ${purchase.numero_compra || purchase.compra_id || ''}`,
        subtitle: purchase.estado === 'ANULADA'
            ? 'Compra anulada. El efecto de inventario fue revertido, pero el historial se conserva.'
            : 'Detalle histórico de la compra.',
        size: 'xl',
        body: `
          <div class="grid grid-2">
            <section class="card"><div class="card-body info-list">
              <div class="info-row"><span>Fecha</span><strong>${formatDate(purchase.fecha_compra)}</strong></div>
              <div class="info-row"><span>Proveedor</span><strong>${escapeHtml(purchase.proveedor_nombre || '—')}</strong></div>
              <div class="info-row"><span>Cuenta / medio</span><strong>${escapeHtml(purchase.cuenta_dinero_nombre || purchase.metodo_pago_codigo || '—')}</strong></div>
              <div class="info-row"><span>Factura / comprobante</span><strong>${escapeHtml(purchase.numero_comprobante || '—')}</strong></div>
              <div class="info-row"><span>Estado</span><strong>${statusBadge(purchase.estado || '')}</strong></div>
            </div></section>
            <section class="card"><div class="card-body info-list">
              <div class="info-row"><span>Subtotal</span><strong>${formatMoney(purchase.subtotal || 0)}</strong></div>
              <div class="info-row"><span>Impuestos</span><strong>${formatMoney(purchase.impuesto_total || 0)}</strong></div>
              <div class="info-row"><span>Envío</span><strong>${formatMoney(purchase.envio_total || 0)}</strong></div>
              <div class="info-row"><span>Otros costos</span><strong>${formatMoney(purchase.otros_costos_total || 0)}</strong></div>
              <div class="info-row"><span>Total</span><strong>${formatMoney(purchase.total || 0)}</strong></div>
            </div></section>
          </div>
          <section class="card" style="margin-top:16px">
            <div class="card-head"><div><h3>Productos de la compra</h3><p>Este detalle se conserva incluso si la compra se anula o el producto deja de estar activo.</p></div></div>
            <div class="card-body">
              ${renderTable([
                  { label: 'Producto', key: 'producto_nombre', render: (v, r) => `<div class="row-primary">${escapeHtml(v || r.producto_id || 'Producto histórico')}</div><div class="row-secondary">${escapeHtml(r.producto_sku || '')}${r.producto_marca ? ' · ' + escapeHtml(r.producto_marca) : ''}</div>` },
                  { label: 'Presentación', key: 'presentacion_nombre', render: (v, r) => `${escapeHtml(v || r.unidad_compra || 'Envase')} · ${formatNumber(r.contenido_por_envase || r.factor_conversion || 1, 3)} ${escapeHtml(inventoryUnitLabelUI(r.contenido_unidad || r.unidad_base_historica || ''))}` },
                  { label: 'Cantidad', key: 'cantidad_compra', render: v => formatNumber(v, 3) },
                  { label: 'Contenido total', key: 'cantidad_base', render: (v, r) => `${formatNumber(v, 3)} ${escapeHtml(inventoryUnitLabelUI(r.unidad_base_historica || ''))}` },
                  { label: 'Costo envase', key: 'costo_unitario_compra', render: v => formatMoney(v) },
                  { label: 'Costo real', key: 'total', render: v => formatMoney(v) },
                  { label: 'Estado línea', key: 'estado', render: v => statusBadge(v || '') }
              ], items, { emptyTitle: 'Esta compra no tiene líneas de producto disponibles' })}
            </div>
          </section>
          ${purchase.observaciones ? `<div class="notice" style="margin-top:16px">${escapeHtml(purchase.observaciones)}</div>` : ''}
        `,
        footer: `<button class="btn btn-primary" data-close-modal>Listo</button>`
    });
}

async function openPurchaseForm(purchaseId = '') {
    const [suppliers, products, paymentMethods, current] = await Promise.all([
        getSuppliers(),
        apiRead('inventory.list', { page: 1, pageSize: 100 }, { ttlMs: 15000 }),
        getCatalog('METODO_PAGO'),
        purchaseId ? apiRead('purchases.get', { compra_id: purchaseId }) : Promise.resolve(null)
    ]);

    const purchase = current?.compra || {};
    const currentItems = current?.items || [];
    const productRows = rowsOf(products);
    const productMap = Object.fromEntries(productRows.map(item => [item.producto_id, item]));
    const formId = `purchase-${Date.now()}`;
    const canConfirm = hasPermission('PURCHASES', 'APPROVE');

    openModal({
        title: purchaseId ? 'Corregir compra en borrador' : 'Nueva compra',
        subtitle: 'Registra la presentación real de cada compra. GMS convierte el contenido a la unidad de control del producto y calcula el costo promedio automáticamente.',
        size: 'xl',
        closeOnBackdrop: false,
        body: `<form id="${formId}" class="grid">
          <div class="form-grid">
            ${fieldHtml({ name: 'proveedor_id', label: 'Proveedor', type: 'select', required: true, options: optionList(suppliers, 'proveedor_id', item => item.nombre) }, purchase.proveedor_id || '')}
            ${fieldHtml({ name: 'metodo_pago_codigo', label: 'Cuenta / medio de pago', type: 'select', required: true, options: catalogOptions(paymentMethods) }, purchase.metodo_pago_codigo || '')}
            ${fieldHtml({ name: 'fecha_compra', label: 'Fecha de compra', type: 'date', required: true }, purchase.fecha_compra ? toInputDate(purchase.fecha_compra) : toInputDate(new Date()))}
            ${fieldHtml({ name: 'numero_comprobante', label: 'Factura / comprobante', placeholder: 'Opcional' }, purchase.numero_comprobante || '')}
            ${fieldHtml({ name: 'impuesto_total', label: 'Impuestos adicionales', type: 'number', min: 0, step: 'any', help: 'Si el precio que escribes ya incluye IVA, deja este campo en 0.' }, purchase.impuesto_total || 0)}
            ${fieldHtml({ name: 'envio_total', label: 'Envío / flete', type: 'number', min: 0, step: 'any' }, purchase.envio_total || 0)}
            ${fieldHtml({ name: 'otros_costos_total', label: 'Otros costos de compra', type: 'number', min: 0, step: 'any' }, purchase.otros_costos_total || 0)}
            ${fieldHtml({ name: 'observaciones', label: 'Observaciones', span: 2 }, purchase.observaciones || '')}
          </div>

          <div class="notice">La presentación pertenece a la compra, no al producto. El mismo shampoo puede comprarse hoy en caneca de 20 L y mañana en botella de 5 L sin editar su ficha.</div>
          <div id="purchase-items" class="grid"></div>
          <button id="purchase-add-item" type="button" class="btn">+ Agregar producto</button>

          <section class="card">
            <div class="card-head"><div><h3>Resumen de compra</h3><p>Los impuestos, envío y otros costos se distribuyen proporcionalmente entre los productos para calcular su costo real.</p></div></div>
            <div class="card-body info-list" id="purchase-summary"></div>
          </section>
        </form>`,
        footer: `<button class="btn" data-close-modal>Cancelar</button>
          <button class="btn" type="submit" form="${formId}" data-purchase-action="draft">${purchaseId ? 'Guardar corrección' : 'Guardar borrador'}</button>
          ${canConfirm ? `<button class="btn btn-primary" type="submit" form="${formId}" data-purchase-action="confirm">${purchaseId ? 'Guardar y confirmar' : 'Registrar compra'}</button>` : ''}`
    });

    const form = qs(`#${formId}`);
    const root = qs('#purchase-items');
    const summary = qs('#purchase-summary');

    const productOptions = selectedId => productRows.map(product => `
      <option value="${escapeHtml(product.producto_id)}" ${selectedId === product.producto_id ? 'selected' : ''}>${escapeHtml(product.nombre)}${product.marca_referencia ? ' · ' + escapeHtml(product.marca_referencia) : ''} · ${escapeHtml(product.sku || '')}</option>`).join('');

    const unitOptionHtml = (baseUnit, selectedUnit) => inventoryCompatibleUnitsUI(baseUnit).map(unit =>
        `<option value="${escapeHtml(unit.value)}" ${inventoryNormalizeUnitUI(selectedUnit) === unit.value ? 'selected' : ''}>${escapeHtml(unit.label)}</option>`
    ).join('');

    const add = (item = {}) => {
        const product = productMap[item.producto_id] || null;
        const baseUnit = inventoryNormalizeUnitUI(product?.unidad_base || 'UNIDAD');
        const contentQty = item.contenido_por_envase || item.factor_conversion || 1;
        const contentUnit = inventoryNormalizeUnitUI(item.contenido_unidad || baseUnit);
        const presentation = item.presentacion_nombre || item.unidad_compra || '';

        root.insertAdjacentHTML('beforeend', `<div class="card card-pad" data-purchase-item>
          <div class="form-grid">
            <label class="field span-2"><span>Producto</span><select data-product required><option value="">Seleccionar</option>${productOptions(item.producto_id || '')}</select></label>
            <label class="field"><span>Cantidad de envases</span><input data-qty type="number" min="0.0001" step="any" value="${escapeHtml(item.cantidad_compra || '')}" required></label>
            <label class="field"><span>Tipo de envase / presentación</span><input data-presentation type="text" value="${escapeHtml(presentation)}" placeholder="Caneca, botella, caja..."></label>
            <label class="field"><span>Contenido por envase</span><input data-content-qty type="number" min="0.000001" step="any" value="${escapeHtml(contentQty)}" required></label>
            <label class="field"><span>Unidad del contenido</span><select data-content-unit required>${unitOptionHtml(baseUnit, contentUnit)}</select></label>
            <label class="field"><span>Precio por envase</span><input data-cost type="number" min="0" step="any" value="${escapeHtml(item.costo_unitario_compra || '')}" required></label>
            <div class="field"><span>Cálculo</span><div class="notice" data-line-summary style="margin:0">Selecciona producto y completa la compra.</div></div>
          </div>
          <div style="display:flex;justify-content:flex-end;margin-top:12px"><button class="btn btn-sm btn-danger" type="button" data-remove-purchase-item>Quitar</button></div>
        </div>`);

        const row = root.lastElementChild;
        syncItemUnits(row, contentUnit);
        recalc();
    };

    const syncItemUnits = (row, preferredUnit = '') => {
        const productId = qs('[data-product]', row).value;
        const product = productMap[productId];
        const select = qs('[data-content-unit]', row);
        if (!product) {
            select.innerHTML = '<option value="UNIDAD">Unidades</option>';
            return;
        }
        const baseUnit = inventoryNormalizeUnitUI(product.unidad_base || 'UNIDAD');
        const currentUnit = preferredUnit || select.value || baseUnit;
        const compatible = inventoryCompatibleUnitsUI(baseUnit);
        const selected = compatible.some(item => item.value === inventoryNormalizeUnitUI(currentUnit))
            ? inventoryNormalizeUnitUI(currentUnit)
            : baseUnit;
        select.innerHTML = compatible.map(item => `<option value="${escapeHtml(item.value)}" ${item.value === selected ? 'selected' : ''}>${escapeHtml(item.label)}</option>`).join('');
    };

    function recalc() {
        let subtotal = 0;
        qsa('[data-purchase-item]', root).forEach(row => {
            const product = productMap[qs('[data-product]', row).value];
            const packages = Number(qs('[data-qty]', row).value || 0);
            const contentQty = Number(qs('[data-content-qty]', row).value || 0);
            const contentUnit = qs('[data-content-unit]', row).value;
            const packageCost = Number(qs('[data-cost]', row).value || 0);
            const lineSubtotal = packages * packageCost;
            subtotal += lineSubtotal;

            const lineSummary = qs('[data-line-summary]', row);
            if (!product || !(packages > 0) || !(contentQty > 0)) {
                lineSummary.textContent = 'Completa producto, cantidad y contenido.';
                return;
            }
            const baseUnit = inventoryNormalizeUnitUI(product.unidad_base || 'UNIDAD');
            const basePerPackage = inventoryConvertQuantityUI(contentQty, contentUnit, baseUnit);
            if (!Number.isFinite(basePerPackage)) {
                lineSummary.textContent = 'La unidad del contenido no es compatible con el producto.';
                return;
            }
            const baseQty = packages * basePerPackage;
            const costBeforeExtras = baseQty > 0 ? lineSubtotal / baseQty : 0;
            lineSummary.innerHTML = `Ingresarán <strong>${formatNumber(baseQty, 3)} ${escapeHtml(inventoryUnitLabelUI(baseUnit))}</strong> · Subtotal <strong>${formatMoney(lineSubtotal)}</strong> · ${formatMoney(costBeforeExtras)} por ${escapeHtml(inventoryUnitLabelUI(baseUnit))} antes de costos adicionales.`;
        });

        const tax = Number(qs('[name="impuesto_total"]', form).value || 0);
        const shipping = Number(qs('[name="envio_total"]', form).value || 0);
        const other = Number(qs('[name="otros_costos_total"]', form).value || 0);
        const total = subtotal + tax + shipping + other;
        summary.innerHTML = `
          <div class="info-row"><span>Subtotal productos</span><strong>${formatMoney(subtotal)}</strong></div>
          <div class="info-row"><span>Impuestos adicionales</span><strong>${formatMoney(tax)}</strong></div>
          <div class="info-row"><span>Envío / flete</span><strong>${formatMoney(shipping)}</strong></div>
          <div class="info-row"><span>Otros costos</span><strong>${formatMoney(other)}</strong></div>
          <div class="info-row"><span>Total compra</span><strong>${formatMoney(total)}</strong></div>`;
    }

    if (currentItems.length) currentItems.forEach(add); else add();
    qs('#purchase-add-item').addEventListener('click', GMSBusy.handler(() => add({})));

    root.addEventListener('change', event => {
        const row = event.target.closest('[data-purchase-item]');
        if (!row) return;
        if (event.target.matches('[data-product]')) syncItemUnits(row);
        recalc();
    });
    root.addEventListener('input', recalc);
    root.addEventListener('click', GMSBusy.handler(event => {
        const button = event.target.closest('[data-remove-purchase-item]');
        if (!button) return;
        button.closest('[data-purchase-item]').remove();
        if (!qsa('[data-purchase-item]', root).length) add({});
        recalc();
    }));
    ['impuesto_total', 'envio_total', 'otros_costos_total'].forEach(name => {
        qs(`[name="${name}"]`, form).addEventListener('input', recalc);
    });
    recalc();

    form.addEventListener('submit', GMSBusy.handler(async event => {
        event.preventDefault();
        const action = event.submitter?.dataset?.purchaseAction || 'draft';
        const buttons = qsa(`[form="${formId}"]`);
        buttons.forEach(button => button.disabled = true);

        try {
            const payload = readForm(form);
            payload.items = qsa('[data-purchase-item]', root).map(row => ({
                producto_id: qs('[data-product]', row).value,
                cantidad_compra: Number(qs('[data-qty]', row).value),
                presentacion_nombre: qs('[data-presentation]', row).value,
                contenido_por_envase: Number(qs('[data-content-qty]', row).value),
                contenido_unidad: qs('[data-content-unit]', row).value,
                costo_unitario_compra: Number(qs('[data-cost]', row).value)
            }));

            let saved;
            if (purchaseId) {
                payload.compra_id = purchaseId;
                payload.version = purchase.version;
                saved = await apiCall('purchases.update', payload);
            } else {
                saved = await apiCall('purchases.create', payload, { requestId: requestId('BUY') });
            }

            const savedId = purchaseId || saved?.compra_id;
            if (action === 'confirm') {
                await apiCall('purchases.confirm', { compra_id: savedId }, { requestId: requestId('CONFBUY') });
            }

            closeModal();
            toast(action === 'confirm' ? 'Compra registrada: inventario y costo promedio actualizados.' : (purchaseId ? 'Compra corregida.' : 'Compra guardada como borrador.'), 'success');
            navigate('compras', purchaseState, false);
        } catch (error) {
            toast(error.message, 'error');
            buttons.forEach(button => button.disabled = false);
        }
    }));
}

async function confirmPurchaseUI(id) {
    if (!await confirmDialog({ message: 'Al confirmar, los productos entrarán al inventario y el total quedará registrado como salida de dinero en la cuenta seleccionada. ¿Continuar?', confirmLabel: 'Confirmar compra' })) return;
    await apiCall('purchases.confirm', { compra_id: id }, { requestId: requestId('CONFBUY') });
    toast('Compra confirmada: inventario y finanzas actualizados.', 'success');
    navigate('compras', purchaseState, false);
}
async function voidPurchaseUI(id) {
    const motivo = prompt('Motivo de anulación:');
    if (!motivo) return;
    await apiCall('purchases.void', { compra_id: id, motivo }, { requestId: requestId('VOIDBUY') });
    toast('Compra anulada y efectos revertidos cuando correspondía.', 'success');
    navigate('compras', purchaseState, false);
}
async function deletePurchaseErrorUI(id) {
    const ok = await confirmDialog({
        title: 'Eliminar borrador creado por error',
        message: 'Solo se eliminará un borrador que nunca tuvo efecto en inventario. Las compras confirmadas o anuladas se conservan siempre en el historial con sus productos y valores.',
        confirmLabel: 'Eliminar borrador'
    });
    if (!ok) return;
    await apiCall('purchases.deleteError', { compra_id: id }, { requestId: requestId('DELBUY') });
    toast('Borrador eliminado. No se afectó ningún historial de compras reales.', 'success');
    navigate('compras', purchaseState, false);
}
GMSViews.proveedores = async function () { const d = await apiRead('suppliers.list', { page: 1, pageSize: 100 }, { ttlMs: 120000 }); setPageContent(`${pageHeader('Proveedores', 'Contactos y proveedores asociados a compras e inventario.', hasPermission('SUPPLIERS', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openSupplierForm()))">+ Nuevo proveedor</button>` : '')}${renderTable([{ label: 'Proveedor', key: 'nombre', render: (v, r) => `<div class="row-primary">${escapeHtml(v)}</div><div class="row-secondary">${escapeHtml(r.numero_documento || '')}</div>` }, { label: 'Contacto', key: 'contacto' }, { label: 'Teléfono', key: 'telefono' }, { label: 'Correo', key: 'correo' }, { label: 'Ciudad', key: 'ciudad' }, { label: 'Estado', key: 'estado', render: v => statusBadge(v) }, { label: 'Acciones', key: 'proveedor_id', render: v => hasPermission('SUPPLIERS', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openSupplierForm('${v}')))">Editar</button>` : '' }], d.items || [], { emptyTitle: 'No hay proveedores' })}`); };
async function openSupplierForm(id = '') { let current = {}; const documentTypes = await getCatalog('TIPO_DOCUMENTO'); if (id) {
    const list = await apiRead('suppliers.list', { page: 1, pageSize: 100 });
    current = rowsOf(list).find(x => x.proveedor_id === id) || {};
} openFormModal({ title: id ? 'Editar proveedor' : 'Nuevo proveedor', size: 'lg', values: current, fields: [{ name: 'tipo_documento', label: 'Tipo documento', type: 'select', options: catalogOptions(documentTypes) }, { name: 'numero_documento', label: 'NIT / documento' }, { name: 'nombre', label: 'Nombre', required: true, span: 2 }, { name: 'contacto', label: 'Contacto' }, { name: 'telefono', label: 'Teléfono' }, { name: 'correo', label: 'Correo', type: 'email' }, { name: 'ciudad', label: 'Ciudad' }, { name: 'direccion', label: 'Dirección', span: 2 }, { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }], submitLabel: 'Guardar proveedor', onSubmit: async (v) => { if (id) {
        v.proveedor_id = id;
        v.version = current.version;
        await apiCall('suppliers.update', v);
    }
    else
        await apiCall('suppliers.create', v, { requestId: requestId('SUP') }); closeModal(); invalidateData('suppliers'); toast('Proveedor guardado.', 'success'); navigate('proveedores', {}, false); } }); }
/* =========================================================
 * PERSONAL / REPORTES / CONFIGURACIÓN
 * ======================================================= */
GMSViews.personal = async function () { const d = await apiRead('staff.list', { page: 1, pageSize: 100 }); setPageContent(`${pageHeader('Personal', 'Equipo, cargos, productividad y comisiones.', hasPermission('STAFF', 'CREATE') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openStaffForm()))">+ Registrar personal</button>` : '')}${renderTable([{ label: 'Nombre', key: 'nombre' }, { label: 'Cargo', key: 'cargo' }, { label: 'Celular', key: 'celular' }, { label: 'Ingreso', key: 'fecha_ingreso', render: v => formatDate(v) }, { label: 'Comisiones', key: 'comision_habilitada', render: v => statusBadge(v ? 'ACTIVA' : 'INACTIVA') }, { label: 'Estado', key: 'estado', render: v => statusBadge(v) }, { label: 'Acciones', key: 'personal_id', render: v => hasPermission('STAFF', 'EDIT') ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openStaffForm('${v}')))">Editar</button>` : '' }], d.items || [], { emptyTitle: 'No hay personal registrado' })}`); };
async function openStaffForm(id = '') { const [all, documentTypes] = await Promise.all([getStaff(true), getCatalog('TIPO_DOCUMENTO')]); const current = id ? all.find(x => x.personal_id === id) || {} : {}; openFormModal({ title: id ? 'Editar personal' : 'Registrar personal', size: 'lg', values: current, fields: [{ name: 'nombre', label: 'Nombre', required: true, span: 2 }, { name: 'tipo_documento', label: 'Tipo documento', type: 'select', options: catalogOptions(documentTypes) }, { name: 'numero_documento', label: 'Documento' }, { name: 'celular', label: 'Celular' }, { name: 'correo', label: 'Correo', type: 'email' }, { name: 'cargo', label: 'Cargo', required: true }, { name: 'fecha_ingreso', label: 'Fecha ingreso', type: 'date' }, { name: 'comision_habilitada', label: 'Comisión habilitada', type: 'checkbox' }, { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }], submitLabel: 'Guardar', onSubmit: async (v) => { if (id) {
        v.personal_id = id;
        v.version = current.version;
        await apiCall('staff.update', v);
    }
    else
        await apiCall('staff.create', v, { requestId: requestId('PER') }); closeModal(); invalidateData('staff'); toast('Personal guardado.', 'success'); navigate('personal', {}, false); } }); }
GMSViews.reportes = async function () {
    const today = toInputDate(new Date()), month = new Date();
    month.setDate(1);
    setPageContent(`${pageHeader('Central de reportes', 'Consulta por rango de fechas y tipo de información.')}
  <section class="card"><div class="card-body"><form id="report-filter" class="form-grid">${fieldHtml({ name: 'tipo', label: 'Reporte', type: 'select', required: true, options: ['VENTAS', 'ORDENES', 'GASTOS', 'COMPRAS', 'CAJA', 'MEMBRESIAS', 'INVENTARIO', 'CLIENTES', 'MOTOS', 'SERVICIOS', 'PERSONAL', 'PRODUCTIVIDAD', 'RENTABILIDAD'] }, 'VENTAS')}${fieldHtml({ name: 'desde', label: 'Desde', type: 'date' }, toInputDate(month))}${fieldHtml({ name: 'hasta', label: 'Hasta', type: 'date' }, today)}<div style="align-self:end"><button class="btn btn-primary" type="submit">Generar reporte</button></div></form></div></section><div id="report-result" style="margin-top:16px"></div>`);
    qs('#report-filter').addEventListener('submit', GMSBusy.handler(async (e) => { e.preventDefault(); const p = readForm(e.currentTarget); p.page = 1; p.pageSize = 100; const d = await apiRead('reports.run', p); const cols = d.items && d.items.length ? Object.keys(d.items[0]).slice(0, 9).map(k => ({ label: k.replace(/_/g, ' '), key: k, render: (v) => k.includes('total') || k.includes('monto') || k.includes('ventas') || k.includes('gastos') || k.includes('margen') ? formatMoney(v) : k.includes('fecha') || k.endsWith('_at') ? formatDate(v, true) : escapeHtml(v) })) : []; qs('#report-result').innerHTML = `<section class="card"><div class="card-head"><div><h3>${escapeHtml(d.tipo)}</h3><p>${formatNumber(d.total)} registros</p></div><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(window.print()))">Imprimir</button></div><div class="card-body">${renderTable(cols, d.items || [], { emptyTitle: 'Sin datos en el rango' })}</div></section>`; }));
};
GMSViews.configuracion = async function () {
    const tabs = [['general', 'General'], ['horarios', 'Horarios'], ['cilindrada', 'Cilindrada'], ['zonas', 'Zonas'], ['catalogos', 'Catálogos'], ['planes', 'Planes'], ['dinero', 'Cuentas de dinero'], ['accesos', 'Personal y accesos'], ['sistema', 'Sistema']];
    setPageContent(`${pageHeader('Configuración', 'Parámetros comerciales y operativos sin modificar código.',isAdministratorUI()?'<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>openMassImportV5())">Carga masiva Excel</button>':'')}
    <div class="settings-layout"><aside class="card settings-nav">${tabs.map((x, i) => `<button data-settings-tab="${x[0]}" class="${i === 0 ? 'is-active' : ''}">${x[1]}</button>`).join('')}</aside><section id="settings-content" class="card card-pad"></section></div>`);
    qsa('[data-settings-tab]').forEach(btn => btn.addEventListener('click', GMSBusy.handler(() => { qsa('[data-settings-tab]').forEach(x => x.classList.remove('is-active')); btn.classList.add('is-active'); return loadSettingsTab(btn.dataset.settingsTab); })));
    loadSettingsTab('general');
};
async function loadSettingsTab(tab) {
    const root = qs('#settings-content');
    root.innerHTML = '<div class="skeleton" style="height:260px"></div>';
    try {
        if (tab === 'general') {
            const d = await apiRead('config.list', {}, { ttlMs: 120000 });
            root.innerHTML = `<h3>Configuración general</h3><p style="color:var(--muted);font-size:11px">Los valores comerciales se almacenan en Sheets, no en el código.</p>${renderTable([{ label: 'Grupo', key: 'grupo' }, { label: 'Clave', key: 'clave' }, { label: 'Valor', key: 'valor' }, { label: 'Tipo', key: 'tipo_dato' }, { label: 'Acción', key: 'config_id', render: (v, r) => hasPermission('CONFIG', 'EDIT') && r.editable_ui ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(editConfigValue('${escapeHtml(r.grupo)}','${escapeHtml(r.clave)}','${escapeHtml(r.valor)}','${escapeHtml(r.tipo_dato)}','${escapeHtml(r.scope)}','${escapeHtml(r.sede_id || '')}')))">Editar</button>` : '' }], d.items || [], { emptyTitle: 'Sin configuración' })}`;
        }
        if (tab === 'horarios') {
            const d = await apiRead('schedules.list', {}, { ttlMs: 120000 });
            root.innerHTML = `<div class="page-head"><div><h1 style="font-size:18px">Horarios</h1></div></div>${renderTable([{ label: 'Día', key: 'dia_semana_nombre' }, { label: 'Apertura', key: 'hora_apertura' }, { label: 'Cierre', key: 'hora_cierre' }, { label: 'Capacidad', key: 'max_motos_simultaneas' }, { label: 'Habilitado', key: 'habilitado', render: v => statusBadge(v ? 'ACTIVO' : 'INACTIVO') }, { label: 'Acción', key: 'horario_id', render: (v, r) => `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openScheduleForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button>` }], d, { emptyTitle: 'Sin horarios' })}`;
        }
        if (tab === 'cilindrada') {
            const d = await apiRead('cylinder.list', {}, { ttlMs: 300000 });
            root.innerHTML = `<div class="page-actions" style="justify-content:flex-start;margin-bottom:12px"><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openCylinderForm()))">+ Categoría</button></div>${renderTable([{ label: 'Código', key: 'codigo' }, { label: 'Nombre', key: 'nombre' }, { label: 'Mínimo CC', key: 'cc_min' }, { label: 'Máximo CC', key: 'cc_max' }, { label: 'Acción', key: 'categoria_cilindrada_id', render: (v, r) => `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openCylinderForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button>` }], d, { emptyTitle: 'Sin categorías' })}`;
        }
        if (tab === 'zonas') {
            const d = await apiRead('zones.list', {}, { ttlMs: 120000 });
            root.innerHTML = `<div class="page-actions" style="justify-content:flex-start;margin-bottom:12px"><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openZoneForm()))">+ Zona</button></div>${renderTable([{ label: 'Código', key: 'codigo' }, { label: 'Nombre', key: 'nombre' }, { label: 'Capacidad', key: 'capacidad_simultanea' }, { label: 'Acción', key: 'zona_id', render: (v, r) => `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openZoneForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button>` }], d, { emptyTitle: 'Sin zonas' })}`;
        }
        if (tab === 'catalogos') {
            root.innerHTML = `<h3>Catálogos</h3><div class="toolbar"><select id="catalog-group">${['METODO_PAGO', 'CATEGORIA_GASTO', 'TIPO_DOCUMENTO', 'FUENTE_CAPTACION', 'TIPO_MOTO', 'UNIDAD_MEDIDA', 'PRIORIDAD', 'CANAL_RESERVA'].map(x => `<option>${x}</option>`).join('')}</select><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openCatalogForm()))">+ Ítem</button></div><div id="catalog-list"></div>`;
            qs('#catalog-group').addEventListener('change', loadCatalogGroupUI);
            loadCatalogGroupUI();
        }
        if (tab === 'planes') {
            const d = await apiRead('membershipPlans.list', { page: 1, pageSize: 100 }, { ttlMs: 120000 });
            root.innerHTML = `<div class="page-actions" style="justify-content:flex-start;margin-bottom:12px"><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openPlanForm()))">+ Plan</button></div>${renderTable([{ label: 'Código', key: 'codigo' }, { label: 'Plan', key: 'nombre' }, { label: 'Precio', key: 'precio', render: v => formatMoney(v) }, { label: 'Duración', key: 'duracion_dias', render: v => `${v} días` }, { label: 'Estado', key: 'estado', render: v => statusBadge(v) }, { label: 'Acción', key: 'plan_id', render: (v, r) => `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openPlanForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button>` }], d.items || [], { emptyTitle: 'Sin planes' })}`;
        }
        if (tab === 'dinero') {
            const now = new Date();
            const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
            const today = toInputDate(now);
            const [summary, accounts, transfers] = await Promise.all([
                apiRead('finance.accounts.summary', { desde: monthStart, hasta: today }, { ttlMs: 15000 }),
                apiRead('finance.accounts.list', { includeInactive: true }, { ttlMs: 30000 }),
                apiRead('finance.transfers.list', { page: 1, pageSize: 25 }, { ttlMs: 15000 })
            ]);
            const accountRows = summary.items || [];
            root.innerHTML = `
              <div class="page-head"><div><h1 style="font-size:18px">Cuentas de dinero</h1><p>Controla dónde está el dinero real del negocio: efectivo, Nequi, Daviplata, banco y otros medios.</p></div><div class="page-actions">${hasPermission('CONFIG','EDIT') ? `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openMoneyTransferForm()))">Transferir entre cuentas</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openMoneyAccountForm()))">+ Cuenta</button>` : ''}</div></div>
              <div class="kpi-grid" style="margin:14px 0">
                <article class="card kpi-card"><div class="kpi-label">SALDO AL INICIO DEL MES</div><div class="kpi-value">${formatMoney((summary.total || {}).saldo_inicio_periodo)}</div></article>
                <article class="card kpi-card"><div class="kpi-label">ENTRADAS DEL MES</div><div class="kpi-value">${formatMoney((summary.total || {}).ingresos_periodo)}</div></article>
                <article class="card kpi-card"><div class="kpi-label">SALIDAS DEL MES</div><div class="kpi-value">${formatMoney((summary.total || {}).egresos_periodo)}</div></article>
                <article class="card kpi-card"><div class="kpi-label">DISPONIBLE ACTUAL</div><div class="kpi-value">${formatMoney((summary.total || {}).saldo_final_periodo)}</div></article>
              </div>
              <h3>Saldos por cuenta</h3>
              ${renderTable([
                  { label: 'Cuenta', key: 'nombre' },
                  { label: 'Tipo', key: 'tipo' },
                  { label: 'Inicio mes', key: 'saldo_inicio_periodo', render: v => formatMoney(v) },
                  { label: 'Entradas', key: 'ingresos_periodo', render: v => formatMoney(v) },
                  { label: 'Salidas', key: 'egresos_periodo', render: v => formatMoney(v) },
                  { label: 'Disponible', key: 'saldo_final_periodo', render: v => `<strong>${formatMoney(v)}</strong>` },
                  { label: 'Acción', key: 'cuenta_dinero_id', render: (v, r) => { const cfg = (accounts || []).find(a => a.cuenta_dinero_id === v) || r; return hasPermission('CONFIG','EDIT') ? `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openMoneyAccountForm(${JSON.stringify(cfg).replace(/'/g, "&#39;")})))'>Editar base</button>` : ''; } }
              ], accountRows, { emptyTitle: 'No hay cuentas configuradas' })}
              <div class="card card-pad" style="margin-top:16px"><strong>¿Qué significa saldo base?</strong><p style="margin-top:6px;color:var(--muted)">Indica cuánto dinero real había en esa cuenta en una fecha concreta. Desde esa fecha GMS suma cobros y resta gastos/compras automáticamente. Se configura una sola vez o cuando necesites hacer una conciliación.</p></div>
              <h3 style="margin-top:20px">Transferencias entre tus cuentas</h3>
              ${renderTable([
                  { label: 'Fecha', key: 'fecha_transferencia', render: v => formatDate(v, true) },
                  { label: 'Origen', key: 'cuenta_origen_nombre' },
                  { label: 'Destino', key: 'cuenta_destino_nombre' },
                  { label: 'Monto', key: 'monto', render: v => formatMoney(v) },
                  { label: 'Descripción', key: 'descripcion' },
                  { label: 'Estado', key: 'estado', render: v => statusBadge(v) },
                  { label: 'Acción', key: 'transferencia_id', render: (v, r) => hasPermission('CONFIG','EDIT') && r.estado === 'CONFIRMADA' ? `<button class="btn btn-sm btn-danger" onclick="return GMSBusy.run(this,event,()=>(voidMoneyTransferUI('${v}')))">Anular</button>` : '' }
              ], (transfers.items || []), { emptyTitle: 'No hay transferencias registradas' })}`;
        }
        if (tab === 'accesos') {
            const [u, roles] = await Promise.all([apiRead('users.list', { page: 1, pageSize: 100 }, { ttlMs: 60000 }), apiRead('roles.list', {}, { ttlMs: 120000 })]);
            GMSUI.cache.roles = { at: Date.now(), data: roles };
            root.innerHTML = `<div class="page-actions" style="justify-content:flex-start;margin-bottom:12px"><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openUserForm()))">+ Usuario</button></div>${renderTable([{ label: 'Usuario', key: 'username' }, { label: 'Nombre', key: 'nombre_mostrar' }, { label: 'Rol', key: 'rol_id', render: v => escapeHtml((roles.find(r => r.rol_id === v) || {}).nombre || v) }, { label: 'Estado', key: 'estado', render: v => statusBadge(v) }, { label: 'Acción', key: 'usuario_id', render: (v, r) => `<div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openUserForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openUserAccess('${v}')))">Accesos</button></div>` }], u.items || [], { emptyTitle: 'Sin usuarios' })}`;
        }
        if (tab === 'sistema') {
            const h = await apiRead('admin.health', {});
            root.innerHTML = `<h3>Diagnóstico del sistema</h3><div class="grid grid-3"><div class="card card-pad"><div class="kpi-label">SALUD</div><div class="kpi-value">${h.ok ? 'OK' : 'ERROR'}</div></div><div class="card card-pad"><div class="kpi-label">HOJAS</div><div class="kpi-value">${h.sheets}</div></div><div class="card card-pad"><div class="kpi-label">VERSIÓN</div><div class="kpi-value" style="font-size:20px">${escapeHtml(h.appVersion)}</div></div></div><div class="page-actions" style="justify-content:flex-start;margin-top:16px">${hasPermission('ADMIN', 'BACKUP') ? `<button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(createBackupUI()))">Generar respaldo</button>` : ''}</div>${h.issues && h.issues.length ? `<pre>${escapeHtml(h.issues.join('\n'))}</pre>` : '<p style="color:var(--green)">No se detectaron inconsistencias.</p>'}`;
        }
    }
    catch (e) {
        root.innerHTML = errorState(e.message);
    }
}
async function openMoneyAccountForm(r = {}) {
    const paymentMethods = await getCatalog('METODO_PAGO');
    openFormModal({
        title: r.cuenta_dinero_id ? 'Editar cuenta de dinero' : 'Nueva cuenta de dinero',
        values: Object.assign({ activo: true, orden: 90, fecha_saldo_inicial: toInputDate(new Date()), saldo_inicial: 0 }, r),
        fields: [
            { name: 'codigo', label: 'Código', required: true },
            { name: 'nombre', label: 'Nombre', required: true },
            { name: 'tipo', label: 'Tipo', type: 'select', options: ['EFECTIVO','BILLETERA','BANCO','OTRO'], required: true },
            { name: 'metodo_pago_codigo', label: 'Medio asociado', type: 'select', options: catalogOptions(paymentMethods), required: true },
            { name: 'saldo_inicial', label: 'Saldo base real', type: 'number', step: 'any', required: true },
            { name: 'fecha_saldo_inicial', label: 'Fecha del saldo base', type: 'date', required: true },
            { name: 'orden', label: 'Orden', type: 'number', min: 1 },
            { name: 'activo', label: 'Activa', type: 'checkbox' },
            { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }
        ],
        submitLabel: 'Guardar cuenta',
        onSubmit: async (v) => {
            if (r.cuenta_dinero_id) {
                v.cuenta_dinero_id = r.cuenta_dinero_id;
                v.version = r.version;
            }
            await apiCall('finance.accounts.save', v, { requestId: requestId('MNY') });
            closeModal();
            toast('Cuenta de dinero actualizada.', 'success');
            loadSettingsTab('dinero');
        }
    });
}
async function openMoneyTransferForm() {
    const accounts = await apiRead('finance.accounts.list', {});
    if ((accounts || []).length < 2) {
        toast('Necesitas al menos dos cuentas activas para transferir dinero.', 'error');
        return;
    }
    const options = optionList(accounts, 'cuenta_dinero_id', x => x.nombre);
    openFormModal({
        title: 'Transferir entre cuentas',
        values: { fecha_transferencia: toInputDate(new Date()) },
        fields: [
            { name: 'cuenta_origen_id', label: 'Sale de', type: 'select', options, required: true },
            { name: 'cuenta_destino_id', label: 'Entra a', type: 'select', options, required: true },
            { name: 'monto', label: 'Monto', type: 'number', min: 1, required: true },
            { name: 'fecha_transferencia', label: 'Fecha', type: 'date', required: true },
            { name: 'descripcion', label: 'Descripción', span: 2 }
        ],
        submitLabel: 'Registrar transferencia',
        onSubmit: async (v) => {
            await apiCall('finance.transfers.create', v, { requestId: requestId('TRF') });
            closeModal();
            toast('Transferencia registrada. No se cuenta como ingreso ni gasto.', 'success');
            loadSettingsTab('dinero');
        }
    });
}
async function voidMoneyTransferUI(id) {
    const motivo = prompt('Motivo de anulación:');
    if (!motivo) return;
    await apiCall('finance.transfers.void', { transferencia_id: id, motivo }, { requestId: requestId('VTRF') });
    toast('Transferencia anulada.', 'success');
    loadSettingsTab('dinero');
}
function editConfigValue(grupo, clave, valor, tipo_dato, scope, sede_id) { openFormModal({ title: `${grupo} · ${clave}`, values: { valor }, fields: [{ name: 'valor', label: 'Valor', required: true, span: 2 }], submitLabel: 'Guardar', onSubmit: async (v) => { await apiCall('config.update', { grupo, clave, valor: v.valor, tipo_dato, scope, sede_id }); closeModal(); toast('Configuración actualizada.', 'success'); loadSettingsTab('general'); } }); }
function openScheduleForm(r = {}) { openFormModal({ title: 'Horario', values: r, fields: [{ name: 'dia_semana_num', label: 'Día', type: 'select', options: [{ value: 1, label: 'Lunes' }, { value: 2, label: 'Martes' }, { value: 3, label: 'Miércoles' }, { value: 4, label: 'Jueves' }, { value: 5, label: 'Viernes' }, { value: 6, label: 'Sábado' }, { value: 7, label: 'Domingo' }], required: true }, { name: 'max_motos_simultaneas', label: 'Máximo simultáneo', type: 'number', min: 1, required: true }, { name: 'hora_apertura', label: 'Apertura', type: 'time', required: true }, { name: 'hora_cierre', label: 'Cierre', type: 'time', required: true }, { name: 'habilitado', label: 'Habilitado', type: 'checkbox' }], submitLabel: 'Guardar', onSubmit: async (v) => { if (r.horario_id) {
        v.horario_id = r.horario_id;
        v.version = r.version;
    } await apiCall('schedules.save', v); closeModal(); toast('Horario actualizado.', 'success'); loadSettingsTab('horarios'); } }); }
function openCylinderForm(r = {}) { openFormModal({ title: 'Categoría de cilindrada', values: r, fields: [{ name: 'codigo', label: 'Código', required: true }, { name: 'nombre', label: 'Nombre', required: true }, { name: 'cc_min', label: 'CC mínimo', type: 'number', min: 0, required: true }, { name: 'cc_max', label: 'CC máximo', type: 'number', min: 0 }, { name: 'orden', label: 'Orden', type: 'number', min: 1 }, { name: 'activo', label: 'Activo', type: 'checkbox' }], submitLabel: 'Guardar', onSubmit: async (v) => { if (r.categoria_cilindrada_id) {
        v.categoria_cilindrada_id = r.categoria_cilindrada_id;
        v.version = r.version;
    } await apiCall('cylinder.save', v); closeModal(); toast('Categoría guardada.', 'success'); loadSettingsTab('cilindrada'); } }); }
function openZoneForm(r = {}) { openFormModal({ title: 'Zona de trabajo', values: r, fields: [{ name: 'codigo', label: 'Código', required: true }, { name: 'nombre', label: 'Nombre', required: true }, { name: 'capacidad_simultanea', label: 'Capacidad simultánea', type: 'number', min: 1, required: true }, { name: 'orden', label: 'Orden', type: 'number', min: 1 }, { name: 'descripcion', label: 'Descripción', type: 'textarea', span: 2 }, { name: 'activo', label: 'Activa', type: 'checkbox' }], submitLabel: 'Guardar zona', onSubmit: async (v) => { if (r.zona_id) {
        v.zona_id = r.zona_id;
        v.version = r.version;
    } await apiCall('zones.save', v); closeModal(); toast('Zona guardada.', 'success'); loadSettingsTab('zonas'); } }); }
async function loadCatalogGroupUI() { const group = qs('#catalog-group').value; const rows = await apiRead('catalogs.list', { grupo: group }, { ttlMs: 120000 }); qs('#catalog-list').innerHTML = renderTable([{ label: 'Código', key: 'codigo' }, { label: 'Nombre', key: 'nombre' }, { label: 'Descripción', key: 'descripcion' }, { label: 'Orden', key: 'orden' }, { label: 'Acción', key: 'catalogo_item_id', render: (v, r) => `<button class="btn btn-sm" onclick='return GMSBusy.run(this,event,()=>(openCatalogForm(${JSON.stringify(r).replace(/'/g, "&#39;")})))'>Editar</button>` }], rows, { emptyTitle: 'Sin ítems' }); }
function openCatalogForm(r = {}) { const group = (qs('#catalog-group') && qs('#catalog-group').value) || r.grupo || 'METODO_PAGO'; openFormModal({ title: 'Ítem de catálogo', values: Object.assign({ grupo: group, activo: true }, r), fields: [{ name: 'grupo', label: 'Grupo', required: true }, { name: 'codigo', label: 'Código', required: true }, { name: 'nombre', label: 'Nombre', required: true }, { name: 'orden', label: 'Orden', type: 'number', min: 1 }, { name: 'descripcion', label: 'Descripción', type: 'textarea', span: 2 }, { name: 'activo', label: 'Activo', type: 'checkbox' }], submitLabel: 'Guardar ítem', onSubmit: async (v) => { if (r.catalogo_item_id) {
        v.catalogo_item_id = r.catalogo_item_id;
        v.version = r.version;
    } await apiCall('catalogs.save', v); closeModal(); toast('Catálogo actualizado.', 'success'); loadCatalogGroupUI(); } }); }
async function openPlanForm(r = {}) {
    const services = await getServices();
    let usage = null;
    if (r.plan_id) {
        try { const u = await apiRead('benefits.planUsage.get',{plan_id:r.plan_id}); usage=(u.items||[])[0]||null; } catch(ignore) {}
    }
    const values = Object.assign({ estado:'ACTIVO', visible_publico:true, controla_usos:!!usage, servicio_incluido_id:usage?usage.servicio_id:'', cantidad_incluida:usage?usage.cantidad_incluida:'' }, r);
    openFormModal({ title:r.plan_id?'Editar plan':'Nuevo plan / beneficio', values, fields:[
      {name:'codigo',label:'Código',required:true}, {name:'nombre',label:'Nombre',required:true},
      {name:'precio',label:'Precio',type:'number',min:0,required:true}, {name:'duracion_dias',label:'Duración días',type:'number',min:1,required:true},
      {name:'periodicidad',label:'Periodicidad',type:'select',options:['MENSUAL','BIMESTRAL','TRIMESTRAL','ANUAL']},
      {name:'descuento_general_pct',label:'Descuento general %',type:'number',min:0,max:100},
      {name:'controla_usos',label:'Es membresía / paquete con usos incluidos',type:'checkbox',span:2},
      {name:'servicio_incluido_id',label:'Servicio incluido',type:'select',options:optionList(services.filter(s=>s.estado==='ACTIVO'&&s.tipo!=='ADICIONAL'),'servicio_id',s=>s.nombre)},
      {name:'cantidad_incluida',label:'Usos incluidos por vigencia',type:'number',min:1},
      {name:'visible_publico',label:'Visible público',type:'checkbox'}, {name:'descripcion',label:'Descripción',type:'textarea',span:2}
    ], submitLabel:'Guardar plan', onSubmit:async v=>{
      const controls=!!v.controla_usos; const serviceId=v.servicio_incluido_id; const qty=Number(v.cantidad_incluida||0);
      if(controls && (!serviceId || !(qty>0))){toast('Para una membresía selecciona el servicio y la cantidad de usos.','error');return;}
      delete v.controla_usos; delete v.servicio_incluido_id; delete v.cantidad_incluida;
      if(r.plan_id){v.plan_id=r.plan_id;v.version=r.version;}
      const saved=await apiCall('membershipPlans.save',v);
      let planId=r.plan_id || (saved && (saved.plan_id || (saved.plan&&saved.plan.plan_id)));
      if(!planId){const all=await apiRead('membershipPlans.list',{page:1,pageSize:200}); const found=rowsOf(all).find(x=>x.codigo===v.codigo); planId=found&&found.plan_id;}
      if(controls){await apiCall('benefits.planUsage.save',{plan_id:planId,servicio_id:serviceId,cantidad_incluida:qty});}
      else if(r.plan_id){await apiCall('benefits.planUsage.disable',{plan_id:planId});}
      closeModal(); toast('Plan guardado.','success'); if(GMSUI.route==='membresias')navigate('membresias',{},false);else loadSettingsTab('planes');
    }});
}
async function openUserForm(r = {}) { const roles = (GMSUI.cache.roles && GMSUI.cache.roles.data) || await apiRead('roles.list', {}); const fields = [{ name: 'username', label: 'Usuario', required: !r.usuario_id }, { name: 'nombre_mostrar', label: 'Nombre a mostrar', required: true }, { name: 'email', label: 'Correo', type: 'email' }, { name: 'rol_id', label: 'Rol', type: 'select', required: true, options: optionList(roles, 'rol_id', x => x.nombre || x.codigo) }, { name: 'estado', label: 'Estado', type: 'select', options: ['ACTIVO', 'BLOQUEADO', 'INACTIVO'] }]; if (!r.usuario_id)
    fields.push({ name: 'password', label: 'Contraseña temporal', type: 'password', required: true, span: 2 }); openFormModal({ title: r.usuario_id ? 'Editar usuario' : 'Nuevo usuario', values: Object.assign({ estado: 'ACTIVO' }, r), fields, submitLabel: 'Guardar usuario', onSubmit: async (v) => { if (r.usuario_id) {
        delete v.username;
        v.usuario_id = r.usuario_id;
        await apiCall('users.update', v);
    }
    else
        await apiCall('users.create', v, { requestId: requestId('USR') }); closeModal(); toast('Usuario guardado.', 'success'); loadSettingsTab('accesos'); } }); }
async function createBackupUI() { if (!await confirmDialog({ message: 'Se generará una copia de seguridad del archivo de datos.', confirmLabel: 'Generar respaldo' }))
    return; await apiCall('admin.backup', { tipo: 'MANUAL' }, { requestId: requestId('BACKUP') }); toast('Respaldo generado.', 'success'); }
/* =========================================================
 * ENTREGA
 * ======================================================= */
async function quickDeliverUI(orderId) {
    const workspace = await apiRead('orders.getWorkspace', { orden_id: orderId }, { ttlMs: 8000 });
    const clientName = (workspace.cliente && workspace.cliente.nombre_completo) || 'Cliente';
    const ok = await confirmDialog({
        title: 'Entregar motocicleta',
        message: `¿Confirmas que ${clientName} recibe la motocicleta a conformidad?`,
        confirmLabel: 'Entregar moto'
    });
    if (!ok) return;

    await apiCall('delivery.create', {
        orden_id: orderId,
        entregado_a: clientName,
        recibido_conforme: true,
        observaciones: ''
    }, { requestId: requestId('QDEL') });

    closeModal();
    toast('Motocicleta entregada. Ciclo completado.', 'success');
    navigate('proceso', {}, false);
}

function openDeliveryModal(orderId) { openFormModal({ title: 'Registrar entrega', fields: [{ name: 'entregado_a', label: 'Persona que recibe', required: true, span: 2 }, { name: 'documento_entrega', label: 'Documento' }, { name: 'recibido_conforme', label: 'Recibido a conformidad', type: 'checkbox' }, { name: 'autorizar_credito', label: 'Autorizar entrega con crédito si existe CxC', type: 'checkbox' }, { name: 'observaciones', label: 'Observaciones', type: 'textarea', span: 2 }], submitLabel: 'Entregar motocicleta', onSubmit: async (v) => { v.orden_id = orderId; await apiCall('delivery.create', v, { requestId: requestId('DEL') }); closeModal(); toast('Motocicleta entregada correctamente.', 'success'); navigate('ordenes', {}, false); } }); }
/* =========================================================
 * ANÁLISIS GERENCIAL POR FECHAS
 * ======================================================= */
function analyticsDeltaHtml_(value, inverse = false) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
        return '<span class="row-secondary">Sin base comparable</span>';
    }
    const n = Number(value);
    const good = inverse ? n <= 0 : n >= 0;
    return `<span class="delta ${good ? 'up' : 'down'}">${n >= 0 ? '▲' : '▼'} ${formatNumber(Math.abs(n), 1)}%</span>`;
}

function analyticsPresetOptions_(selected) {
    const rows = [
        ['TODAY', 'Hoy'],
        ['YESTERDAY', 'Ayer'],
        ['THIS_WEEK', 'Esta semana'],
        ['LAST_WEEK', 'Semana anterior'],
        ['THIS_MONTH', 'Mes actual'],
        ['LAST_MONTH', 'Mes anterior'],
        ['MONTH', 'Elegir mes'],
        ['THIS_YEAR', 'Año actual'],
        ['CUSTOM', 'Rango personalizado']
    ];
    return rows.map(([value, label]) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${label}</option>`).join('');
}

function applyAnalyticsFilters() {
    const preset = qs('#analytics-preset').value;
    const params = { preset };
    if (preset === 'MONTH') {
        params.month = qs('#analytics-month').value;
        if (!params.month) {
            toast('Selecciona el mes que deseas analizar.', 'error');
            return;
        }
    }
    if (preset === 'CUSTOM') {
        params.desde = qs('#analytics-from').value;
        params.hasta = qs('#analytics-to').value;
        if (!params.desde || !params.hasta) {
            toast('Selecciona fecha inicial y final.', 'error');
            return;
        }
    }
    return navigate('analytics', params, false);
}

function toggleAnalyticsPeriodFields() {
    const preset = qs('#analytics-preset') ? qs('#analytics-preset').value : '';
    const custom = qs('#analytics-custom-range');
    const month = qs('#analytics-month-range');
    if (custom) custom.classList.toggle('is-hidden', preset !== 'CUSTOM');
    if (month) month.classList.toggle('is-hidden', preset !== 'MONTH');
}

GMSViews.analytics = async function (params = {}) {
    const preset = params.preset || GMSUI.routeParams.preset || 'THIS_MONTH';
    const today = toInputDate(new Date());
    const currentMonth = today.slice(0, 7);
    const monthStart = `${currentMonth}-01`;
    const desde = params.desde || GMSUI.routeParams.desde || monthStart;
    const hasta = params.hasta || GMSUI.routeParams.hasta || today;
    const month = params.month || GMSUI.routeParams.month || currentMonth;
    GMSUI.routeParams = { preset, desde, hasta, month };

    const payload = { preset };
    if (preset === 'MONTH') payload.month = month;
    if (preset === 'CUSTOM') {
        payload.desde = desde;
        payload.hasta = hasta;
    }
    const data = await apiRead('analytics.get', payload, { ttlMs: 60000 });
    const s = data.summary || {};
    const c = data.comparisons || {};
    const period = data.period || {};
    const compare = data.comparisonPeriod || {};
    const charts = data.charts || {};

    const kpis = [
        ['Ventas netas', formatMoney(s.ventas_netas), c.ventas_pct, false],
        ['Cobrado realmente', formatMoney(s.cobros_recibidos), c.cobros_pct, false],
        ['CxC pendiente actual', formatMoney(s.cxc_pendiente_actual), null, true],
        ['Gastos del período', formatMoney(s.gastos), c.gastos_pct, true],
        ['Compras de inventario', formatMoney(s.compras), c.compras_pct, true],
        ['Costo consumido', formatMoney(s.costo_productos_consumidos), null, true],
        ['Resultado operativo estimado', formatMoney(s.resultado_operacional_estimado), c.resultado_pct, false],
        ['Flujo de caja real', formatMoney(s.flujo_caja_real), null, false],
        ['Saldo disponible', formatMoney(s.saldo_final_periodo), null, false],
        ['Ticket promedio', formatMoney(s.ticket_promedio), c.ticket_pct, false],
        ['Motos atendidas', formatNumber(s.motos_atendidas ?? s.motos_entregadas), c.motos_pct, false],
        ['Servicios realizados', formatNumber(s.servicios_realizados), c.servicios_pct, false]
    ];

    setPageContent(`${pageHeader(
        'Análisis gerencial',
        'Selecciona un mes o período y entiende cuánto vendiste, cobraste, gastaste, invertiste, consumiste y cuánto dinero queda disponible.',
        `<button class="btn" onclick="return GMSBusy.run(this,event,()=>(navigate('dashboard')))">Volver al dashboard</button>`
    )}

    <section class="card analytics-filter-card">
      <div class="analytics-filter-grid">
        <label class="field"><span>Período</span><select id="analytics-preset">${analyticsPresetOptions_(preset)}</select></label>
        <div id="analytics-month-range" class="analytics-custom-range ${preset === 'MONTH' ? '' : 'is-hidden'}">
          <label class="field"><span>Mes a analizar</span><input id="analytics-month" type="month" value="${escapeHtml(month)}"></label>
        </div>
        <div id="analytics-custom-range" class="analytics-custom-range ${preset === 'CUSTOM' ? '' : 'is-hidden'}">
          <label class="field"><span>Desde</span><input id="analytics-from" type="date" value="${escapeHtml(desde)}"></label>
          <label class="field"><span>Hasta</span><input id="analytics-to" type="date" value="${escapeHtml(hasta)}"></label>
        </div>
        <button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(applyAnalyticsFilters()))">Actualizar análisis</button>
      </div>
      <div class="analytics-period-note">
        <strong>${escapeHtml(period.label || '')}</strong>
        <span>${formatDate(period.desde)} – ${formatDate(period.hasta)} · ${formatNumber(period.dias)} día(s)</span>
        <span>Comparación: ${escapeHtml(compare.label || '')} · ${formatDate(compare.desde)} – ${formatDate(compare.hasta)}</span>
      </div>
    </section>

    <section class="kpi-grid analytics-kpis" style="margin-top:16px">
      ${kpis.map(([label, value, delta, inverse]) => `<article class="card kpi-card">
        <div class="kpi-label">${escapeHtml(label)}</div>
        <div class="kpi-value">${escapeHtml(value)}</div>
        <div class="kpi-meta">${delta === null ? '<span>Período seleccionado</span>' : `${analyticsDeltaHtml_(delta, inverse)}<span>vs período anterior</span>`}</div>
      </article>`).join('')}
    </section>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card">
        <div class="card-head"><div><h3>Estado operativo del período</h3><p>Rentabilidad estimada sin duplicar el costo de las compras de inventario.</p></div></div>
        <div class="card-body info-list">
          <div class="info-row"><span>Ventas netas</span><strong>${formatMoney(s.ventas_netas)}</strong></div>
          <div class="info-row"><span>− Costo de productos realmente consumidos</span><strong>${formatMoney(s.costo_productos_consumidos)}</strong></div>
          <div class="info-row"><span>= Margen bruto estimado</span><strong>${formatMoney(s.margen_bruto_estimado)}</strong></div>
          <div class="info-row"><span>− Gastos operativos</span><strong>${formatMoney(s.gastos)}</strong></div>
          <div class="info-row"><span>= Resultado operativo estimado</span><strong>${formatMoney(s.resultado_operacional_estimado)}</strong></div>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>Flujo real de dinero</h3><p>Lo que efectivamente entró y salió de tus cuentas.</p></div></div>
        <div class="card-body info-list">
          <div class="info-row"><span>Cobros recibidos</span><strong>${formatMoney(s.cobros_recibidos)}</strong></div>
          <div class="info-row"><span>− Gastos pagados</span><strong>${formatMoney(s.gastos)}</strong></div>
          <div class="info-row"><span>− Compras de inventario pagadas</span><strong>${formatMoney(s.compras)}</strong></div>
          <div class="info-row"><span>= Flujo de caja del período</span><strong>${formatMoney(s.flujo_caja_real)}</strong></div>
          <div class="info-row"><span>Saldo disponible al inicio</span><strong>${formatMoney(s.saldo_inicio_periodo)}</strong></div>
          <div class="info-row"><span>Saldo disponible al cierre</span><strong>${formatMoney(s.saldo_final_periodo)}</strong></div>
        </div>
      </section>
    </div>

    <section class="card" style="margin-top:16px">
      <div class="card-head"><div><h3>Dinero por cuenta</h3><p>Efectivo, Nequi, Daviplata, banco y demás cuentas configuradas.</p></div><button class="btn btn-sm" onclick="navigate('configuracion');setTimeout(()=>{const b=qsa('[data-settings-tab]').find(x=>x.dataset.settingsTab==='dinero');if(b)b.click();},150)">Configurar saldos base</button></div>
      <div class="card-body">${renderTable([
          { label: 'Cuenta', key: 'nombre' },
          { label: 'Saldo inicial', key: 'saldo_inicio_periodo', render: v => formatMoney(v) },
          { label: 'Entradas', key: 'ingresos_periodo', render: v => formatMoney(v) },
          { label: 'Salidas', key: 'egresos_periodo', render: v => formatMoney(v) },
          { label: 'Movimiento neto', key: 'movimiento_neto_periodo', render: v => formatMoney(v) },
          { label: 'Saldo final', key: 'saldo_final_periodo', render: v => `<strong>${formatMoney(v)}</strong>` }
      ], charts.cuentas || [], { emptyTitle: 'Configura tus cuentas de dinero para ver los saldos' })}</div>
    </section>

    ${data.projection ? `<section class="card analytics-projection" style="margin-top:16px">
      <div><span class="eyebrow">PROYECCIÓN SIMPLE DEL MES</span><strong>${formatMoney(data.projection.venta_proyectada_mes)}</strong><small>Promedio diario actual ${formatMoney(data.projection.promedio_diario)} · ${data.projection.dias_transcurridos}/${data.projection.dias_mes} días</small></div>
      <p>Es una proyección lineal basada únicamente en el promedio de ventas registrado hasta hoy.</p>
    </section>` : ''}

    <section class="card" style="margin-top:16px">
      <div class="card-head"><div><h3>Histórico financiero — últimos 12 meses</h3><p>Compara ventas, cobros, gastos, compras y resultado mes a mes.</p></div></div>
      <div class="card-body">${renderTable([
          { label: 'Mes', key: 'mes' },
          { label: 'Ventas', key: 'ventas', render: v => formatMoney(v) },
          { label: 'Cobros', key: 'cobros', render: v => formatMoney(v) },
          { label: 'Gastos', key: 'gastos', render: v => formatMoney(v) },
          { label: 'Compras', key: 'compras', render: v => formatMoney(v) },
          { label: 'Costo consumido', key: 'costo_consumido', render: v => formatMoney(v) },
          { label: 'Resultado', key: 'resultado', render: v => formatMoney(v) },
          { label: 'Flujo caja', key: 'flujo', render: v => formatMoney(v) }
      ], charts.meses_12 || [], { emptyTitle: 'Aún no hay histórico suficiente' })}</div>
    </section>

    <div class="dashboard-grid analytics-main-grid">
      <section class="card"><div class="card-head"><div><h3>Evolución de ventas</h3><p>Según el período seleccionado</p></div></div><div class="card-body chart-box"><canvas id="analytics-sales-chart" class="chart-canvas"></canvas></div></section>
      <section class="card"><div class="card-head"><div><h3>Ventas mensuales</h3><p>Últimos 12 meses</p></div></div><div class="card-body chart-box"><canvas id="analytics-months-chart" class="chart-canvas"></canvas></div></section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card"><div class="card-head"><div><h3>Gastos por categoría</h3><p>${formatMoney(s.gastos)} registrados</p></div></div><div class="card-body">${renderTable([
          { label: 'Categoría', key: 'categoria' },
          { label: 'Total', key: 'total', render: v => formatMoney(v) },
          { label: 'Participación', key: 'participacion_pct', render: v => `${formatNumber(v,1)}%` }
      ], charts.gastos || [], { emptyTitle: 'Sin gastos en el período' })}<div class="chart-box"><canvas id="analytics-expenses-chart" class="chart-canvas"></canvas></div></div></section>
      <section class="card"><div class="card-head"><div><h3>Cobros por medio</h3><p>Cuánto ingresó por cada método de pago.</p></div></div><div class="card-body">${renderTable([
          { label: 'Medio', key: 'metodo' },
          { label: 'Cobrado', key: 'total', render: v => formatMoney(v) }
      ], charts.pagos || [], { emptyTitle: 'Sin cobros en el período' })}<div class="chart-box"><canvas id="analytics-payments-chart" class="chart-canvas"></canvas></div></div></section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card"><div class="card-head"><div><h3>Servicios más utilizados</h3><p>Cantidad realizada y facturación.</p></div></div><div class="card-body">${renderTable([
          { label: 'Servicio', key: 'servicio' },
          { label: 'Cantidad', key: 'cantidad', render: v => formatNumber(v) },
          { label: 'Ventas', key: 'ventas', render: v => formatMoney(v) },
          { label: 'Costo productos', key: 'costo_productos_estimado', render: v => formatMoney(v) },
          { label: 'Margen estimado', key: 'margen_contribucion_estimado', render: v => formatMoney(v) }
      ], (charts.servicios || []).slice(0,20), { emptyTitle: 'Sin servicios facturados' })}<div class="chart-box"><canvas id="analytics-services-chart" class="chart-canvas"></canvas></div></div></section>
      <section class="card"><div class="card-head"><div><h3>Consumo de productos</h3><p>Basado en conteos físicos, no en descuentos manuales por moto.</p></div></div><div class="card-body">${renderTable([
          { label: 'Producto', key: 'producto' },
          { label: 'Consumido', key: 'consumo', render: (v,r) => `${formatNumber(v,3)} ${escapeHtml(r.unidad || '')}` },
          { label: 'Costo consumido', key: 'costo_consumo', render: v => formatMoney(v) },
          { label: 'Ventas asociadas', key: 'ventas_asociadas', render: v => formatMoney(v) }
      ], (charts.productos || []).slice(0,20), { emptyTitle: 'Sin conteos físicos en el período' })}<div class="chart-box"><canvas id="analytics-products-chart" class="chart-canvas"></canvas></div></div></section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card"><div class="card-head"><div><h3>Clientes con mayor facturación</h3><p>Clientes del período seleccionado.</p></div></div><div class="card-body">${renderTable([
          { label: 'Cliente', key: 'cliente' },
          { label: 'Ventas', key: 'ventas', render: v => formatMoney(v) },
          { label: 'Visitas / tickets', key: 'tickets', render: v => formatNumber(v) },
          { label: 'Ticket promedio', key: 'ticket_promedio', render: v => formatMoney(v) }
      ], data.topCustomers || [], { emptyTitle: 'Sin clientes facturados en el período' })}</div></section>
      <section class="card"><div class="card-head"><div><h3>Clientes y cartera</h3><p>Recurrencia y dinero pendiente por cobrar.</p></div></div><div class="card-body"><div class="analytics-customer-split"><div><span>Nuevos</span><strong>${formatNumber(s.clientes_nuevos)}</strong></div><div><span>Recurrentes</span><strong>${formatNumber(s.clientes_recurrentes)}</strong></div><div><span>Tasa de retorno</span><strong>${formatNumber(s.tasa_retorno,1)}%</strong></div></div><div class="info-list" style="margin-top:18px"><div class="info-row"><span>CxC generada en período</span><strong>${formatMoney(s.cxc_generada)}</strong></div><div class="info-row"><span>CxC de esas ventas aún pendiente</span><strong>${formatMoney(s.cxc_saldo_periodo)}</strong></div><div class="info-row"><span>CxC pendiente total actual</span><strong>${formatMoney(s.cxc_pendiente_actual)}</strong></div><div class="info-row"><span>Reservas</span><strong>${formatNumber(s.reservas)}</strong></div><div class="info-row"><span>No asistencias</span><strong>${formatNumber(s.no_asistencias)}</strong></div></div></div></section>
    </div>

    <div class="grid grid-2" style="margin-top:16px">
      <section class="card"><div class="card-head"><div><h3>Demanda por día</h3><p>Reservas del período.</p></div></div><div class="card-body">${renderTable([{ label: 'Día', key: 'dia' }, { label: 'Reservas', key: 'reservas', render: v => formatNumber(v) }], charts.demanda_dias || [], { emptyTitle: 'Sin reservas para analizar' })}</div></section>
      <section class="card"><div class="card-head"><div><h3>Demanda por hora</h3><p>Horarios más solicitados.</p></div></div><div class="card-body chart-box"><canvas id="analytics-hours-chart" class="chart-canvas"></canvas></div></section>
    </div>

    <section class="card" style="margin-top:16px"><div class="card-head"><div><h3>Lecturas para tomar decisiones</h3><p>Conclusiones automáticas del período.</p></div></div><div class="card-body"><div class="analytics-insights">${(data.insights || []).length ? data.insights.map(item => `<article><span>${escapeHtml(item.tipo)}</span><strong>${escapeHtml(item.titulo)}</strong><p>${escapeHtml(item.mensaje)}</p></article>`).join('') : emptyState('Todavía no hay suficientes datos para generar conclusiones')}</div></div></section>

    ${(data.stockBajo || []).length ? `<section class="card" style="margin-top:16px"><div class="card-head"><div><h3>Stock bajo actual</h3><p>Estado actual, no histórico.</p></div></div><div class="card-body">${renderTable([{ label: 'Producto', key: 'producto' }, { label: 'Stock', key: 'stock', render: (v,r) => `${formatNumber(v,3)} ${escapeHtml(r.unidad || '')}` }, { label: 'Mínimo', key: 'minimo', render: (v,r) => `${formatNumber(v,3)} ${escapeHtml(r.unidad || '')}` }], data.stockBajo, { emptyTitle: 'Sin alertas de stock' })}</div></section>` : ''}

    <div class="analytics-notes">
      <p><strong>Inventario:</strong> ${escapeHtml((data.notes || {}).inventario || '')}</p>
      <p><strong>Resultado:</strong> ${escapeHtml((data.notes || {}).resultado || '')}</p>
      <p><strong>Saldos:</strong> ${escapeHtml((data.notes || {}).saldos || '')}</p>
    </div>`);

    qs('#analytics-preset').addEventListener('change', toggleAnalyticsPeriodFields);
    requestAnimationFrame(() => {
        drawLineChart(qs('#analytics-sales-chart'), charts.ventas || [], 'periodo', 'ventas', { maxPoints: 60 });
        drawBarChart(qs('#analytics-months-chart'), charts.meses_12 || [], 'mes', 'ventas', { maxRows: 12 });
        drawBarChart(qs('#analytics-services-chart'), charts.servicios || [], 'servicio', 'cantidad', { maxRows: 10 });
        drawBarChart(qs('#analytics-products-chart'), charts.productos || [], 'producto', 'costo_consumo', { maxRows: 10 });
        drawBarChart(qs('#analytics-expenses-chart'), charts.gastos || [], 'categoria', 'total', { maxRows: 10 });
        drawBarChart(qs('#analytics-payments-chart'), charts.pagos || [], 'metodo', 'total');
        drawBarChart(qs('#analytics-hours-chart'), charts.demanda_horas || [], 'hora', 'reservas');
    });
};

async function openUserAccess(userId) {
  const data=await apiRead('users.access.get',{usuario_id:userId});
  if(data.rol && data.rol.codigo==='ADMINISTRADOR'){ toast('El Administrador tiene acceso completo.', 'info'); return; }
  const rows=(data.items||[]).map(x=>`<label class="access-row"><input type="checkbox" ${x.efectivo?'checked':''} data-user-access="${x.modulo}|${x.accion}"><span>${escapeHtml(x.nombre)}</span><small>${x.base?'Incluido por rol':'No incluido por rol'}</small></label>`).join('');
  const id=`user-access-${Date.now()}`;
  openModal({title:'Accesos de '+escapeHtml(data.usuario.nombre_mostrar||data.usuario.username),subtitle:'Activa solo lo que esta persona necesita para trabajar.',size:'lg',body:`<div id="${id}" class="access-grid">${rows}</div>`,footer:`<button class="btn" data-close-modal>Cerrar</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(saveUserAccessUI('${userId}','${id}')))">Guardar accesos</button>`});
}
async function saveUserAccessUI(userId, rootId){
  const root=qs('#'+rootId); if(!root)return;
  const items=[...root.querySelectorAll('[data-user-access]')].map(box=>{const [modulo,accion]=box.dataset.userAccess.split('|'); return {modulo,accion,permitido:box.checked};});
  await apiCall('users.access.saveAll',{usuario_id:userId,items},{requestId:requestId('UACC')});
  closeModal(); toast('Accesos actualizados. El usuario deberá iniciar sesión nuevamente.','success');
}


/* =========================================================
 * POSTVENTA R20
 * ======================================================= */
let postventaState = {page:1, search:'', estado:''};
let postventaVisibleRows = new Map();
let postventaRenderSeq=0;

GMSViews.postventa = async function(params={}) {
  const renderSeq=++postventaRenderSeq;
  postventaState = Object.assign(postventaState, params || {});
  const data = await apiRead('postventa.workspace', {
    page: postventaState.page, pageSize: 50,
    search: postventaState.search || '', estado: postventaState.estado || ''
  }, { ttlMs: 10000 });
  if(GMSUI.route!=='postventa'||renderSeq!==postventaRenderSeq)return;
  postventaVisibleRows = new Map((data.items||[]).map(r=>[r.postventa_id,r]));
  const oldSearch=qs('#postventa-search'), restoreFocus=!!oldSearch&&document.activeElement===oldSearch, cursor=oldSearch?.selectionStart;
  const s = data.stats || {};
  const actions = `
    <button class="btn" onclick="return GMSBusy.run(this,event,()=>(generatePostventaUI(false)))">Generar pendientes</button>
    ${isAdministratorUI() ? '<button class="btn" onclick="return GMSBusy.run(this,event,()=>(generatePostventaUI(true)))">Recuperar últimos 30 días</button>' : ''}
    ${isAdministratorUI() ? '<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openPostventaRulesUI()))">Reglas</button><button class="btn" onclick="return GMSBusy.run(this,event,()=>(openYCloudConfigV5()))">WhatsApp API</button><button class="btn" onclick="return GMSBusy.run(this,event,()=>(openWhatsAppInboxUI(1)))">Bandeja WhatsApp</button><button class="btn" onclick="return GMSBusy.run(this,event,()=>(openScheduledTestsV5()))">Pruebas programadas</button>' : ''}
  `;
  setPageContent(`
    ${pageHeader('Postventa · V5.5','Seguimiento, satisfacción y reactivación personalizada de clientes.',actions)}
    <section class="kpi-grid">
      ${[['Pendientes',s.pendientes],['Listos',s.listos],['Enviados',s.enviados],['Sin responder (registrados)',s.enviados],['Respondidos',s.respondidos],['Omitidos',s.omitidos]].map(x=>`<article class="card kpi-card ${x[0].startsWith('Sin responder')?'wa-kpi-red':(['Enviados','Respondidos'].includes(x[0])?'wa-kpi-green':'')}"><div class="kpi-label">${x[0]}</div><div class="kpi-value">${formatNumber(x[1]||0)}</div></article>`).join('')}
    </section>
    <section class="card card-pad" style="margin-top:16px">
      <div class="form-grid">
        <label class="field"><span>Buscar</span><input id="postventa-search" value="${escapeHtml(postventaState.search||'')}" placeholder="Cliente, teléfono, servicio, moto..."></label>
        <label class="field"><span>Estado</span><select id="postventa-status">
          <option value="">Todos</option>${['PENDIENTE','LISTO','ENVIADO','RESPONDIDO','OMITIDO','CANCELADO'].map(v=>`<option ${postventaState.estado===v?'selected':''}>${v}</option>`).join('')}
        </select></label>
      </div>
    </section>
    ${renderTable([
      {label:'Cliente',key:'cliente_nombre_snapshot',render:(v,r)=>`<div class="row-primary">${escapeHtml(v||'')}</div><div class="row-secondary">${escapeHtml(r.whatsapp_snapshot||'')}</div>`},
      {label:'Seguimiento',key:'regla_nombre',render:(v,r)=>`<div class="row-primary">${escapeHtml(v||'')}</div><div class="row-secondary">${escapeHtml(r.tipo_contexto||'')} · ${escapeHtml(r.servicio_resumen||'')}</div>`},
      {label:'Programado',key:'programada_at',render:v=>formatDate(v,true)},
      {label:'Estado',key:'estado',render:(v,r)=>postventaStatusV55(r)},
      {label:'Mensaje',key:'mensaje',render:v=>`<div style="max-width:420px;white-space:normal">${escapeHtml(/\bNaN\b/.test(v||'')?'Revisar datos de membresía y regenerar o editar el mensaje antes de enviar.':v||'')}</div>`},
      {label:'Acciones',key:'postventa_id',className:'actions-cell',render:(v,r)=>actionsHtml([
        ['PENDIENTE','LISTO'].includes(String(r.estado||'')) && r.manual_url ? `<button class="btn btn-sm btn-primary" onclick="return GMSBusy.run(this,event,()=>(openPostventaWhatsApp('${v}')))">WhatsApp</button>`:'',
        ['PENDIENTE','LISTO'].includes(String(r.estado||'')) ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(editPostventaMessageUI('${v}')))">Editar</button>`:'',
        ['PENDIENTE','LISTO'].includes(String(r.estado||'')) ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(markPostventaUI('${v}','ENVIADO')))">Enviado</button>`:'',
        r.auto_eligible ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(sendPostventaApiUI('${v}')))">Enviar API</button>`:'',
        ['PENDIENTE','LISTO','ENVIADO'].includes(String(r.estado||'')) ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(markPostventaUI('${v}','RESPONDIDO')))">Respondió</button>`:'',
        ['PENDIENTE','LISTO'].includes(String(r.estado||'')) ? `<button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(markPostventaUI('${v}','OMITIDO')))">Omitir</button>`:''
      ])}
    ], data.items || [], {emptyTitle:'No hay seguimientos de postventa'})}
    ${pagination(data,'goPostventaPage')}
  `);
  const searchLater=debounce(()=>navigate('postventa',{...postventaState},false),300);qs('#postventa-search').addEventListener('input',e=>{postventaState.search=e.target.value;postventaState.page=1;++postventaRenderSeq;searchLater();});
  qs('#postventa-status').addEventListener('change', e=>{postventaState.estado=e.target.value;postventaState.page=1;navigate('postventa',postventaState,false)});
  if(restoreFocus){const el=qs('#postventa-search');el.focus({preventScroll:true});el.setSelectionRange(cursor,cursor);}
};
function goPostventaPage(p){postventaState.page=p;navigate('postventa',postventaState,false);}
async function generatePostventaUI(includeBeforeStart=false){
  const r=await apiCall('postventa.generate',{includeBeforeStart:!!includeBeforeStart,daysBack:30},{requestId:requestId('POSTGEN')});
  toast(`Postventa actualizada: ${formatNumber(r.created||0)} seguimiento(s) nuevo(s).`,'success');
  navigate('postventa',postventaState,false);
}
async function postventaRowById_(id){
  return postventaVisibleRows.get(id);
}
async function openPostventaWhatsApp(id){
  const r=postventaVisibleRows.get(id); if(!r||!r.manual_url){toast('No hay WhatsApp válido. Actualiza la vista.','error');return;}
  window.open(r.manual_url,'_blank','noopener');
  toast('WhatsApp abierto. Marca Enviado después de enviar el mensaje.','success');
}
async function editPostventaMessageUI(id){
  const r=await postventaRowById_(id); if(!r)return;
  const formId=`postmsg-${Date.now()}`;
  openModal({title:'Editar mensaje de postventa',size:'lg',body:`<form id="${formId}"><label class="field"><span>Mensaje</span><textarea name="mensaje" rows="7" required>${escapeHtml(r.mensaje||'')}</textarea></label></form>`,footer:`<button class="btn" data-close-modal>Cancelar</button><button class="btn btn-primary" type="submit" form="${formId}">Guardar</button>`});
  qs('#'+formId).addEventListener('submit',GMSBusy.handler(async e=>{e.preventDefault();await apiCall('postventa.message.save',{postventa_id:id,mensaje:e.currentTarget.elements.mensaje.value,version:r.version},{requestId:requestId('POSTMSG')});closeModal();toast('Mensaje actualizado.','success');navigate('postventa',postventaState,false)}));
}
async function markPostventaUI(id,state){
  const r=await postventaRowById_(id); if(!r)return;
  const nota = state==='RESPONDIDO' ? (prompt('Nota de respuesta (opcional):')||'') : '';
  await apiCall('postventa.mark',{postventa_id:id,estado:state,nota,version:r.version},{requestId:requestId('POSTMARK')});
  toast('Postventa actualizada.','success');navigate('postventa',postventaState,false);
}
async function sendPostventaApiUI(id){
  if(!window.confirm('¿Enviar plantilla aprobada por Meta? Puede generar un cargo.'))return;
  await apiCall('postventa.send',{postventa_id:id},{requestId:requestId('POSTSEND')});
  toast('Mensaje aceptado por el proveedor. La entrega no está confirmada.','success');navigate('postventa',postventaState,false);
}
async function openPostventaRulesUI(){
  const d=await apiRead('postventa.rules.list',{});
  const rows=(d.items||[]).map(r=>`<article class="card card-pad" style="margin-bottom:12px"><div class="row-primary">${escapeHtml(r.nombre)}</div><div class="row-secondary">${formatNumber(r.dias_despues)} días · ${escapeHtml(r.objetivo||'')}</div><p>${escapeHtml(r.mensaje_base||'')}</p><button class="btn btn-sm" onclick="return GMSBusy.run(this,event,()=>(openPostventaRuleForm('${r.postventa_regla_id}')))">Editar</button></article>`).join('');
  openModal({title:'Reglas de postventa',size:'xl',body:`${rows||'<p>Sin reglas.</p>'}`,footer:`<button class="btn" data-close-modal>Cerrar</button><button class="btn btn-primary" onclick="return GMSBusy.run(this,event,()=>(openPostventaRuleForm('')))">+ Nueva regla</button>`});
}
async function openPostventaRuleForm(id){
  const d=await apiRead('postventa.rules.list',{}); const r=(d.items||[]).find(x=>x.postventa_regla_id===id)||{};
  let templates=[];try{templates=await v5Call('v5.test.templates');}catch(e){toast('No se pudieron consultar las plantillas: '+e.message,'error');}
  const choices=templates.filter(t=>t.status==='APPROVED'&&t.supported&&t.parameterCount===3);
  const options=(key)=>[...new Set(['',...choices.map(t=>t.name),r[key]||''])];
  closeModal();
  openFormModal({title:id?'Editar regla':'Nueva regla',subtitle:'Selecciona plantillas aprobadas de 3 parámetros. Los tipos membresía y alianza requieren su propia plantilla. Usa el mismo idioma para la regla.',values:r,fields:[
    {name:'nombre',label:'Nombre',required:true,span:2},{name:'dias_despues',label:'Días después',type:'number',min:0,required:true},
    {name:'objetivo',label:'Objetivo',type:'select',options:['SEGUIMIENTO','REACTIVACION'],required:true},
    {name:'mensaje_base',label:'Mensaje normal',type:'textarea',required:true,span:2},
    {name:'mensaje_membresia',label:'Mensaje membresía',type:'textarea',span:2},
    {name:'mensaje_alianza',label:'Mensaje alianza',type:'textarea',span:2},
    {name:'meta_template_base',label:'Plantilla normal (nombre, servicio, moto)',type:'select',options:options('meta_template_base')},
    {name:'meta_template_membresia',label:'Plantilla membresía (nombre, plan, usos)',type:'select',options:options('meta_template_membresia')},
    {name:'meta_template_alianza',label:'Plantilla alianza (nombre, alianza, servicio)',type:'select',options:options('meta_template_alianza')},
    {name:'idioma_meta',label:'Idioma aprobado',type:'select',options:[...new Set([r.idioma_meta||'es_CO',...choices.map(t=>t.language)])]},
    {name:'auto_envio',label:'Permitir envío automático',type:'checkbox'},
    {name:'activo',label:'Activa',type:'checkbox'}
  ],submitLabel:'Guardar regla',onSubmit:async v=>{if(v.auto_envio){if(!v.meta_template_base)throw Error('Selecciona la plantilla normal aprobada.');for(const name of [v.meta_template_base,v.meta_template_membresia,v.meta_template_alianza].filter(Boolean)){if(!choices.some(t=>t.name===name&&t.language===v.idioma_meta))throw Error('Plantilla no aprobada o idioma incorrecto: '+name);}}if(id){v.postventa_regla_id=id;v.version=r.version;}await apiCall('postventa.rules.save',v,{requestId:requestId('POSTRULE')});closeModal();toast('Regla guardada.','success');navigate('postventa',postventaState,false)}});
}
async function openPostventaConfigUI(){
  const c=await apiRead('postventa.config.get',{}, {force:true});
  const formId=`postcfg-${Date.now()}`;
  openModal({title:'WhatsApp Business API',subtitle:'La automatización requiere WhatsApp Cloud API y plantillas aprobadas por Meta.',size:'lg',body:`<form id="${formId}" class="form-grid">
    <label class="field span-2"><span>${c.provider==='ycloud'?'Número emisor YCloud (en .env)':'Phone Number ID'}</span><input name="phoneNumberId" ${c.provider==='ycloud'?'readonly':''} value="${escapeHtml(c.phoneNumberId||'')}"></label>
    <label class="field span-2"><span>${c.provider==='ycloud'?'API Key':'Access Token'} ${c.tokenConfigured?'(ya configurado)':''}</span><input name="accessToken" type="password" ${c.provider==='ycloud'?'disabled':''} placeholder="${c.tokenConfigured?'Dejar vacío para conservarlo':'Token de Meta'}"></label>
    <label class="field"><span>Graph API</span><input name="graphVersion" value="${escapeHtml(c.graphVersion||'v26.0')}"></label>
    <label class="field"><span>Hora diaria</span><input name="dailyHour" type="number" min="0" max="23" value="${Number(c.dailyHour||10)}"></label>
    <div class="span-2">${c.envConfigured?'El token se administra por variables de entorno. ':''}${c.sendEnabled?'Envíos reales habilitados en servidor.':'Modo prueba: envíos reales bloqueados en servidor.'}</div>
    <label class="field span-2"><span><input name="autoSend" type="checkbox" ${c.autoSend?'checked':''}> Activar envío automático diario</span></label>
  </form>`,footer:`<button class="btn" data-close-modal>Cerrar</button><button class="btn" onclick="return GMSBusy.run(this,event,()=>(testPostventaConfigUI()))">Probar conexión</button><button class="btn btn-primary" type="submit" form="${formId}">Guardar</button>`});
  qs('#'+formId).addEventListener('submit',GMSBusy.handler(async e=>{e.preventDefault();const f=e.currentTarget;await apiCall('postventa.config.save',{phoneNumberId:f.elements.phoneNumberId.value,accessToken:c.provider==='ycloud'?'':f.elements.accessToken.value,graphVersion:f.elements.graphVersion.value,dailyHour:Number(f.elements.dailyHour.value||10),autoSend:f.elements.autoSend.checked},{requestId:requestId('POSTCFG')});closeModal();toast('Configuración guardada.','success');navigate('postventa',postventaState,false)}));
}
async function testPostventaConfigUI(){
  try{const r=await apiCall('postventa.config.test',{});toast(`Conexión correcta${r.verifiedName?' · '+r.verifiedName:''}.`,'success');}
  catch(e){toast(e.message||'No fue posible conectar con Meta.','error');}
}

async function openWhatsAppInboxUI(page=1){try{const d=await apiRead('postventa.inbox.list',{page},{force:true});const states={MANUAL_PENDING:'Respuesta manual en cola',PENDING:'En cola',ATTEMPTED:'Intento registrado',ACCEPTED:'Aceptado por proveedor',REVIEW:'Revisar',EXPIRED:'Vencido',CANCELLED:'Cancelado'};const html=(d.items||[]).map(r=>`<article class="card card-pad" style="margin-bottom:10px"><strong>${escapeHtml(r.name||r.phone)}</strong> <span class="row-secondary">${escapeHtml(r.phone)}</span><div class="row-secondary">${escapeHtml(formatDate(r.received_at,true))}</div><p style="white-space:pre-wrap">${escapeHtml(r.body||'['+r.kind+']')}</p>${r.reply_state?`<div class="row-secondary">Respuesta: ${escapeHtml(states[r.reply_state]||r.reply_state)} ${escapeHtml(r.delivery||'')}</div><p>${escapeHtml(r.reply_body||'')}</p>`:''}${r.reply_error?`<p class="wa-error">${escapeHtml(r.reply_error)}</p>`:''}${d.manualEnabled&&(!r.reply_state||r.reply_state==='PENDING')?`<button class="btn btn-sm btn-primary" data-inbox-reply="${escapeHtml(r.id)}">Responder API</button> `:''}<a class="btn btn-sm" href="https://wa.me/${encodeURIComponent(r.phone)}" target="_blank" rel="noopener noreferrer">Responder en WhatsApp</a></article>`).join('');openModal({title:'Bandeja WhatsApp · V5.5',subtitle:d.enabled?'Respuesta automática habilitada':'Respuesta automática deshabilitada',size:'xl',body:`<p>Webhook: ${d.webhookConfigured?'secreto configurado':'pendiente de configurar'} · Último evento válido: ${escapeHtml(d.lastWebhook||'ninguno')}</p><p>Se muestran mensajes nuevos recibidos desde la conexión del webhook. No se importan chats anteriores.</p>${html||'<p>Sin mensajes recibidos. Configura la URL HTTPS y envía un mensaje desde otro celular al negocio.</p>'}`,footer:`<button class="btn" data-close-modal>Cerrar</button>${page>1?`<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openWhatsAppInboxUI(${page-1})))">Anterior</button>`:''}<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openWhatsAppInboxUI(${page})))">Actualizar</button>${d.hasMore?`<button class="btn" onclick="return GMSBusy.run(this,event,()=>(openWhatsAppInboxUI(${page+1})))">Siguiente</button>`:''}`});qsa('[data-inbox-reply]').forEach(b=>b.onclick=GMSBusy.handler(async()=>{const body=prompt('Respuesta de WhatsApp (un solo envío):');if(!body?.trim()||!confirm('¿Confirmar respuesta a este contacto?'))return;try{await v5Call('v5.inbox.reply',{id:b.dataset.inboxReply,body,confirm:true});toast('Respuesta en cola. Actualiza para consultar su estado.','success');await openWhatsAppInboxUI(page);}catch(e){toast(e.message,'error');}}));}catch(e){toast(e.message,'error');}}

function postventaStatusV55(r){const s=String(r.estado||'').toUpperCase(),d=String(r.meta_status||'').toLowerCase();const badge=(t,c)=>`<span class="badge badge-${c}">${escapeHtml(t)}</span>`;let main=s==='RESPONDIDO'?badge('RESPONDIDO','green'):s==='ENVIADO'?(d==='failed'||d==='expired'?badge('FALLIDO','red'):r.meta_message_id&&!['sent','delivered','read'].includes(d)?badge('ACEPTADO · SIN CONFIRMAR','yellow'):badge('ENVIADO','green')):statusBadge(s);if(s==='ENVIADO'&&(!r.meta_message_id||['sent','delivered','read'].includes(d)))main+=`<div style="margin-top:4px">${badge('SIN RESPONDER','red')}</div>`;if(d)main+=`<div class="row-secondary">${escapeHtml(({sent:'Enviado',delivered:'Entregado',read:'Leído',failed:'Fallido',expired:'Vencido',accepted:'Aceptado'})[d]||d)}</div>`;if(r.error_ultimo)main+=`<div class="wa-error">${escapeHtml(r.error_ultimo)}</div>`;return main;}
