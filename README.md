# Caja Miramelindo

Caja diaria del Hotel Spa Miramelindo. Se usa en **https://caja.miramelindo.com**.

## Qué hay en este repositorio

| Carpeta o archivo | Qué es |
|---|---|
| `index.html`, `app1.js`, `app2.js`, `vercel.json` | Lo que se publica. **No se editan a mano**: los arma `deploy/publicar.sh`. |
| `app/index.html` | La app, en un solo archivo. Aquí se hacen los cambios. Abierta sola, funciona en modo demostración (PIN de caja 12, administración 1234). |
| `app/t_demo.js`, `app/t_real.js` | Pruebas de la app en el navegador (Playwright). |
| `db/caja_schema.sql` | Script completo de la base de datos (esquema `caja` y funciones `caja_*`). |
| `db/test_db.js` | Pruebas de la base sobre un Postgres local (PGlite). |
| `deploy/` | Arma los archivos de publicación. |

## Dónde corre

- **Página:** Vercel, proyecto `caja-miramelindo`, conectado a este repositorio. Cada cambio en la rama `main` se publica solo en un par de minutos.
- **Base de datos:** Supabase, proyecto `generador-menus-ecuagesa`, esquema `caja`. Los cambios de base se aplican aparte, como migraciones.

## Cómo se hace un cambio

1. Editar `app/index.html` (y `db/caja_schema.sql` si cambia la base).
2. Correr las pruebas (una vez: `cd db && npm install && npx playwright install chromium`):
   - `cd db && node test_db.js`
   - `cd app && node t_demo.js && node t_real.js`
3. `sh deploy/publicar.sh` para armar los archivos de publicación.
4. Probar esos mismos archivos: `cd deploy && python3 build.py https://caja.test anon-key dist-test && cd ../app && DIST=../deploy/dist-test node t_real.js`. `t_real.js` necesita además `CONTIFICO_SQL=ruta de 01_contifico.sql` (las tablas de Contífico se guardan fuera de este repositorio).
5. Subir a `main`.
6. Comprobar que lo publicado es lo armado: las huellas SHA-1 que imprime `publicar.sh` tienen que ser las mismas de `/`, `/app1.js` y `/app2.js` en caja.miramelindo.com.

## Diseño visual

- Todo el aspecto vive en el bloque `<style>` de `app/index.html`. Los colores, tipografías y radios están en variables al inicio (`--accent`, `--bg`, `--font-t`, `--font-b`…).
- Paleta: azul mate `#0B4066` sobre marfil `#F6F6F2`; rojo mate `#B44740` solo para lo que pide atención (descuadres, errores, pendientes).
- Entradas va en verde `#2C6E52` y Salidas en vino `#7A2F45` (variables `--entra*` y `--sale*`): encabezado, total, borde y la casilla donde se escribe. Los avisos siguen en rojo mate, en recuadro y con signo, para que no se confundan con el vino.
- Tipografías: Fraunces 600 para títulos; DM Sans para todo lo demás, con números tabulares.
- Los iconos (estilo Lucide) se ponen desde el CSS con `::before`, según los atributos que ya tienen los botones (`data-tipo`, `data-forma`, `data-recibo`). No hay que tocar el contenido de la página para cambiarlos.
- El icono del encabezado es provisional (`--ib-caja`).

## Reglas del sistema

- El dinero se guarda en centavos. El día de caja cambia a las 4 a. m. (hora de Ecuador).
- Cada movimiento se guarda al instante y no se edita ni se borra: se anula, y queda el registro.
- La clave del local y los PIN no se guardan en claro. La clave del local se crea desde la app la primera vez.
- Hay cuatro movimientos: `cobro` (venta que entra), `pago` (sale del cajón para pagar algo), `entrega` (sale para administración) y `aporte` (plata que administración mete al cajón: sencillo, cambio, respaldo). El aporte se muestra como "Ingreso", va en la lista de Entradas, suma a lo que debería haber en el cajón y no cuenta como venta ni se compara con Contífico. En Administración, cada persona sale en neto: lo que recibió menos lo que puso.
- Quién puede recibir entregas o poner ingresos lo decide `caja.personas.recibe_entregas`.
- Administración compara cada día con Contífico (`caja_contifico`): ventas por área y efectivo, tarjeta y transferencia contra lo anotado. Regla del dueño: primero anota y cuenta a mano quien cierra, y después se compara. Por eso la pantalla de caja nunca muestra nada de Contífico, y en Administración un día solo se compara con la caja cerrada y el día completo (`unirContifico` en `app/index.html`). Los datos se cargan solos a las 4:30 de la madrugada.
- Correcciones (`db/correcciones.sql`, pruebas en `db/test_correcciones.js`): sobre un día cerrado, administración agrega, cambia o quita cobros con su PIN. Lo anotado no se toca: la corrección va en `caja.ajustes`, con el valor anterior, y se puede deshacer. Necesita antes las tablas de Contífico. Sin esa parte en la base, la pantalla funciona igual y no muestra el botón.
- El cierre es una sola pantalla (paso `cierre`): conteo, lote y retiro. "Revisar" congela lo escrito y muestra el resumen ahí mismo; recién entonces aparece "Cerrar caja". Lo que debería haber en el cajón no se muestra mientras se cuenta. Enter baja a la siguiente casilla y en la última revisa: nunca cierra.
- Cambios de base de datos: se editan en `db/caja_schema.sql`, se prueban con `db/test_db.js` y se aplican a Supabase como una migración aparte. Después se compara el md5 de `prosrc` de las 21 funciones contra el archivo.
- La tarjeta se anota una sola vez, con el lote del Datafast, al cerrar. En Entradas la columna Tarjeta solo se puede escribir en un cobro "Sin fact.", y ese monto ya va dentro del lote: nunca se suma aparte. Si hubo más de un lote, "+ Otro lote" agrega casillas y se guarda la suma en `lote_c`.
- "Falta facturar en tarjeta" (`falta` en `cuentas`) es el lote menos lo anotado sin factura (eso va en Pendientes) menos lo facturado con tarjeta en Contífico. Los días en que todavía se anotaba cobro por cobro (`tc_f` mayor que 0) siguen comparándose con lo anotado. En los días por lote la tarjeta no se corrige.
- Si lo que faltó un día se facturó con fecha de otro, `buscarCruces` propone la factura de los 7 días siguientes que tenga ese mismo monto. Al confirmarla con el PIN se guarda como una corrección `agrega` del día de la factura, con el motivo "Consumo del AAAA-MM-DD, facturado este día." (`CRUCE`): de ese texto sale de qué día era. No hizo falta cambiar la base.
- Las listas de Entradas y Salidas son una hoja, como la de Excel que usaba el equipo: arriba lo guardado, debajo filas vacías. En Entradas cada forma de pago es una columna (Efectivo, Tarjeta, Transf.) y un cobro con factura no lleva detalle: de qué fue (hospedaje, restaurante, spa) lo dice la factura en Contífico. El detalle y el motivo salen solo al marcar "Sin fact.", y si se desmarca se borran. Se escribe el monto y Enter guarda la fila y baja en la misma columna. Salir de una fila completa también la guarda. Lo que se está escribiendo vive en `HOJA` (no en la pantalla), las filas se envían de una en una y en orden (`COLA`), y no se puede cerrar la caja con filas a medias. En Salidas el recibo es una casilla: sin marcar queda "sin recibo".
