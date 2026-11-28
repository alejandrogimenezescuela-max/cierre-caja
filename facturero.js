'use strict';
// Facturero: pantalla para armar la factura de un cliente y mandársela por WhatsApp.
// Usa funciones de logica.js, factura.js y app.js.

let facUnidad = 'u';             // 'u' = por unidad, 'kg' = por kilo, 'g' = gramos (precio por kilo)
let facVersion = 0;              // sube cada vez que cambia la factura
let facImagenVersion = -1;
let facArchivo = null;           // imagen lista para compartir

const fac = () => estado.factura;

function negocioActual() {
  const n = estado.config.negocio || {};
  return {
    rubro: (n.rubro || '').trim() || NEGOCIO_POR_DEFECTO.rubro,
    nombre: (n.nombre || '').trim() || NEGOCIO_POR_DEFECTO.nombre,
    telefono: (n.telefono || '').trim() || NEGOCIO_POR_DEFECTO.telefono,
  };
}

function nombreArchivoFactura(f) {
  const cliente = (f.cliente || 'cliente').toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '');
  return `factura-${f.fecha}-${cliente || 'cliente'}.png`;
}

// ---------- Campos ----------

/** Cantidad: números con hasta 3 decimales (ej: 1,5 kilos). */
function campoCantidad(el, alCambiar) {
  el.addEventListener('input', () => {
    const original = el.value;
    if (/[^\d.,]/.test(original)) avisoCampo(el, 'Acá van solo números (ej: 2 o 1,5)');
    let v = original.replace(/\./g, ',').replace(/[^\d,]/g, '');
    const coma = v.indexOf(',');
    if (coma >= 0) v = v.slice(0, coma + 1) + v.slice(coma + 1).replace(/,/g, '').slice(0, 3);
    v = v.slice(0, 8);
    if (v !== original) el.value = v;
    if (alCambiar) alCambiar();
  });
}

function leerCantidad(el) {
  const n = parseFloat(el.value.replace(',', '.'));
  return isFinite(n) && n > 0 ? n : null;
}

function elegirUnidad(unidad) {
  facUnidad = unidad;
  $('facUnidadU').classList.toggle('activo', unidad === 'u');
  $('facUnidadKg').classList.toggle('activo', unidad === 'kg');
  $('facUnidadG').classList.toggle('activo', unidad === 'g');
  $('lblFacPrecio').textContent = unidad === 'u' ? 'Precio x unidad' : 'Precio x kilo';
  $('facCantidad').placeholder = unidad === 'g' ? 'Ej: 380' : '1';
  recalcularImporte();
}

// true si el importe lo calculó la app (no lo escribió la persona)
let importeAutomatico = false;

/** Importe = cantidad × precio (si no hay cantidad, cuenta 1). */
function recalcularImporte() {
  const precio = leerMonto($('facPrecio'));
  if (!precio) {
    // Si borraron el precio, también se borra el importe que habíamos calculado.
    if (importeAutomatico) { $('facImporte').value = ''; importeAutomatico = false; }
    return;
  }
  const cantidad = $('facCantidad').value.trim() ? leerCantidad($('facCantidad')) : 1;
  if (cantidad) {
    mostrarMonto($('facImporte'), Math.round(kilosOUnidades(cantidad, facUnidad) * precio));
    importeAutomatico = true;
  }
}

/** Si el producto ya se vendió antes, completa el último precio y la unidad. */
function completarProducto() {
  const p = estado.config.productos[$('facProducto').value.trim().toLowerCase()];
  if (!p) return;
  mostrarMonto($('facPrecio'), p.precio);
  // Si la última vez se vendió en gramos, el precio igual es por kilo: se deja en gramos.
  elegirUnidad(p.unidad || 'u');
}

/** Si el cliente ya compró antes, completa domicilio y WhatsApp. */
function completarCliente() {
  const c = estado.config.clientes[fac().cliente.trim().toLowerCase()];
  if (!c) return;
  if (!fac().domicilio && c.domicilio) { fac().domicilio = c.domicilio; $('facDomicilio').value = c.domicilio; }
  if (!fac().telefono && c.telefono) { fac().telefono = c.telefono; $('facTelefono').value = c.telefono; }
  cambioFactura();
}

// ---------- Productos de la factura ----------

async function agregarItem() {
  const producto = $('facProducto').value.trim();
  if (!producto) {
    avisoCampo($('facProducto'), 'Falta el producto');
    $('facProducto').focus();
    return;
  }
  const cantidad = $('facCantidad').value.trim() ? leerCantidad($('facCantidad')) : 1;
  if (!cantidad) {
    avisoCampo($('facCantidad'), 'Revisá la cantidad');
    $('facCantidad').focus();
    return;
  }
  // Más de 20 kilos casi seguro es un error: seguramente quisieron poner gramos.
  if (facUnidad === 'kg' && cantidad > 20) {
    const cant = cantidad.toLocaleString('es-AR', { maximumFractionDigits: 3 });
    const eleccion = await preguntar(`¿${cant} kilos o ${cant} gramos?`,
      `${cant} kilos es mucho. Si querías poner gramos, tocá "Son gramos".`, [
        { texto: 'Son gramos', valor: 'g', clase: 'btn-primario' },
        { texto: `Sí, ${cant} kilos`, valor: 'kg' },
        { texto: 'Cancelar', valor: null },
      ]);
    if (!eleccion) return;
    if (eleccion === 'g') { elegirUnidad('g'); importeAutomatico = true; recalcularImporte(); }
  }
  const precio = leerMonto($('facPrecio'));
  if (importeAutomatico) recalcularImporte(); // por si cambió la unidad
  let importe = leerMonto($('facImporte'));
  if (!importe && precio) importe = Math.round(kilosOUnidades(cantidad, facUnidad) * precio);
  if (!importe) {
    avisoCampo($('facPrecio'), 'Poné el precio o el importe');
    $('facPrecio').focus();
    return;
  }

  fac().items.push({ cantidad, unidad: facUnidad, producto, precio: precio || null, importe });
  if (precio) estado.config.productos[producto.toLowerCase()] = { nombre: producto, precio, unidad: facUnidad };

  for (const id of ['facCantidad', 'facProducto', 'facPrecio', 'facImporte']) $(id).value = '';
  importeAutomatico = false;
  elegirUnidad('u');
  renderSugerencias();
  vibrar();
  cambioFactura();
  toast(`✓ ${producto}: ${plata(importe)}`);
  $('facCantidad').focus();
}

async function borrarItem(i) {
  const item = fac().items[i];
  if (!item) return;
  if (!await confirmarBorrar('¿Sacar de la factura?', `${textoCantidad(item)} ${item.producto}: ${plata(item.importe)}`)) return;
  fac().items.splice(i, 1);
  cambioFactura();
}

// ---------- Guardado y dibujo ----------

function cambioFactura() {
  facVersion++;
  if (!guardarEstado(estado)) toast('⚠ No se pudo guardar en el celular');
  renderFactura();
}

function renderFactura() {
  const f = fac();
  const ul = $('facItems');
  ul.innerHTML = '';
  if (f.items.length === 0) {
    ul.innerHTML = '<li class="vacio">Todavía no hay productos.<br>Cargalos arriba y tocá "Agregar a la factura".</li>';
  }
  f.items.forEach((item, i) => {
    const li = document.createElement('li');
    const cant = document.createElement('span');
    cant.className = 'cant';
    cant.textContent = textoCantidad(item);
    const det = document.createElement('span');
    det.className = 'detalle';
    det.textContent = item.producto;
    const monto = document.createElement('span');
    monto.className = 'monto';
    monto.textContent = plata(item.importe);
    const quitar = document.createElement('button');
    quitar.className = 'quitar'; quitar.type = 'button'; quitar.dataset.i = i;
    quitar.setAttribute('aria-label', 'Sacar'); quitar.textContent = '✕';
    li.append(cant, det, monto, quitar);
    ul.appendChild(li);
  });
  $('facTotal').textContent = plata(totalFactura(f));
  if (tabActual === 'tab-factura') dibujarFactura();
}

async function dibujarFactura() {
  if (facImagenVersion === facVersion && facArchivo) return;
  const version = facVersion;
  $('btnFacCompartir').disabled = true;
  const canvas = Factura.generar(fac(), negocioActual());
  $('facImagen').src = canvas.toDataURL('image/png');
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  if (version !== facVersion) return; // cambió algo mientras se dibujaba
  facArchivo = new File([blob], nombreArchivoFactura(fac()), { type: 'image/png' });
  facImagenVersion = version;
  $('btnFacCompartir').disabled = false;
}

function renderSugerencias() {
  const llenar = (id, valores) => {
    const dl = $(id);
    dl.innerHTML = '';
    for (const v of valores) {
      const o = document.createElement('option');
      o.value = v;
      dl.appendChild(o);
    }
  };
  llenar('facProductos', Object.values(estado.config.productos).map(p => p.nombre).sort());
  llenar('facClientes', Object.values(estado.config.clientes).map(c => c.nombre).sort());
}

function cargarFormularioFactura() {
  const f = fac();
  $('facFecha').value = f.fecha;
  $('facCliente').value = f.cliente;
  $('facDomicilio').value = f.domicilio;
  $('facTelefono').value = f.telefono;
}

// ---------- Historial ----------

function guardarFacturaEnHistorial(f) {
  if (f.items.length === 0) return;
  const copia = JSON.parse(JSON.stringify(f));
  const i = estado.facturas.findIndex(x => x.id === f.id);
  if (i >= 0) estado.facturas.splice(i, 1);
  estado.facturas.unshift(copia);
  estado.facturas = estado.facturas.slice(0, MAX_FACTURAS);

  const nombre = f.cliente.trim();
  if (nombre) estado.config.clientes[nombre.toLowerCase()] = { nombre, domicilio: f.domicilio, telefono: f.telefono };

  guardarEstado(estado);
  renderSugerencias();
  renderHistorialFacturas();
}

function renderHistorialFacturas() {
  const ul = $('facHistorial');
  ul.innerHTML = '';
  if (estado.facturas.length === 0) {
    ul.innerHTML = '<li class="vacio">Las facturas que mandes van a aparecer acá.</li>';
    return;
  }
  estado.facturas.forEach((f, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.i = i;
    const det = document.createElement('span');
    det.className = 'detalle';
    det.textContent = `${ddmm(f.fecha)} · ${f.cliente || 'Sin nombre'}`;
    const sub = document.createElement('small');
    sub.textContent = `${f.items.length} ${f.items.length === 1 ? 'producto' : 'productos'}`;
    det.appendChild(sub);
    const monto = document.createElement('span');
    monto.className = 'monto';
    monto.textContent = plata(totalFactura(f));
    b.append(det, monto);
    li.appendChild(b);
    ul.appendChild(li);
  });
}

function abrirFacturaAnterior(i) {
  const f = estado.facturas[i];
  if (!f) return;
  const neg = negocioActual();
  abrirVisor(Factura.generar(f, neg), nombreArchivoFactura(f), mensajeFactura(f, neg), f.telefono);
}

// ---------- Acciones ----------

function compartirFactura() {
  const f = fac();
  if (f.items.length === 0) {
    toast('Agregá al menos un producto');
    return;
  }
  compartirArchivo(facArchivo, mensajeFactura(f, negocioActual()), f.telefono);
  guardarFacturaEnHistorial(f);
}

function empezarFacturaNueva() {
  const f = fac();
  const habia = f.items.length > 0;
  if (habia) guardarFacturaEnHistorial(f);
  estado.factura = nuevaFactura();
  cargarFormularioFactura();
  for (const id of ['facCantidad', 'facProducto', 'facPrecio', 'facImporte']) $(id).value = '';
  elegirUnidad('u');
  cambioFactura();
  window.scrollTo(0, 0);
  toast(habia ? 'Factura nueva (la anterior quedó guardada abajo)' : 'Factura nueva');
}

// ---------- Arranque ----------

(function prepararFacturero() {
  if (!estado.factura) estado.factura = nuevaFactura();
  if (!Array.isArray(estado.facturas)) estado.facturas = [];
  estado.config.productos = estado.config.productos || {};
  estado.config.clientes = estado.config.clientes || {};
  estado.config.negocio = estado.config.negocio || {};

  // Datos del cliente
  $('facFecha').addEventListener('change', () => { fac().fecha = $('facFecha').value || ymd(new Date()); cambioFactura(); });
  $('facCliente').addEventListener('input', () => { fac().cliente = $('facCliente').value; cambioFactura(); });
  $('facCliente').addEventListener('change', completarCliente);
  $('facCliente').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('facDomicilio').focus(); } });
  $('facDomicilio').addEventListener('input', () => { fac().domicilio = $('facDomicilio').value; cambioFactura(); });
  $('facDomicilio').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('facCantidad').focus(); } });
  $('facTelefono').addEventListener('input', () => {
    const el = $('facTelefono');
    if (/\D/.test(el.value)) avisoCampo(el, 'Solo números, sin espacios ni guiones');
    el.value = el.value.replace(/\D/g, '').slice(0, 15);
    fac().telefono = el.value;
    cambioFactura();
  });

  // Producto
  campoCantidad($('facCantidad'), recalcularImporte);
  $('facCantidad').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('facProducto').focus(); } });
  $('facUnidadU').addEventListener('click', () => elegirUnidad('u'));
  $('facUnidadKg').addEventListener('click', () => elegirUnidad('kg'));
  $('facUnidadG').addEventListener('click', () => elegirUnidad('g'));
  $('facProducto').addEventListener('input', completarProducto);
  $('facProducto').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('facPrecio').focus(); } });
  campoMonto($('facPrecio'), recalcularImporte);
  campoMonto($('facImporte'), () => { importeAutomatico = false; });
  for (const id of ['facPrecio', 'facImporte'])
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); agregarItem(); } });
  $('btnFacAgregar').addEventListener('click', agregarItem);
  $('facItems').addEventListener('click', e => {
    const b = e.target.closest('.quitar');
    if (b) borrarItem(Number(b.dataset.i));
  });

  // Enviar
  $('btnFacCompartir').addEventListener('click', compartirFactura);
  $('btnFacCopiar').addEventListener('click', () => copiar(mensajeFactura(fac(), negocioActual())));
  $('btnFacGuardar').addEventListener('click', () => {
    if (!facArchivo) return;
    descargar(facArchivo);
    guardarFacturaEnHistorial(fac());
  });
  $('btnNuevaFactura').addEventListener('click', empezarFacturaNueva);
  $('facHistorial').addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (b) abrirFacturaAnterior(Number(b.dataset.i));
  });

  // Datos del negocio (en Ajustes)
  const neg = estado.config.negocio;
  $('negRubro').value = neg.rubro || '';
  $('negNombre').value = neg.nombre || '';
  $('negTelefono').value = neg.telefono || '';
  for (const [id, clave] of [['negRubro', 'rubro'], ['negNombre', 'nombre'], ['negTelefono', 'telefono']]) {
    $(id).addEventListener('input', () => { estado.config.negocio[clave] = $(id).value; cambioFactura(); });
  }

  cargarFormularioFactura();
  renderSugerencias();
  renderHistorialFacturas();
  elegirUnidad('u');
  renderFactura();
})();
