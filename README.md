<div align="center">

  # Panel web 1.3.10-1

  **Gestión institucional de orientación vocacional** — catálogos versionados, resultados en vivo y reportes oficiales del Instituto Tecnológico de Tuxtepec.

  [![release](https://img.shields.io/badge/release-1.3.10--1-00923F?style=for-the-badge)](.)
  [![node](https://img.shields.io/badge/Node.js-Express_4-339933?style=for-the-badge&logo=node.js&logoColor=white)](src/server.js)
  [![mysql](https://img.shields.io/badge/MySQL_MariaDB-utf8mb4-4479A1?style=for-the-badge&logo=mysql&logoColor=white)](sql/schema.sql)
  [![realtime](https://img.shields.io/badge/Tiempo_real-Socket.IO-010101?style=for-the-badge&logo=socket.io&logoColor=white)](src/server.js)
  [![pwa](https://img.shields.io/badge/PWA-instalable-5A0FC8?style=for-the-badge)](public/manifest.json)

  <p>
    <a href="#-capacidades">Capacidades</a> •
    <a href="#-instalación">Instalación</a> •
    <a href="#-api">API</a> •
    <a href="#-app-web-instalable-pwa">PWA</a> •
    <a href="#-despliegue-y-acceso-del-personal">Despliegue</a> •
    <a href="#-versionado">Versionado</a>
  </p>
</div>

---

## ✨ Capacidades

| Módulo | Lo que hace |
|---|---|
| 📊 Dashboard en vivo | Evaluaciones, KPIs, gráficas (incl. género y diversidad lingüística agrupada) y procedencia por escuela/municipio, con filtros (incl. primer test por perfil local, exclusión de perfiles planos, variante declarada en lenguas/idiomas y género); las gráficas lingüísticas se agrupan en una tarjeta con estado vacío explícito y actualización por Socket.IO + polling de respaldo |
| 🗂️ Catálogos versionados | Estados, municipios, escuelas, lenguas e idiomas (con variante opcional), preguntas, carreras, pesos RIASEC y abiertas por departamento; cada cambio sube `catalog_meta.version` |
| ✅ Sugerencias | Revisión de lenguas, idiomas y escuelas propuestas desde la app, agrupadas por tipo |
| 🧾 Reportes PDF | Documento oficial con encabezado institucional, folio único `RV-AAAA-MM-DD-HHMMSS`, KPIs (con nota de calidad: perfiles locales distintos y planos), gráficas y detalle anonimizado |
| 📲 Ingesta móvil | Endpoints con API key para evaluaciones, sugerencias y snapshot de catálogos |
| 🔒 Acceso | Login administrativo, sesiones firmadas, freno anti fuerza bruta, cabeceras de seguridad, arranque fail-closed sin credenciales en producción y cookie `Secure` por HTTPS |

## 🚀 Instalación

Requiere **Node.js** y un **MariaDB/MySQL** accesible.

```bash
cd Panel_web
cp .env.example .env
mysql -u "$DB_USER" -p -h "$DB_HOST" -P "$DB_PORT" < sql/schema.sql
npm install
npm start
```

> ⚠️ `sql/schema.sql` ejecuta `DROP DATABASE IF EXISTS app_vocacional_ittux`: **borra la base completa y la recrea** con los datos semilla. Úsalo solo en la instalación inicial o con respaldo previo.

Edita `.env` antes de arrancar y completa **todos** los valores (vacíos no valen: `PORT=` vacío, por ejemplo, haría que Node escuchara en un puerto aleatorio):

- `PORT=8080`, `HOST`
- `DB_HOST`, `DB_PORT` (el puerto real de tu MariaDB), `DB_USER`, `DB_PASSWORD`, `DB_NAME=app_vocacional_ittux` (debe coincidir con la base que crea `schema.sql`)
- `API_INGEST_KEY`, `ADMIN_USER`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` (largos y aleatorios)

Con `NODE_ENV=production` el arranque es **fail-closed**: si falta cualquiera de las cuatro credenciales (`API_INGEST_KEY`, `ADMIN_USER`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`), el servidor no arranca. Panel en `http://localhost:8080` · Salud en `GET /health`.

## 🔌 API

| Método | Ruta | Descripción | Auth |
|---|---|---|---|
| `GET` | `/health` | Estado del servicio + BD | — |
| `GET` | `/api/catalog-version` | Versión ligera del catálogo (chequeo en vivo de la app) | API key |
| `GET` | `/api/catalogs` | Snapshot versionado de catálogos | API key |
| `POST` | `/api/catalog-suggestions` | Sugerir lengua, idioma o escuela | API key |
| `POST` | `/api/evaluations` | Registrar evaluación del test | API key |
| `GET` | `/api/dashboard/summary` | Estadísticas filtradas (panel) | Sesión admin |
| `GET` | `/api/admin/report.pdf` | Reporte oficial filtrado (panel) | Sesión admin |
| `GET` · `POST` | `/login` | Acceso administrativo (cookie de sesión) | — |
| `POST` | `/logout` | Cerrar sesión | Sesión admin |
| `GET` | `/api/auth/session` | ¿Hay sesión admin activa? | Cookie admin |
| `POST` · `PUT` · `DELETE` | `/api/admin/catalog/:type[/:id]` | Alta, edición y baja lógica de catálogos | Sesión admin |
| `PUT` | `/api/admin/department-questions/:department` | Preguntas abiertas por departamento | Sesión admin |
| `GET` | `/api/admin/suggestions` | Sugerencias desde la app (bandeja del panel) | Sesión admin |
| `POST` | `/api/admin/suggestions/:id/:action` | Aprobar (`approve`) o rechazar (`reject`) una sugerencia | Sesión admin |
| `GET` | `/api/admin/live-state` | Estado en vivo para el polling de respaldo | Sesión admin |

## 📲 App web instalable (PWA)

Instalable como aplicación (navegador: “Instalar” o “Añadir a pantalla de inicio”): `manifest.json`, iconos y service worker incluidos. Los estáticos se cachean; `/api/*`, Socket.IO y las páginas **siempre van a la red** para no mostrar datos viejos.

## 🛡️ Despliegue y acceso del personal

- Publica detrás de Nginx/Caddy con HTTPS (Let's Encrypt) hacia el puerto `PORT`. HSTS se activa tras proxy.
- Despliegue actual por **ngrok**: túnel `residencias` (`residen.yml`, sin token en el repo) → `127.0.0.1:8080`. El token vive solo en `~/.config/ngrok/ngrok.yml` del servidor, nunca en el repositorio:
  ```bash
  ngrok start --config ~/.config/ngrok/ngrok.yml --config residen.yml residencias
  ```
  La URL pública vigente se consulta en el panel de ngrok (`http://127.0.0.1:4040`); en el plan gratuito puede cambiar al reiniciar el túnel.
- El personal solo recibe **URL + usuario + contraseña**: el código (`src/`, `views/`, `sql/`, `.env`) nunca sale del servidor; por HTTP solo se expone `public/`.
- Permisos sugeridos: proyecto `750`, `.env` `640` del usuario de despliegue, personal **sin cuentas SSH**.

## 🔢 Versionado

Esquema `1.3.10-1` → versión **1**, sub modificación semigrande **3**, subcambios menores **10**, revisión **1**. Independiente de la app (`1.4.0-1`) y de la versión de **datos** (`catalog_meta`, visible como `#N` en el panel).

Detalle en [`CAMBIOS.md`](CAMBIOS.md) (sección superior = revisión actual). Reglas: +revisión por cada modificación pequeña de un archivo; el rediseño de un módulo suma a subcambios menores y a la revisión.

---

<div align="center">
  <sub>Instituto Tecnológico de Tuxtepec · Panel web 1.3.10-1 · Uso institucional restringido</sub>
</div>
