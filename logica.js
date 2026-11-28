'use strict';
// Lógica pura del cierre de caja: turnos, cuentas, textos y guardado.
// No toca la pantalla (eso está en app.js).

const DENOMINACIONES = [20000, 10000, 2000, 1000]; // para agregar otro billete, sumalo acá
const COLORES_BILLETE = { 20000: '#b93741', 10000: '#285aa0', 2000: '#0882a0', 1000: '#d66e14' };

const TURNOS = {
  manana: { nombre: 'Mañana', rango: '6 a 14 hs' },
  tarde: { nombre: 'Tarde', rango: '14 a 22 hs' },
  noche: { nombre: 'Noche', rango: '22 a 6 hs' },
};

const CLAVE_GUARDADO = 'cierre-caja-v1';
const MAX_HISTORIAL = 60;

// ---------- Turnos ----------

// 6 a 14 Mañana, 14 a 22 Tarde, 22 a 6 Noche
function turnoDe(fecha) {
  const h = fecha.getHours();
  if (h >= 6 && h < 14) return 'manana';
  if (h >= 14 && h < 22) return 'tarde';
  return 'noche';
}

// El turno noche termina a las 6: si son las 3 AM, el turno es el que empezó "ayer".
function fechaDelTurno(fecha) {
  const d = new Date(fecha);
  if (d.getHours() < 6) d.setDate(d.getDate() - 1);
  return ymd(d);
}

function terminoElTurno(cierre, ahora) {
  return turnoDe(ahora) !== cierre.turno || fechaDelTurno(ahora) !== cierre.fecha;
}

// ---------- Fechas ----------

const dos = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

function fechaDe(texto) {
  const [a, m, d] = texto.split('-').map(Number);
  return new Date(a, m - 1, d);
}

const ddmm = texto => { const d = fechaDe(texto); return `${dos(d.getDate())}/${dos(d.getMonth() + 1)}`; };

function diaLargo(texto) {
  const t = fechaDe(texto).toLocaleDateString('es-AR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1).replace(',', '');
}

const hora = iso => { const d = new Date(iso); return `${dos(d.getHours())}:${dos(d.getMinutes())}`; };

// ---------- Plata (en pesos enteros, como se cobra en la verdulería) ----------

const fmtNum = n => Math.round(n).toLocaleString('es-AR');
const plata = n => (n < 0 ? '-$ ' : '$ ') + fmtNum(Math.abs(n));
const suma = lista => lista.reduce((a, b) => a + b, 0);

// ---------- Cierre ----------

function nuevoCierre(ahora, cajero) {
  return {
    id: Date.now().toString(36),
    fecha: fechaDelTurno(ahora),
    turno: turnoDe(ahora),
    cajero: cajero || '',
    cajaInicial: 0,
    egresos: [],          // { tipo: 'empleado' | 'gasto', detalle, monto }
    jefa: [],             // plata que la jefa saca o pone: { tipo: 'saco' | 'puso', origen: 'caja' | 'mp', monto, nota }
    billetes: {},         // { 20000: 3, ... }
    sueltos: 0,
    registradora: null,
    mpInicial: null,      // saldo de Mercado Pago al empezar el turno
    mpFinal: null,        // saldo de Mercado Pago al terminar
  };
}

/**
 * Todas las cuentas del cierre.
 * El efectivo no se anota venta por venta: sale de contar la caja.
 *   ventas en efectivo = plata contada + pagos y gastos + lo que sacó la jefa de la caja − lo que puso − caja inicial
 * MP sale de los saldos de la cuenta, corregido por lo que movió la jefa en MP:
 *   ventas por MP = saldo final − saldo inicial + lo que sacó la jefa − lo que puso
 */
function calcular(c) {
  // Cuánto cambió el saldo de MP en el turno = saldo al terminar − saldo al empezar.
  const hayInicial = c.mpInicial !== null && c.mpInicial !== undefined;
  const hayFinal = c.mpFinal !== null && c.mpFinal !== undefined;
  let saldoMP = hayInicial && hayFinal ? c.mpFinal - c.mpInicial : null;
  // Cierres viejos (de antes de este cambio) tenían la lista de transferencias.
  if (saldoMP === null && Array.isArray(c.transferencias) && c.transferencias.length > 0) {
    saldoMP = suma(c.transferencias.map(t => t.monto));
  }
  const pagos = suma(c.egresos.filter(e => e.tipo === 'empleado').map(e => e.monto));
  const gastos = suma(c.egresos.filter(e => e.tipo === 'gasto').map(e => e.monto));
  const egresos = pagos + gastos;
  const movJefa = Array.isArray(c.jefa) ? c.jefa : [];
  // Los movimientos viejos no tenían "origen": eran todos de MP.
  const jefa = (tipo, origen) => suma(movJefa.filter(m => m.tipo === tipo && (m.origen || 'mp') === origen).map(m => m.monto));
  const jefaSacoMP = jefa('saco', 'mp'), jefaPusoMP = jefa('puso', 'mp');
  const jefaSacoCaja = jefa('saco', 'caja'), jefaPusoCaja = jefa('puso', 'caja');
  const jefaSaco = jefaSacoMP + jefaSacoCaja, jefaPuso = jefaPusoMP + jefaPusoCaja;
  const totalMP = saldoMP === null ? null : saldoMP + jefaSacoMP - jefaPusoMP;

  const hayConteo = DENOMINACIONES.some(v => (c.billetes[v] || 0) > 0) || c.sueltos > 0;
  const contado = hayConteo
    ? suma(DENOMINACIONES.map(v => v * (c.billetes[v] || 0))) + c.sueltos
    : null;
  const efectivo = contado === null ? null : contado + egresos + jefaSacoCaja - jefaPusoCaja - c.cajaInicial;
  // Total en caja = billetes contados + lo que subió el saldo de MP (la plata que hay de verdad).
  const enCaja = contado === null || saldoMP === null ? null : contado + saldoMP;
  const total = efectivo === null || totalMP === null ? null : efectivo + totalMP;
  // Negativo = falta plata; positivo = sobra.
  const diferencia = total !== null && c.registradora !== null ? total - c.registradora : null;

  return { hayInicial, hayFinal, saldoMP, totalMP, pagos, gastos, egresos, jefaSaco, jefaPuso, jefaSacoMP, jefaPusoMP, jefaSacoCaja, jefaPusoCaja, enCaja, hayConteo, contado, efectivo, total, diferencia };
}

function estaVacio(c) {
  return c.egresos.length === 0 && !(c.jefa && c.jefa.length) && !calcular(c).hayConteo && c.registradora === null
    && (c.mpInicial === null || c.mpInicial === undefined) && (c.mpFinal === null || c.mpFinal === undefined);
}

function textoDiferencia(k) {
  if (k.diferencia === null) return null;
  if (k.diferencia === 0) return 'Coincide con la registradora';
  return k.diferencia < 0
    ? `Faltan ${plata(-k.diferencia)} según la registradora`
    : `Sobran ${plata(k.diferencia)} según la registradora`;
}

/** "Sacó de la caja", "Puso en MP"... */
function textoMovJefa(m) {
  const caja = m.origen === 'caja';
  return m.tipo === 'saco' ? `Sacó de ${caja ? 'la caja' : 'MP'}` : `Puso en ${caja ? 'la caja' : 'MP'}`;
}

/** Qué falta cargar para tener el total (o null si está todo). */
function queFalta(k) {
  const falta = [];
  if (k.efectivo === null) falta.push('contar la caja');
  if (k.totalMP === null) falta.push(k.hayInicial ? 'el saldo de MP al terminar' : 'el saldo de MP al empezar');
  return falta.length ? 'Falta ' + falta.join(' y ') : null;
}

const textoMP = k => k.totalMP === null ? 'falta el saldo' : plata(k.totalMP);
const textoSaldoMP = k => k.saldoMP === null ? 'falta el saldo' : plata(k.saldoMP);

/** Texto corto que acompaña la imagen. */
function mensajeCorto(c, k, cajero) {
  const lineas = [];
  lineas.push(`🧾 *Cierre turno ${TURNOS[c.turno].nombre} ${ddmm(c.fecha)}*${cajero ? ` (${cajero})` : ''}`);
  if (k.total !== null) lineas.push(`💰 *Total vendido: ${plata(k.total)}*`);
  else lineas.push(`⚠️ ${queFalta(k)}`);
  lineas.push(`📲 MP: ${textoMP(k)}  ·  💵 Efectivo: ${k.efectivo === null ? 'sin contar' : plata(k.efectivo)}`);
  const dif = textoDiferencia(k);
  if (dif) lineas.push(`${k.diferencia === 0 ? '✅' : '⚠️'} ${dif}`);
  if (k.jefaSacoCaja) lineas.push(`👛 La jefa sacó de la caja: ${plata(k.jefaSacoCaja)}`);
  if (k.jefaPusoCaja) lineas.push(`👛 La jefa puso en la caja: ${plata(k.jefaPusoCaja)}`);
  if (k.jefaSacoMP) lineas.push(`👛 La jefa sacó de MP: ${plata(k.jefaSacoMP)}`);
  if (k.jefaPusoMP) lineas.push(`👛 La jefa puso en MP: ${plata(k.jefaPusoMP)}`);
  if (k.enCaja !== null) lineas.push(`🏦 En caja (efectivo + MP): ${plata(k.enCaja)}`);
  else if (k.contado !== null) lineas.push(`🏦 Efectivo en caja: ${plata(k.contado)}`);
  return lineas.join('\n');
}

// ---------- Teléfono (solo para el plan B sin "Compartir") ----------

// Devuelve 549 + área + número (13 dígitos) o null si está incompleto.
function normalizarTelefono(texto) {
  let d = String(texto || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = '549' + d;
  else if (d.length === 12 && d.startsWith('54')) d = '549' + d.slice(2);
  return d.length === 13 && d.startsWith('549') ? d : null;
}

// ---------- Guardado en el celular ----------

function cargarEstado() {
  let e = null;
  try { e = JSON.parse(localStorage.getItem(CLAVE_GUARDADO)); } catch (err) { e = null; }
  if (!e || typeof e !== 'object') e = {};
  e.config = Object.assign({ cajero: '', numeroJefa: '', empleados: [], conceptos: [] }, e.config);
  e.historial = Array.isArray(e.historial) ? e.historial : [];
  if (!e.actual) e.actual = nuevoCierre(new Date(), e.config.cajero);
  return e;
}

function guardarEstado(estado) {
  try {
    localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(estado));
    return true;
  } catch (err) {
    return false;
  }
}
