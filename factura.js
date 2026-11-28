'use strict';
// Facturero: datos de la factura y dibujo con el mismo formato que el talonario de papel.

const NEGOCIO_POR_DEFECTO = { rubro: 'VERDULERÍA Y FRUTERÍA', nombre: 'LA ELY', telefono: '3794-971427' };
const MAX_FACTURAS = 100;

function nuevaFactura() {
  return { id: 'f' + Date.now().toString(36), fecha: ymd(new Date()), cliente: '', domicilio: '', telefono: '', items: [] };
}

const totalFactura = f => suma(f.items.map(i => i.importe));

/** "1", "2", "4k", "1,5k" (como se escribe en el talonario). */
function textoCantidad(item) {
  const n = item.cantidad.toLocaleString('es-AR', { maximumFractionDigits: 3 });
  if (item.unidad === 'kg') return n + 'k';
  if (item.unidad === 'g') return n + 'g';
  return n;
}

/** Kilos que hay que cobrar: los gramos se pasan a kilos (el precio siempre es por kilo). */
const kilosOUnidades = (cantidad, unidad) => unidad === 'g' ? cantidad / 1000 : cantidad;

function nombreNegocio(neg) {
  const lindo = t => t.toLowerCase().replace(/(^|\s)(\S)/g, (m, esp, letra) => esp + letra.toUpperCase()).replace(/ Y /g, ' y ');
  return `${lindo(neg.rubro)} "${lindo(neg.nombre)}"`;
}

/** Texto que acompaña la imagen cuando se le manda al cliente. */
function mensajeFactura(f, neg) {
  const saludo = f.cliente ? `¡Hola ${f.cliente}!` : '¡Hola!';
  return `🧾 *${nombreNegocio(neg)}*\n` +
    `${saludo} Te paso el detalle de tu compra del ${ddmm(f.fecha)}.\n` +
    `💰 *Total: ${plata(totalFactura(f))}*\n` +
    '¡Gracias por tu compra!';
}

const Factura = (() => {
  const ANCHO = 720;
  const M = 28;
  const ESCALA = 1.5;
  const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const SERIF = 'Georgia, "Times New Roman", serif';
  const TINTA = '#1d3b9a';       // azul birome para lo que se completa
  const IMPRESO = '#27272a';     // gris oscuro de lo impreso
  const LINEA = '#52525b';
  const GRIS_FONDO = '#d4d4d8';
  const FILAS_MINIMAS = 14;

  function generar(f, neg) {
    const medir = document.createElement('canvas').getContext('2d');
    const alto = dibujar(medir, f, neg);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(ANCHO * ESCALA);
    canvas.height = Math.round(alto * ESCALA);
    const ctx = canvas.getContext('2d');
    ctx.scale(ESCALA, ESCALA);
    dibujar(ctx, f, neg);
    return canvas;
  }

  function dibujar(ctx, f, neg) {
    const fuente = (px, peso = 400, familia = SANS) => `${peso} ${px}px ${familia}`;
    const escribir = (texto, x, y, font, color, alinear = 'left') => {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = alinear;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(texto, x, y);
    };
    const ancho = (texto, font) => { ctx.font = font; return ctx.measureText(texto).width; };
    // Achica la letra hasta que el texto entre en el ancho.
    const ajustar = (texto, crearFuente, pxMax, maximo) => {
      let px = pxMax;
      while (px > 10 && ancho(texto, crearFuente(px)) > maximo) px--;
      return crearFuente(px);
    };
    const recortar = (texto, font, maximo) => {
      if (ancho(texto, font) <= maximo) return texto;
      while (texto.length > 1 && ancho(texto + '…', font) > maximo) texto = texto.slice(0, -1);
      return texto + '…';
    };
    const linea = (x1, y1, x2, y2, grosor = 2) => {
      ctx.strokeStyle = LINEA;
      ctx.lineWidth = grosor;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };

    // Papel
    ctx.fillStyle = '#fdfdf8';
    ctx.fillRect(0, 0, ANCHO, 8000);

    // ----- Encabezado gris con el nombre del negocio -----
    const hx = M, hy = M, hw = 452, hh = 196;
    ctx.fillStyle = GRIS_FONDO;
    ctx.fillRect(hx, hy, hw, hh);
    ctx.strokeStyle = LINEA;
    ctx.lineWidth = 3;
    ctx.strokeRect(hx, hy, hw, hh);
    const cx = hx + hw / 2;
    escribir(neg.rubro, cx, hy + 52, ajustar(neg.rubro, px => fuente(px, 700, SERIF), 30, hw - 30), IMPRESO, 'center');
    escribir(`“${neg.nombre}”`, cx, hy + 98, ajustar(`“${neg.nombre}”`, px => fuente(px, 700, SERIF), 26, hw - 30), IMPRESO, 'center');

    const fTel = ajustar(neg.telefono, px => fuente(px, 800), 42, hw - 90);
    const anchoTel = ancho(neg.telefono, fTel);
    const inicio = cx - (anchoTel + 52) / 2;
    iconoWhatsApp(ctx, inicio + 20, hy + 150, 19);
    escribir(neg.telefono, inicio + 52, hy + 166, fTel, IMPRESO);

    // ----- FECHA con tres casillas -----
    const fx = hx + hw + 16, fw = ANCHO - M - fx;
    escribir('FECHA', fx + fw / 2, hy + 140, fuente(30, 800), '#3f3f46', 'center');
    const by = hy + hh - 46, bh = 46, celda = fw / 3;
    const [anio, mes, dia] = f.fecha.split('-');
    [dia, mes, anio.slice(2)].forEach((valor, i) => {
      ctx.strokeStyle = LINEA;
      ctx.lineWidth = 2;
      ctx.strokeRect(fx + i * celda, by, celda, bh);
      escribir(valor, fx + i * celda + celda / 2, by + 32, fuente(26), TINTA, 'center');
    });

    // ----- Cliente y domicilio -----
    let y = hy + hh + 54;
    for (const [rotulo, valor] of [['CLIENTE:', f.cliente], ['DOMICILIO:', f.domicilio]]) {
      const fRot = fuente(19, 800);
      escribir(rotulo, M, y, fRot, '#3f3f46');
      const xValor = M + ancho(rotulo, fRot) + 12;
      if (valor) escribir(recortar(valor, fuente(25), ANCHO - M - xValor), xValor, y - 2, fuente(25), TINTA);
      linea(M, y + 10, ANCHO - M, y + 10);
      y += 52;
    }

    // ----- Tabla: cantidad | descripción | importe | (columna libre) -----
    const tabla = y - 6;
    const cols = [M, M + 58, M + 58 + 378, M + 58 + 378 + 134, ANCHO - M];
    const altoCabecera = 40, altoFila = 44;
    const filas = Math.max(f.items.length, FILAS_MINIMAS);
    const fin = tabla + altoCabecera + filas * altoFila;

    ctx.fillStyle = GRIS_FONDO;
    ctx.fillRect(cols[0], tabla, cols[4] - cols[0], altoCabecera);
    const fCab = fuente(14, 700);
    escribir('CANT.', (cols[0] + cols[1]) / 2, tabla + 26, fCab, '#71717a', 'center');
    escribir('DESCRIPCIÓN', (cols[1] + cols[2]) / 2, tabla + 26, fCab, '#71717a', 'center');
    escribir('IMPORTE', (cols[2] + cols[3]) / 2, tabla + 26, fCab, '#71717a', 'center');
    linea(cols[0], tabla + altoCabecera, cols[4], tabla + altoCabecera);

    for (let i = 0; i < filas; i++) {
      const fy = tabla + altoCabecera + i * altoFila;
      linea(cols[0], fy + altoFila, cols[4], fy + altoFila, 1.5);
      const item = f.items[i];
      if (!item) continue;
      const base = fy + 32;
      escribir(textoCantidad(item), (cols[0] + cols[1]) / 2, base, ajustar(textoCantidad(item), px => fuente(px), 23, cols[1] - cols[0] - 8), TINTA, 'center');
      escribir(recortar(item.producto, fuente(23), cols[2] - cols[1] - 20), cols[1] + 10, base, fuente(23), TINTA);
      escribir(fmtNum(item.importe), cols[3] - 10, base, ajustar(fmtNum(item.importe), px => fuente(px), 23, cols[3] - cols[2] - 16), TINTA, 'right');
    }
    for (let i = 1; i < cols.length - 1; i++) linea(cols[i], tabla, cols[i], fin);
    ctx.strokeStyle = LINEA;
    ctx.lineWidth = 3;
    ctx.strokeRect(cols[0], tabla, cols[4] - cols[0], fin - tabla);

    // ----- TOTAL -----
    y = fin + 30;
    const bw = 216, bhTotal = 64, bx = ANCHO - M - bw;
    ctx.strokeStyle = LINEA;
    ctx.lineWidth = 2.5;
    rectanguloRedondeado(ctx, bx, y, bw, bhTotal, 10);
    ctx.stroke();
    const total = plata(totalFactura(f));
    escribir(total, bx + bw / 2, y + 44, ajustar(total, px => fuente(px), 32, bw - 20), TINTA, 'center');
    escribir('TOTAL', bx - 16, y + 48, fuente(42, 800), IMPRESO, 'right');

    return y + bhTotal + 36;
  }

  function iconoWhatsApp(ctx, x, y, r) {
    ctx.fillStyle = '#3f3f46';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();                         // colita del globito
    ctx.moveTo(x - r * 0.8, y + r * 0.45);
    ctx.lineTo(x - r * 1.1, y + r * 1.1);
    ctx.lineTo(x - r * 0.25, y + r * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = GRIS_FONDO;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3f3f46';             // tubo del teléfono
    ctx.lineWidth = r * 0.24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x + r * 0.08, y - r * 0.02, r * 0.36, Math.PI * 0.6, Math.PI * 1.4);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function rectanguloRedondeado(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  return { generar };
})();
