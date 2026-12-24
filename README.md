<div align="center">

  # Panel web 1.5.1-1

  **Gestión institucional de orientación vocacional** — catálogos versionados, resultados en vivo y reportes oficiales del Instituto Tecnológico de Tuxtepec.

  [![release](https://img.shields.io/badge/release-1.5.1--1-00923F?style=for-the-badge)](.)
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
| 📊 Dashboard en vivo | Evaluaciones, KPIs, gráficas (incl. género y diversidad lingüística agrupada) y procedencia por escuela/municipio, con filtros (incl. versión más reciente a conciencia por perfil local, exclusión de perfiles poco diferenciados, variante declarada en lenguas/idiomas y género); las gráficas lingüísticas se agrupan en una tarjeta con estado vacío explícito y actualización por Socket.IO + polling de respaldo |
| 🗂️ Catálogos versionados | Estados, municipios, escuelas, lenguas e idiomas (con variante opcional), preguntas, carreras, pesos RIASEC y abiertas por departamento; cada cambio sube `catalog_meta.version` |
| ✅ Sugerencias | Revisión de lenguas, idiomas y escuelas propuestas desde la app, agrupadas por tipo |
| 🧾 Reportes PDF | Documento oficial con encabezado institucional, folio único `RV-AAAA-MM-DD-HHMMSS`, KPIs (con nota de calidad: perfiles locales distintos y planos), gráficas y detalle anonimizado |
| 📲 Ingesta móvil | Endpoints con API key para evaluaciones, sugerencias y snapshot de catálogos |
| 🔒 Acceso | Login administrativo, cookie de sesión (vencimiento máximo 8 h), freno anti fuerza bruta y rate limit de ingesta, cabeceras de seguridad, arranque fail-closed, origen restringido en Socket.IO y atributo `Secure` por HTTPS |

## 🚀 Instalación

Requiere **Node.js 20 o superior** y un **MariaDB/MySQL** accesible.

```bash
cd Panel_web
cp .env.example .env
chmod 600 .env
# Edita .env; después cárgalo en esta terminal para importar el esquema inicial.
set -a; . ./.env; set +a
mysql -u "$DB_USER" -p -h "$DB_HOST" -P "$DB_PORT" < sql/schema.sql
npm ci
npm start
```

> ⚠️ `sql/schema.sql` ejecuta `DROP DATABASE IF EXISTS app_vocacional_ittux`: **borra la base completa y la recrea** con los datos semilla. Es solo para instalación inicial; para actualizaciones usa migraciones aditivas con respaldo, nunca reimportes este archivo sobre datos reales.

Completa `.env` con `NODE_ENV=production`, `PORT`, `HOST=127.0.0.1`, `DB_HOST`, `DB_PORT`, `DB_USER` (cuenta exclusiva de la app, **no root**), `DB_PASSWORD`, `DB_NAME`, `API_INGEST_KEY`, `ADMIN_USER`, `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET`. Los secretos de ejemplo se rechazan. `PANEL_ALLOWED_ORIGINS` es opcional: si el proxy cambia Host, indica los orígenes HTTPS exactos separados por coma; si se deja vacío, Socket.IO valida que el origen coincida con el host/protocolo de la petición.

El proceso arranca cerrado salvo con `NODE_ENV=development` explícito; incluso si se omite NODE_ENV, no desactiva la autenticación. Fuera de desarrollo valida los secretos y datos de BD, rechaza cuentas DB `root` y secretos de ejemplo, y escucha en `127.0.0.1` por defecto. Para pruebas desde otro dispositivo, usa `NODE_ENV=development` y `HOST=0.0.0.0` solo en una red confiable.

La ingesta valida campos y tamaños y limita las escrituras a 600 solicitudes por IP cada 10 minutos. Es una defensa básica en memoria, no una identidad fuerte: la clave está incluida en la app y **no es secreta frente a quien pueda inspeccionarla**. En producción añade límites y monitoreo en el proxy. Pruebas automatizadas: `npm test`. Panel local: `http://127.0.0.1:8080` · salud de servicio/BD: `GET /health`.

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

> Guía detallada para el servidor físico (Linux/OpenSUSE, FreeBSD y Windows Server, respaldos y trámite institucional): [`DEPLOY.md`](DEPLOY.md).

- **Producción en servidor físico:** publica detrás de Nginx/Caddy con dominio institucional y HTTPS (Let's Encrypt) hacia `127.0.0.1:PORT`; configura `X-Forwarded-For`, `X-Forwarded-Host` y `X-Forwarded-Proto`. Si el proxy cambia Host, incluye el origen HTTPS exacto en `PANEL_ALLOWED_ORIGINS`. El firewall solo debe exponer 80/443; Node no debe quedar accesible directamente desde la red. HSTS se activa cuando el proxy informa HTTPS.
- **Pruebas internas:** ngrok puede tunelizar `127.0.0.1:8080`, pero su URL gratuita puede cambiar y no es el endpoint institucional definitivo. Su token solo en configuración local, nunca en el repo.
- Ejecuta el panel como servicio del sistema (por ejemplo, systemd), con reinicio automático y registros; supervisa `GET /health`. Configura respaldos automáticos de MariaDB/MySQL y prueba restaurarlos antes del despliegue.
- El personal solo recibe **URL + credenciales**: `src/`, `views/`, `sql/` y `.env` no se publican. Mantén `.env` en `600` o `640` del usuario del servicio y limita SSH al personal técnico.
- El acceso sigue siendo una sola cuenta administrativa de `.env`: no hay cuentas individuales ni auditoría de quién realizó cada cambio. Si se requiere atribución institucional, debe añadirse gestión de usuarios antes del lanzamiento.

## 🔢 Versionado

Esquema `1.5.1-1` → versión **1**, sub modificación semigrande **5**, subcambios menores **1**, revisión **1**. Independiente de la app (`1.4.0-1`) y de la versión de **datos** (`catalog_meta`, visible como `#N` en el panel).

Detalle en [`CAMBIOS.md`](CAMBIOS.md) (sección superior = revisión actual). Reglas: +revisión por cada modificación pequeña de un archivo; el rediseño de un módulo suma a subcambios menores y a la revisión.

---

<div align="center">
  <sub>Instituto Tecnológico de Tuxtepec · Panel web 1.5.1-1 · Uso institucional restringido</sub>
</div>
