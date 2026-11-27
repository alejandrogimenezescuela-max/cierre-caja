'use strict';
// Dibuja el cierre como una imagen tipo ticket (para mandar por WhatsApp).

const Ticket = (() => {
  const ANCHO = 720;      // ancho "lógico" del dibujo
  const MARGEN = 44;
  const ESCALA = 1.5;     // la imagen final sale de 1080 px de ancho, bien nítida
  const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const C = {
    primario: '#14532d', texto: '#111827', suave: '#6b7280', borde: '#e5e7eb',
    mp: '#008cd2', efectivo: '#16a34a', egreso: '#dc2626', caja: '#d97706', advertencia: '#c2410c',
  };

  /** Devuelve un <canvas> con el ticket dibujado. */
  function generar(cierre, k, cajero) {
    // Primera pasada: solo para saber qué alto tiene.
    const medir = document.createElement('canvas').getContext('2d');
    const alto = dibujar(medir, cierre, k, cajero);

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(ANCHO * ESCALA);
    canvas.height = Math.round(alto * ESCALA);
    const ctx = canvas.getContext('2d');
    ctx.scale(ESCALA, ESCALA);
    dibujar(ctx, cierre, k, cajero);
    return canvas;
  }

  function dibujar(ctx, c, k, cajero) {
    let y = 0;
    const fuente = (px, peso = 400) => `${peso} ${px}px ${FUENTE}`;

    const escribir = (texto, x, yy, font, color, alinear = 'left') => {
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textAlign = alinear;
      ctx.textBaseline = 'top';
      ctx.fillText(texto, x, yy);
    };

    const recortar = (texto, font, maximo) => {
      ctx.font = font;
      if (ctx.measureText(texto).width <= maximo) return texto;
      while (texto.length > 1 && ctx.measureText(texto + '…').width > maximo) texto = texto.slice(0, -1);
      return texto + '…';
    };

    const fila = (izq, der, px, colorDer, colorIzq = C.texto, pesoIzq = 400) => {
      const fIzq = fuente(px, pesoIzq);
      escribir(recortar(izq, fIzq, (ANCHO - 2 * MARGEN) * 0.62), MARGEN, y, fIzq, colorIzq);
      escribir(der, ANCHO - MARGEN, y, fuente(px, 700), colorDer, 'right');
      y += Math.round(px * 1.3) + 10;
    };

    const linea = () => {
      ctx.strokeStyle = C.borde;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(MARGEN, y);
      ctx.lineTo(ANCHO - MARGEN, y);
      ctx.stroke();
    };

    const seccion = titulo => {
      y += 16; linea(); y += 18;
      escribir(titulo, MARGEN, y, fuente(15, 700), C.suave);
      y += 32;
    };

    const cartel = (texto, fondo, color) => {
      y += 8;
      const alto = 58;
      ctx.fillStyle = fondo;
      rectanguloRedondeado(ctx, MARGEN, y, ANCHO - 2 * MARGEN, alto, 12);
      ctx.fill();
      escribir(texto, ANCHO / 2, y + 16, fuente(23, 700), color, 'center');
      y += alto + 12;
    };

    // Fondo blanco
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ANCHO, 5000);

    // Encabezado verde
    const turno = TURNOS[c.turno];
    ctx.fillStyle = C.primario;
    ctx.fillRect(0, 0, ANCHO, 160);
    escribir('CIERRE DE CAJA', MARGEN, 30, fuente(28, 700), '#ffffff');
    escribir(`Verdulería  ·  Turno ${turno.nombre} (${turno.rango})`, MARGEN, 76, fuente(18), '#bbf7d0');
    escribir(diaLargo(c.fecha) + (cajero ? `   ·   ${cajero}` : ''), MARGEN, 106, fuente(18), '#bbf7d0');
    y = 160;

    // Total vendido
    y += 26;
    escribir('TOTAL VENDIDO', MARGEN, y, fuente(15, 700), C.suave);
    y += 26;
    if (k.total !== null) {
      escribir(plata(k.total), MARGEN - 3, y, fuente(56, 800), C.texto);
      y += 82;
    } else {
      escribir(queFalta(k), MARGEN, y + 6, fuente(24, 700), C.advertencia);
      y += 52;
    }

    fila('Mercado Pago', textoMP(k), 21, C.mp);
    if (k.hayInicial && k.hayFinal) {
      fila(`      Saldo: ${plata(c.mpInicial)} → ${plata(c.mpFinal)}`, '', 18, C.suave, C.suave);
    }
    fila('Efectivo', k.efectivo !== null ? plata(k.efectivo) : 'sin contar', 21, C.efectivo);

    if (c.registradora !== null) {
      fila('Según la registradora', plata(c.registradora), 21, C.texto);
      if (k.diferencia !== null) {
        if (k.diferencia === 0) cartel('✓  Coincide con la registradora', '#dcfce7', '#15803d');
        else if (k.diferencia < 0) cartel(`✗  Faltan ${plata(-k.diferencia)}`, '#fee2e2', '#b91c1c');
        else cartel(`⚠  Sobran ${plata(k.diferencia)}`, '#ffedd5', C.advertencia);
      }
    }

    if (c.egresos.length > 0) {
      seccion('PAGOS Y GASTOS');
      for (const e of c.egresos)
        fila(e.tipo === 'empleado' ? `${e.detalle}  (empleado)` : e.detalle, plata(e.monto), 21, C.texto);
      fila('Total pagos y gastos', plata(k.egresos), 21, C.egreso, C.texto, 700);
    }

    const movJefa = c.jefa || [];
    if (movJefa.length > 0) {
      seccion('MOVIMIENTOS DE LA JEFA');
      for (const m of movJefa)
        fila((m.tipo === 'saco' ? 'Sacó' : 'Puso') + (m.nota ? `  (${m.nota})` : ''),
          (m.tipo === 'saco' ? '− ' : '+ ') + plata(m.monto), 21, C.texto);
    }

    seccion('CAJA (EFECTIVO + MP)');
    fila('Caja inicial', plata(c.cajaInicial), 21, C.texto);
    if (k.contado !== null) {
      for (const v of DENOMINACIONES) {
        const n = c.billetes[v] || 0;
        if (n > 0) fila(`      ${n} × ${plata(v)}`, plata(v * n), 18, C.suave, C.suave);
      }
      if (c.sueltos > 0) fila('      Sueltos y monedas', plata(c.sueltos), 18, C.suave, C.suave);
      fila('Efectivo en caja', plata(k.contado), 21, C.texto);
    } else {
      fila('Efectivo en caja', 'sin contar', 21, C.advertencia);
    }
    fila('Mercado Pago (final − inicial)', textoMP(k), 21, C.texto);
    fila('Total en caja', k.enCaja !== null ? plata(k.enCaja) : 'incompleto', 21,
      k.enCaja !== null ? C.caja : C.advertencia, C.texto, 700);

    // Pie
    y += 18; linea(); y += 14;
    const ahora = new Date();
    escribir(`Hecho el ${ahora.toLocaleDateString('es-AR')} a las ${hora(ahora.toISOString())}`,
      ANCHO / 2, y, fuente(17), C.suave, 'center');
    y += 46;
    return y;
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
