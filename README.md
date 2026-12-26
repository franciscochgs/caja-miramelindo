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
4. Probar esos mismos archivos: `cd deploy && python3 build.py https://caja.test anon-key dist-test && cd ../app && DIST=../deploy/dist-test node t_real.js`
5. Subir a `main`.
6. Comprobar que lo publicado es lo armado: las huellas SHA-1 que imprime `publicar.sh` tienen que ser las mismas de `/`, `/app1.js` y `/app2.js` en caja.miramelindo.com.

## Reglas del sistema

- El dinero se guarda en centavos. El día de caja cambia a las 4 a. m. (hora de Ecuador).
- Cada movimiento se guarda al instante y no se edita ni se borra: se anula, y queda el registro.
- La clave del local y los PIN no se guardan en claro. La clave del local se crea desde la app la primera vez.
