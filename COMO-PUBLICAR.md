# Cómo publicar la app (gratis) y pasarla a los empleados

La app son archivos web comunes. Para usarla en el celular tiene que estar publicada en internet
con `https://`. GitHub Pages lo hace gratis.

## 1. Subirla a GitHub Pages (una sola vez)

1. Creá una cuenta gratis en https://github.com (si no tenés).
2. Arriba a la derecha: **+ → New repository**.
   - Nombre: `cierre-caja` (o el que quieras).
   - Marcá **Public**.
   - **Create repository**.
3. En la página del repositorio: **uploading an existing file** (o "Add file → Upload files").
4. Arrastrá **todo el contenido de la carpeta `app-movil`** (los archivos y la carpeta `iconos`, no la carpeta `app-movil` en sí).
   Tocá **Commit changes**.
5. Andá a **Settings → Pages**.
   - En "Branch" elegí **main** y la carpeta **/ (root)** → **Save**.
6. Esperá 1 o 2 minutos. Arriba de esa página aparece el link, algo como:
   `https://tuusuario.github.io/cierre-caja/`

## 2. Instalarla en cada celular

Mandale el link por WhatsApp a cada empleado:

- **Android (Chrome):** abrir el link → aparece "Instalar app" (o menú ⋮ → **Instalar app** / **Agregar a pantalla principal**).
- **iPhone:** abrir el link **en Safari** → botón **Compartir** (cuadrado con flecha) → **Agregar a inicio**.

Queda el ícono verde en la pantalla de inicio y abre como cualquier app, aunque no haya internet.

## 3. Cuando cambies algo

1. Subí los archivos modificados al repositorio (igual que en el paso 1.3).
2. En `sw.js` cambiá `VERSION = 'cierre-caja-v1'` por `v2`, `v3`, etc. Así todos los celulares bajan la versión nueva.

## Importante

- **Los datos quedan en cada celular**: no se comparten ni se suben a internet.
- **No borren los datos del navegador** (Safari/Chrome → borrar historial y datos de sitios), porque se pierde el turno en curso y el historial.
- En iPhone conviene usarla **instalada** (desde el ícono) y no desde Safari: así iOS no borra los datos.
