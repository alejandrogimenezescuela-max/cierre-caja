'use strict';
// Pantalla de la app: conecta los botones y campos con la lógica (logica.js).

const $ = id => document.getElementById(id);

let estado = cargarEstado();
let tabActual = 'tab-mp';
let tipoEgreso = 'empleado';
let tipoJefa = 'saco';
let origenJefa = 'caja';
let versionDatos = 0;               // sube cada vez que cambia algo
let ticketVersion = -1;             // versión con la que se dibujó la imagen
let ticketArchivo = null;           // imagen lista para compartir
let preguntadoPara = null;          // para preguntar una sola vez por cambio de turno
let preguntando = false;
let eventoInstalar = null;
const filasBillete = {};

const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const cajeroDe = c => (c.cajero || estado.config.cajero || '').trim();

// ---------- Avisos ----------

let timerToast = null;
function toast(texto, ms = 2600) {
  const t = $('toast');
  t.textContent = texto;
  t.hidden = false;
  clearTimeout(timerToast);
  timerToast = setTimeout(() => { t.hidden = true; }, ms);
}

function avisoCampo(el, texto) {
  el.classList.remove('error');
  void el.offsetWidth; // reinicia la animación
  el.classList.add('error');
  setTimeout(() => el.classList.remove('error'), 700);
  if (texto) toast(texto);
}

function vibrar() {
  if (navigator.vibrate) navigator.vibrate(12);
}

/** Ventana con botones. Devuelve el "valor" del botón tocado. */
function preguntar(titulo, texto, botones) {
  return new Promise(resolver => {
    $('modalTitulo').textContent = titulo;
    $('modalTexto').textContent = texto;
    const cont = $('modalBotones');
    cont.innerHTML = '';
    for (const b of botones) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'btn ' + (b.clase || 'btn-sec');
      el.textContent = b.texto;
      el.onclick = () => { $('modal').hidden = true; resolver(b.valor); };
      cont.appendChild(el);
    }
    $('modal').hidden = false;
  });
}

const confirmarBorrar = (titulo, texto) => preguntar(titulo, texto, [
  { texto: 'Borrar', valor: true, clase: 'btn-peligro-lleno' },
  { texto: 'Cancelar', valor: false },
]);

// ---------- Campos que solo aceptan números ----------

const leerMonto = el => { const d = el.value.replace(/\D/g, ''); return d ? parseInt(d, 10) : null; };

/** Campo de plata: solo dígitos, se muestra con puntos de miles mientras escribís. */
function campoMonto(el, alCambiar) {
  el.addEventListener('input', () => {
    const original = el.value;
    if (/[^\d.\s$]/.test(original)) avisoCampo(el, 'Acá van solo números (sin centavos)');
    const digitos = original.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 10);
    const nuevo = digitos ? fmtNum(parseInt(digitos, 10)) : '';
    if (nuevo !== original) el.value = nuevo;
    if (alCambiar) alCambiar(leerMonto(el));
  });
}

function mostrarMonto(el, valor) {
  el.value = valor ? fmtNum(valor) : '';
}

// ---------- Guardado y redibujo ----------

function cambio() {
  versionDatos++;
  if (!guardarEstado(estado)) toast('⚠ No se pudo guardar en el celular');
  renderTodo();
}

function renderTodo() {
  const c = estado.actual;
  const k = calcular(c);
  renderTurno();
  renderResumen(k);
  renderMP(k);
  renderEgresos(c, k);
  renderJefa(c, k);
  renderCaja(c, k);
  if (tabActual === 'tab-enviar') renderEnviar();
}

function renderTurno() {
  const c = estado.actual;
  const t = TURNOS[c.turno];
  $('turno').textContent = `Turno ${t.nombre} · ${t.rango} · ${ddmm(c.fecha)}`;
  $('avisoTurno').hidden = !terminoElTurno(c, new Date());
}

function renderResumen(k) {
  $('resMP').textContent = k.totalMP === null ? '—' : plata(k.totalMP);
  $('resEfectivo').textContent = k.efectivo === null ? '—' : plata(k.efectivo);
  $('resEgresos').textContent = plata(k.egresos);
  $('resTotal').textContent = k.total === null ? '—' : plata(k.total);
}

function renderMP(k) {
  const el = $('resultadoMP');
  if (k.totalMP === null) {
    el.className = 'comparacion';
    el.textContent = k.hayInicial ? 'Al terminar el turno, cargá el saldo final' : 'Cargá el saldo de MP al empezar';
    return;
  }
  const hayJefa = k.jefaSacoMP > 0 || k.jefaPusoMP > 0;
  const saldo = k.saldoMP < 0 ? `El saldo bajó ${plata(-k.saldoMP)}` : `El saldo subió ${plata(k.saldoMP)}`;
  el.className = 'comparacion ' + (k.totalMP < 0 ? 'falta' : 'ok');
  el.textContent = hayJefa
    ? `${saldo} · Vendido por MP: ${plata(k.totalMP)}`
    : (k.totalMP < 0 ? `⚠ ${saldo}` : `Entró por MP: ${plata(k.totalMP)}`);
}

function mostrarSaldo(el, valor) {
  el.value = valor === null || valor === undefined ? '' : fmtNum(valor);
}

function renderEgresos(c, k) {
  const ul = $('listaEg');
  ul.innerHTML = '';
  if (c.egresos.length === 0) ul.innerHTML = '<li class="vacio">Sin pagos ni gastos por ahora.</li>';
  c.egresos.forEach((e, i) => {
    const li = document.createElement('li');
    const etiqueta = document.createElement('span');
    etiqueta.className = 'etiqueta' + (e.tipo === 'empleado' ? ' empleado' : '');
    etiqueta.textContent = e.tipo === 'empleado' ? 'Empleado' : 'Gasto';
    const detalle = document.createElement('span');
    detalle.className = 'detalle';
    detalle.textContent = e.detalle;
    const monto = document.createElement('span');
    monto.className = 'monto';
    monto.textContent = plata(e.monto);
    const quitar = document.createElement('button');
    quitar.className = 'quitar'; quitar.type = 'button'; quitar.dataset.i = i;
    quitar.setAttribute('aria-label', 'Borrar'); quitar.textContent = '✕';
    li.append(etiqueta, detalle, monto, quitar);
    ul.appendChild(li);
  });
  $('cantEg').textContent = c.egresos.length === 0 ? '' :
    `Empleados ${plata(k.pagos)} · Gastos ${plata(k.gastos)} · Total ${plata(k.egresos)}`;
}

function renderJefa(c, k) {
  const ul = $('listaJefa');
  ul.innerHTML = '';
  const lista = c.jefa || [];
  if (lista.length === 0) ul.innerHTML = '<li class="vacio">La jefa no sacó ni puso plata.</li>';
  lista.forEach((m, i) => {
    const li = document.createElement('li');
    const etiqueta = document.createElement('span');
    etiqueta.className = 'etiqueta' + (m.tipo === 'puso' ? ' empleado' : '');
    etiqueta.textContent = textoMovJefa(m);
    const detalle = document.createElement('span');
    detalle.className = 'detalle';
    detalle.textContent = m.nota || '';
    const monto = document.createElement('span');
    monto.className = 'monto';
    monto.textContent = plata(m.monto);
    const quitar = document.createElement('button');
    quitar.className = 'quitar'; quitar.type = 'button'; quitar.dataset.i = i;
    quitar.setAttribute('aria-label', 'Borrar'); quitar.textContent = '✕';
    li.append(etiqueta, detalle, monto, quitar);
    ul.appendChild(li);
  });
  $('cantJefa').textContent = lista.length === 0 ? '' : `Sacó ${plata(k.jefaSaco)} · Puso ${plata(k.jefaPuso)}`;
}

function renderCaja(c, k) {
  for (const v of DENOMINACIONES) {
    const f = filasBillete[v];
    const n = c.billetes[v] || 0;
    f.sub.textContent = '= ' + plata(v * n);
    if (document.activeElement !== f.input) f.input.value = n ? String(n) : '';
  }
  $('totalEfectivo').textContent = plata(k.contado || 0);
  $('totalCajaMP').textContent = textoSaldoMP(k);
  $('totalCaja').textContent = k.enCaja === null ? '—' : plata(k.enCaja);

  const comp = $('comparacion');
  comp.className = 'comparacion';
  if (c.registradora === null) {
    comp.textContent = 'Cargá el total de la registradora para comparar';
  } else if (k.diferencia === null) {
    comp.textContent = 'Contá los billetes para poder comparar';
  } else if (k.diferencia === 0) {
    comp.classList.add('ok'); comp.textContent = '✓ Coincide con la registradora';
  } else if (k.diferencia < 0) {
    comp.classList.add('falta'); comp.textContent = `✗ Faltan ${plata(-k.diferencia)}`;
  } else {
    comp.classList.add('sobra'); comp.textContent = `⚠ Sobran ${plata(k.diferencia)}`;
  }
}

/** Dibuja la imagen del ticket y la deja lista para compartir. */
async function renderEnviar() {
  const c = estado.actual;
  const k = calcular(c);
  $('textoCorto').textContent = mensajeCorto(c, k, cajeroDe(c));
  $('avisoEnviar').hidden = k.hayConteo;
  if (ticketVersion === versionDatos && ticketArchivo) return;

  const version = versionDatos;
  $('btnCompartir').disabled = true;
  const { url, archivo } = await armarImagen(c);
  if (version !== versionDatos) return; // cambió algo mientras se dibujaba
  $('imgTicket').src = url;
  ticketArchivo = archivo;
  ticketVersion = version;
  $('btnCompartir').disabled = false;
}

async function armarImagen(c) {
  const canvas = Ticket.generar(c, calcular(c), cajeroDe(c));
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const archivo = new File([blob], `cierre-${c.fecha}-${c.turno}.png`, { type: 'image/png' });
  return { url: canvas.toDataURL('image/png'), archivo };
}

// ---------- Pestañas ----------

function mostrarTab(id) {
  tabActual = id;
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('activa', s.id === id));
  document.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('activa', b.dataset.tab === id));
  document.body.classList.toggle('modo-factura', id === 'tab-factura');
  window.scrollTo(0, 0);
  if (id === 'tab-enviar') renderEnviar();
  if (id === 'tab-factura' && typeof renderFactura === 'function') renderFactura();
}

// ---------- Movimientos de la jefa ----------

function elegirOrigenJefa(origen) {
  origenJefa = origen;
  $('segOrigenCaja').classList.toggle('activo', origen === 'caja');
  $('segOrigenMP').classList.toggle('activo', origen === 'mp');
}

function elegirTipoJefa(tipo) {
  tipoJefa = tipo;
  $('segSaco').classList.toggle('activo', tipo === 'saco');
  $('segPuso').classList.toggle('activo', tipo === 'puso');
}

function agregarJefa() {
  const monto = leerMonto($('inMontoJefa'));
  if (!monto) {
    avisoCampo($('inMontoJefa'), 'Falta el monto');
    $('inMontoJefa').focus();
    return;
  }
  const nota = $('inNotaJefa').value.trim();
  if (!Array.isArray(estado.actual.jefa)) estado.actual.jefa = [];
  const mov = { tipo: tipoJefa, origen: origenJefa, monto, nota };
  estado.actual.jefa.push(mov);
  $('inMontoJefa').value = '';
  $('inNotaJefa').value = '';
  $('inMontoJefa').blur();
  $('inNotaJefa').blur();
  vibrar();
  cambio();
  toast(`✓ ${textoMovJefa(mov)}: ${plata(monto)}`);
}

async function borrarJefa(i) {
  const m = (estado.actual.jefa || [])[i];
  if (!m) return;
  if (!await confirmarBorrar('¿Borrar?', `${textoMovJefa(m)}: ${plata(m.monto)}`)) return;
  estado.actual.jefa.splice(i, 1);
  cambio();
}

// ---------- Pagos y gastos ----------

function elegirTipoEgreso(tipo) {
  tipoEgreso = tipo;
  const empleado = tipo === 'empleado';
  $('segEmpleado').classList.toggle('activo', empleado);
  $('segGasto').classList.toggle('activo', !empleado);
  $('lblDetalle').textContent = empleado ? 'Nombre del empleado' : '¿En qué se gastó?';
  $('inDetalle').placeholder = empleado ? 'Ej: Juan' : 'Ej: bolsas, flete, limpieza';
  const lista = empleado ? estado.config.empleados : estado.config.conceptos;
  const dl = $('sugerencias');
  dl.innerHTML = '';
  for (const s of lista) {
    const o = document.createElement('option');
    o.value = s;
    dl.appendChild(o);
  }
}

function agregarEgreso() {
  const detalle = $('inDetalle').value.trim();
  const monto = leerMonto($('inMontoEg'));
  if (!detalle) {
    avisoCampo($('inDetalle'), tipoEgreso === 'empleado' ? 'Falta el nombre del empleado' : 'Falta decir en qué se gastó');
    $('inDetalle').focus();
    return;
  }
  if (!monto) {
    avisoCampo($('inMontoEg'), 'Falta el monto');
    $('inMontoEg').focus();
    return;
  }
  estado.actual.egresos.push({ tipo: tipoEgreso, detalle, monto });

  // Recordar para sugerirlo la próxima vez
  const lista = tipoEgreso === 'empleado' ? estado.config.empleados : estado.config.conceptos;
  if (!lista.some(x => x.toLowerCase() === detalle.toLowerCase())) lista.push(detalle);

  $('inDetalle').value = '';
  $('inMontoEg').value = '';
  $('inDetalle').blur();
  $('inMontoEg').blur();
  elegirTipoEgreso(tipoEgreso);
  vibrar();
  cambio();
  toast(`✓ ${tipoEgreso === 'empleado' ? 'Pago a' : 'Gasto:'} ${detalle} por ${plata(monto)}`);
}

async function borrarEgreso(i) {
  const e = estado.actual.egresos[i];
  if (!e) return;
  if (!await confirmarBorrar('¿Borrar?', `${e.detalle}: ${plata(e.monto)}`)) return;
  estado.actual.egresos.splice(i, 1);
  cambio();
}

// ---------- Contar la caja ----------

function armarBilletes() {
  const cont = $('billetes');
  for (const v of DENOMINACIONES) {
    const fila = document.createElement('div');
    fila.className = 'billete';
    fila.style.setProperty('--c', COLORES_BILLETE[v] || '#5a646e');
    fila.innerHTML =
      `<button type="button" class="chip" aria-label="Sumar un billete de ${plata(v)}">` +
      `<span class="valor">${plata(v)}</span><span class="sub">= $ 0</span></button>` +
      `<div class="stepper">` +
      `<button type="button" class="menos" aria-label="Sacar un billete de ${plata(v)}">−</button>` +
      `<input inputmode="numeric" autocomplete="off" placeholder="0" enterkeyhint="next" aria-label="Cantidad de billetes de ${plata(v)}">` +
      `<button type="button" class="mas" aria-label="Sumar un billete de ${plata(v)}">+</button>` +
      `</div>`;
    const input = fila.querySelector('input');
    const sumar = n => {
      const nuevo = Math.max(0, Math.min(9999, (estado.actual.billetes[v] || 0) + n));
      estado.actual.billetes[v] = nuevo;
      input.value = nuevo ? String(nuevo) : '';
      vibrar();
      cambio();
    };
    fila.querySelector('.chip').addEventListener('click', () => sumar(1));
    fila.querySelector('.mas').addEventListener('click', () => sumar(1));
    fila.querySelector('.menos').addEventListener('click', () => sumar(-1));
    input.addEventListener('input', () => {
      const original = input.value;
      if (/\D/.test(original)) avisoCampo(input, 'Poné cuántos billetes hay (solo números)');
      const d = original.replace(/\D/g, '').slice(0, 4);
      if (d !== original) input.value = d;
      estado.actual.billetes[v] = d ? parseInt(d, 10) : 0;
      cambio();
    });
    input.addEventListener('focus', () => input.select());
    filasBillete[v] = { input, sub: fila.querySelector('.sub') };
    cont.appendChild(fila);
  }
}

async function volverAContar() {
  const c = estado.actual;
  if (!calcular(c).hayConteo) return;
  if (!await confirmarBorrar('¿Volver a contar?', 'Se borran las cantidades de billetes y los sueltos.')) return;
  c.billetes = {};
  c.sueltos = 0;
  $('inSueltos').value = '';
  cambio();
}

// ---------- Turnos ----------

/**
 * Se fija si cambió el turno según la hora.
 * Si no se cargó nada, pasa al turno nuevo solo. Si hay datos, pregunta una vez.
 */
async function verificarTurno() {
  if (preguntando) return;
  const c = estado.actual;
  const ahora = new Date();
  renderTurno();
  if (!terminoElTurno(c, ahora)) return;

  if (estaVacio(c)) {
    c.turno = turnoDe(ahora);
    c.fecha = fechaDelTurno(ahora);
    cambio();
    toast(`Arrancó el turno ${TURNOS[c.turno].nombre}`);
    return;
  }

  if (preguntadoPara === c.id) return;
  preguntadoPara = c.id;
  preguntando = true;
  const empezar = await preguntar('Cambió el turno',
    `Terminó el turno ${TURNOS[c.turno].nombre} del ${ddmm(c.fecha)}. ` +
    `Ahora es turno ${TURNOS[turnoDe(ahora)].nombre}.\n\n¿Ya le mandaste el cierre a la jefa?`,
    [
      { texto: 'Sí, empezar el turno nuevo', valor: true, clase: 'btn-primario' },
      { texto: 'No, sigo con este para mandarlo', valor: false },
    ]);
  preguntando = false;
  if (empezar) terminarTurno(false);
}

async function terminarTurno(preguntarAntes) {
  if (preguntarAntes) {
    const ok = await preguntar('¿Terminar el turno?',
      'El cierre se guarda en "Cierres anteriores" (⚙) y empezás de cero.\n\nAcordate de mandarlo por WhatsApp antes.',
      [
        { texto: 'Terminar turno', valor: true, clase: 'btn-primario' },
        { texto: 'Cancelar', valor: false },
      ]);
    if (!ok) return;
  }
  const c = estado.actual;
  if (!estaVacio(c)) {
    estado.historial.unshift(Object.assign({}, c, { cajero: cajeroDe(c), cerradoEn: new Date().toISOString() }));
    estado.historial = estado.historial.slice(0, MAX_HISTORIAL);
  }
  estado.actual = nuevoCierre(new Date(), estado.config.cajero);
  cargarFormulario();
  cambio();
  mostrarTab('tab-mp');
  toast(`Turno nuevo: ${TURNOS[estado.actual.turno].nombre}`);
}

// ---------- Compartir por WhatsApp ----------

function compartirCierre(c, archivo) {
  return compartirArchivo(archivo, mensajeCorto(c, calcular(c), cajeroDe(c)), estado.config.numeroJefa);
}

/**
 * Abre el menú "Compartir" del celular con la imagen (y el texto).
 * Si el celular no puede, baja la imagen y abre WhatsApp con el texto para ese número.
 */
async function compartirArchivo(archivo, texto, telefono) {
  if (archivo && navigator.canShare && navigator.canShare({ files: [archivo] })) {
    // En iPhone, WhatsApp a veces manda solo el texto si van juntos:
    // mandamos la imagen sola y dejamos el texto copiado para pegarlo.
    const datos = esIOS ? { files: [archivo] } : { files: [archivo], text: texto };
    if (esIOS) copiar(texto, false);
    try {
      await navigator.share(datos);
      if (esIOS) toast('El texto quedó copiado: si querés, pegalo en el chat', 4000);
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // la persona cerró el menú
    }
  }

  // Plan B (computadora o celular viejo): bajar la imagen y abrir el chat con el texto.
  if (archivo) descargar(archivo);
  const numero = normalizarTelefono(telefono) || '';
  window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`, '_blank');
  toast('Se guardó la imagen: en WhatsApp adjuntala con el clip 📎', 6000);
}

function descargar(archivo) {
  const url = URL.createObjectURL(archivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = archivo.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function copiar(texto, avisar = true) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch (err) {
    const t = document.createElement('textarea');
    t.value = texto;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  if (avisar) toast('✓ Texto copiado');
}

// ---------- Ajustes e historial ----------

function abrirAjustes(bienvenida) {
  $('ajustesBienvenida').hidden = !bienvenida;
  $('inNombre').value = estado.config.cajero;
  $('inNumero').value = estado.config.numeroJefa;
  mostrarEstadoNumero();
  renderHistorial();
  $('ajustes').hidden = false;
  if (bienvenida) setTimeout(() => $('inNombre').focus(), 50);
}

function mostrarEstadoNumero() {
  const el = $('estadoNumero');
  const texto = estado.config.numeroJefa;
  if (!texto) {
    el.textContent = 'Solo se usa si tu celular no puede compartir la imagen.';
    el.style.color = '';
  } else if (normalizarTelefono(texto)) {
    el.textContent = '✓ +54 9 ' + normalizarTelefono(texto).slice(3);
    el.style.color = 'var(--efectivo)';
  } else {
    el.textContent = '✗ Número incompleto: código de área + número, sin 0 ni 15';
    el.style.color = 'var(--egreso)';
  }
}

function renderHistorial() {
  const ul = $('listaHistorial');
  ul.innerHTML = '';
  if (estado.historial.length === 0) {
    ul.innerHTML = '<li class="vacio">Cuando termines un turno, aparece acá.</li>';
    return;
  }
  estado.historial.forEach((c, i) => {
    const k = calcular(c);
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.i = i;
    const det = document.createElement('span');
    det.className = 'detalle';
    det.textContent = `${diaLargo(c.fecha).split(' ')[0]} ${ddmm(c.fecha)} · ${TURNOS[c.turno].nombre}`;
    const sub = document.createElement('small');
    sub.textContent = c.cajero || '';
    det.appendChild(sub);
    const monto = document.createElement('span');
    monto.className = 'monto';
    monto.textContent = k.total === null ? '—' : plata(k.total);
    b.append(det, monto);
    li.appendChild(b);
    ul.appendChild(li);
  });
}

// Visor: muestra una imagen ya hecha (cierre o factura anterior) para volver a mandarla.
let visor = { archivo: null, texto: '', telefono: '' };

async function abrirVisor(canvas, nombreArchivo, texto, telefono) {
  visor = { archivo: null, texto, telefono };
  $('btnCompartirVisor').disabled = true;
  $('imgVisor').src = canvas.toDataURL('image/png');
  $('visor').hidden = false;
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  visor.archivo = new File([blob], nombreArchivo, { type: 'image/png' });
  $('btnCompartirVisor').disabled = false;
}

function abrirCierreAnterior(i) {
  const c = estado.historial[i];
  if (!c) return;
  const k = calcular(c);
  abrirVisor(Ticket.generar(c, k, cajeroDe(c)), `cierre-${c.fecha}-${c.turno}.png`,
    mensajeCorto(c, k, cajeroDe(c)), estado.config.numeroJefa);
}

// ---------- Instalar en el celular ----------

function mostrarInstalar() {
  let oculto = false;
  try { oculto = localStorage.getItem('ocultar-instalar') === '1'; } catch (err) { /* nada */ }
  if (instalada || oculto) return;
  $('instalarTexto').innerHTML = esIOS
    ? '📲 <b>Instalala en tu iPhone:</b> en Safari tocá <b>Compartir</b> (el cuadrado con la flecha) y después <b>Agregar a inicio</b>.'
    : eventoInstalar
      ? '📲 <b>Instalá la app</b> para abrirla como cualquier otra, aunque no tengas internet.'
      : '📲 <b>Instalala:</b> en el menú ⋮ del navegador tocá <b>Instalar app</b> o <b>Agregar a pantalla principal</b>.';
  $('btnInstalar').hidden = !eventoInstalar;
  $('instalar').hidden = false;
}

// ---------- Arranque ----------

function cargarFormulario() {
  const c = estado.actual;
  mostrarMonto($('inCajaInicial'), c.cajaInicial);
  mostrarMonto($('inSueltos'), c.sueltos);
  mostrarMonto($('inRegistradora'), c.registradora);
  mostrarSaldo($('inMPInicial'), c.mpInicial);
  mostrarSaldo($('inMPFinal'), c.mpFinal);
  for (const v of DENOMINACIONES) filasBillete[v].input.value = c.billetes[v] ? String(c.billetes[v]) : '';
}

function conectar() {
  // Pestañas
  document.querySelectorAll('.pestanas button').forEach(b => b.addEventListener('click', () => mostrarTab(b.dataset.tab)));

  // Mercado Pago
  campoMonto($('inMPInicial'), v => { estado.actual.mpInicial = v; cambio(); });
  campoMonto($('inMPFinal'), v => { estado.actual.mpFinal = v; cambio(); });

  // Movimientos de la jefa
  $('segSaco').addEventListener('click', () => elegirTipoJefa('saco'));
  $('segPuso').addEventListener('click', () => elegirTipoJefa('puso'));
  $('segOrigenCaja').addEventListener('click', () => elegirOrigenJefa('caja'));
  $('segOrigenMP').addEventListener('click', () => elegirOrigenJefa('mp'));
  campoMonto($('inMontoJefa'));
  $('inMontoJefa').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('inNotaJefa').focus(); } });
  $('inNotaJefa').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); agregarJefa(); } });
  $('btnAgregarJefa').addEventListener('click', agregarJefa);
  $('listaJefa').addEventListener('click', e => {
    const b = e.target.closest('.quitar');
    if (b) borrarJefa(Number(b.dataset.i));
  });

  // Pagos y gastos
  $('segEmpleado').addEventListener('click', () => elegirTipoEgreso('empleado'));
  $('segGasto').addEventListener('click', () => elegirTipoEgreso('gasto'));
  $('inDetalle').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('inMontoEg').focus(); } });
  campoMonto($('inMontoEg'));
  $('inMontoEg').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); agregarEgreso(); } });
  $('btnAgregarEg').addEventListener('click', agregarEgreso);
  $('listaEg').addEventListener('click', e => {
    const b = e.target.closest('.quitar');
    if (b) borrarEgreso(Number(b.dataset.i));
  });

  // Caja
  armarBilletes();
  campoMonto($('inCajaInicial'), v => { estado.actual.cajaInicial = v || 0; cambio(); });
  campoMonto($('inSueltos'), v => { estado.actual.sueltos = v || 0; cambio(); });
  campoMonto($('inRegistradora'), v => { estado.actual.registradora = v; cambio(); });
  $('btnRecontar').addEventListener('click', volverAContar);

  // Enviar
  $('btnCompartir').addEventListener('click', () => compartirCierre(estado.actual, ticketArchivo));
  $('btnCopiarTexto').addEventListener('click', () => copiar(mensajeCorto(estado.actual, calcular(estado.actual), cajeroDe(estado.actual))));
  $('btnGuardarImagen').addEventListener('click', () => { if (ticketArchivo) descargar(ticketArchivo); });
  $('btnIrACaja').addEventListener('click', () => mostrarTab('tab-caja'));
  $('btnTerminar').addEventListener('click', () => terminarTurno(true));
  $('btnAvisoTerminar').addEventListener('click', () => terminarTurno(true));

  // Ajustes
  $('btnAjustes').addEventListener('click', () => abrirAjustes(false));
  $('btnCerrarAjustes').addEventListener('click', () => { $('ajustes').hidden = true; });
  $('inNombre').addEventListener('input', () => {
    estado.config.cajero = $('inNombre').value.trim();
    estado.actual.cajero = estado.config.cajero;
    cambio();
  });
  $('inNombre').addEventListener('keydown', e => { if (e.key === 'Enter') $('inNombre').blur(); });
  $('inNumero').addEventListener('input', () => {
    const el = $('inNumero');
    if (/\D/.test(el.value)) avisoCampo(el, 'Solo números, sin espacios ni guiones');
    el.value = el.value.replace(/\D/g, '').slice(0, 15);
    estado.config.numeroJefa = el.value;
    mostrarEstadoNumero();
    guardarEstado(estado);
  });
  $('listaHistorial').addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (b) abrirCierreAnterior(Number(b.dataset.i));
  });
  $('btnCompartirVisor').addEventListener('click', () => compartirArchivo(visor.archivo, visor.texto, visor.telefono));
  $('btnCerrarVisor').addEventListener('click', () => { $('visor').hidden = true; });

  // Instalar
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); eventoInstalar = e; mostrarInstalar(); });
  $('btnInstalar').addEventListener('click', async () => {
    if (!eventoInstalar) return;
    eventoInstalar.prompt();
    await eventoInstalar.userChoice;
    eventoInstalar = null;
    $('instalar').hidden = true;
  });
  $('btnOcultarInstalar').addEventListener('click', () => {
    $('instalar').hidden = true;
    try { localStorage.setItem('ocultar-instalar', '1'); } catch (err) { /* nada */ }
  });

  // Turno: revisar cada 30 segundos y cada vez que se vuelve a abrir la app
  setInterval(verificarTurno, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarTurno(); });
}

function iniciar() {
  conectar();
  elegirTipoEgreso('empleado');
  cargarFormulario();
  renderTodo();
  mostrarInstalar();
  verificarTurno();
  if (!estado.config.cajero) abrirAjustes(true);

  // Pedir que el celular no borre los datos
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // Funcionar sin internet
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

iniciar();
