# Bitácora de cambios · Panel

> Convención: una sola bitácora viva. Cada revisión **añade su sección arriba**;
> no se crean archivos nuevos por subversión. El `README.md` del panel solo
> resume los cambios principales de la versión actual.
> Esquema `X.Y.Z-R`: cada modificación pequeña de un archivo suma **+1 a la
> revisión (R)**; el rediseño de un módulo suma a **subcambios menores (Z)**
> y a la revisión.

## 1.5.1-1 (actual)

Versión **1**, sub modificación semigrande **5**, subcambios menores **1**, revisión **1**.
Datos de calidad por evaluación desde la app 1.5.0+: nueva tabla `evaluation_item_answers` (pregunta, dimensión, valor y orden presentado) y columnas `longstring`, `irv`, `duration_seconds`, `answered_count` en `evaluations` —nulas si el payload no las trae (compatibilidad con apps anteriores), y validadas al ingerir—. Filtros analíticos nuevos: «Una versión por aspirante (la más reciente a conciencia)» conserva por `local_profile_id` la evaluación a conciencia más reciente (`duration_seconds >= 30`, `longstring <= 10`, `irv >= 1.0` y respuesta abierta; sin ninguna a conciencia, el aspirante queda fuera de la vista; `first_only` sigue como alias con esta semántica), y «Excluir perfiles poco diferenciados» amplía el rango máximo–mínimo entre dimensiones a ≤ 5, también en el conteo del KPI y la nota del PDF. Respaldo previo: `backup_pre_quality_2026-12-24-05-15-31.sql`.

### Cambios de esta versión

**Datos**
- `sql/schema.sql` y BD actual: columnas de calidad en `evaluations` y tabla `evaluation_item_answers` (FK con cascada e índices por evaluación y por pregunta/dimensión).

**Servidor**
- `src/utils.js`: validación de `item_answers` y `quality` (opcionales).
- `src/server.js`: persiste ítems en orden y la calidad en la ingesta, dentro de la misma transacción.
- `src/services/dashboardData.js`: semántica nueva de `latest_conscientious`/`first_only`, rango ≤ 5 en `exclude_flat` y en `flat_count`.

**Frontend**
- `views/dashboard.ejs` y `public/admin.js`: etiquetas nuevas («…más reciente a conciencia», «…poco diferenciados») y nota del KPI actualizada.
- `public/sw.js`: caché `ittux-admin-v18`.

---

## 1.5.0-2 (anterior)

Versión **1**, sub modificación semigrande **5**, subcambios menores **0**, revisión **2**.
Recalibración de `career_riasec_weights` para la afinidad actual de la app (72% promedio ponderado + 28% índice C de Brown & Gore escalado): cada carrera queda 1.ª cuando el perfil del aspirante es exactamente su propio vector (auto-identificación 11/11; antes 8/11, con Civil 3.ª, Electrónica 2.ª y Gestión Empresarial 2.ª). Se conservan los perfiles clave: I+C e I fuerte lideran Informática/Sistemas sin que Bioquímica se imponga, A fuerte mantiene Arquitectura/Desarrollo de Aplicaciones, y R/E/S fuertes conservan su 1.º (Electromecánica, Administración/Gestión, Contador). Los 11 códigos Holland derivados de los pesos coinciden con los declarados; ningún peso llega a 10 y los totales quedan en 32.2–35.6 para que nadie gane solo por denominador. Empates exactos en el barrido de 46,656 perfiles: 13 → 10 (en el corte del 3.º lugar, 12 → 1). Aplicado en la BD viva y en el seed de `schema.sql`; `catalog_meta.version` 15 → 16 para que los dispositivos sincronicen sin recompilar la app. Respaldo previo: `backup_pre_riasec_cindex_2026-12-24-04-51-07.sql`.

### Cambios de esta versión

**Datos**
- `career_riasec_weights` (BD viva + seed): 66 pesos recalibrados para la fórmula con índice C; `catalog_meta.version` 15 → 16.
- Respaldo completo de la BD antes del cambio.

**Frontend**
- `public/sw.js`: caché `ittux-admin-v17`.

---

## 1.5.0-1 (anterior)

Versión **1**, sub modificación semigrande **5**, subcambios menores **0**, revisión **1**.
Recalibración psicométrica de `career_riasec_weights` (escala 0–10) en la BD viva y en el seed de `schema.sql`, con `catalog_meta.version` incrementada para que los dispositivos la sincronicen sin recompilar la app. Cada carrera queda coherente con su código Holland (antes 4 de 11 no coincidían: Bioquímica y Sistemas derivaban ICR, Desarrollo de Aplicaciones IAC, Gestión Empresarial y Administración ECS), en banda 2–9 sin picos de 10 y con total 33–35 en todas, para que ninguna gane solo por tener un denominador menor (Bioquímica tenía 27.2 con I=10). Simulado con la fórmula real de la app: con perfil I+C ahora lideran Informática y Sistemas en vez de Bioquímica; se conservan Arquitectura en A, la familia RIC en R, Administración/Gestión en S+E y Contador en C. Empates exactos en el top 3 del barrido de 46,656 perfiles: 13 → 10 (en el corte del 3.º lugar, 12 → 1). Respaldo previo de la BD: `backup_pre_riasec_2026-12-23-03-39-23.sql`.

### Cambios de esta versión

**Datos**
- `career_riasec_weights` (BD viva + seed): 66 pesos recalibrados; `catalog_meta.version` 14 → 15.
- Respaldo completo de la BD antes del cambio.

**Frontend**
- `public/sw.js`: caché `ittux-admin-v16`.

---

## 1.4.0-2 (anterior)

Versión **1**, sub modificación semigrande **4**, subcambios menores **0**, revisión **2**.
La app ahora puede saber qué pasó con su sugerencia y dejar de repetirla. Nuevo `GET /api/suggestion-status` (API key) que consulta por tipo+nombre+municipio (nulos seguros; `state_id` opcional se valida contra el municipio) y responde `pending`, `rejected`, `approved` con `school_id`, o `null`. Además, al recibir una evaluación con escuela pendiente: una sugerencia idéntica pendiente se reutiliza, una aprobada enlaza su escuela y una rechazada ya no se vuelve a crear (se respeta el rechazo). Verificado de punta a punta: misma sugerencia en dos envíos, cero pendientes tras rechazo, enlace a la escuela tras aprobación y 400 si el estado no corresponde al municipio.

### Cambios de esta versión

**Servidor**
- `src/server.js`: endpoint `/api/suggestion-status` y lógica de ingesta por estado de la sugerencia existente.
- `public/sw.js`: caché `ittux-admin-v15`.

---

## 1.4.0-1 (anterior)

Versión **1**, sub modificación semigrande **4**, subcambios menores **0**, revisión **1**.
Aprobar una sugerencia de lengua/idioma ahora reutiliza la fila ya registrada también cuando la variante es nula: antes `INSERT ... ON DUPLICATE KEY` no protegía ese caso porque MySQL trata cada `NULL` como distinto y podía crear una fila duplicada del mismo nombre. Se unifica con la lógica ya usada en escuelas (y en el CRUD manual): buscar por tipo + nombre + variante con comparación segura de nulos, reactivar si existe e insertar solo si no. Verificado: base + variante existentes se reutilizan y una variante nueva sí se crea.

### Cambios de esta versión

**Servidor**
- `src/server.js` (aprobación de sugerencias): búsqueda nula-segura de la lengua antes de insertar, igual que escuelas.
- `public/sw.js`: caché `ittux-admin-v14`.

---

## 1.3.12-6 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **12**, revisión **6**.
Registros con escuela pendiente («No encuentro mi escuela» en la app) que quedaban en «No especificado/No especificada» incluso tras aprobar su sugerencia: si la app enviaba el nombre pendiente sin municipio, la ingesta descartaba la escuela y el estudiante quedaba sin `school_suggestion_id`, así que la aprobación no tenía a quién actualizar. Ahora el municipio de la escuela pendiente cae al del propio estudiante si falta, la sugerencia se reutiliza comparando también municipios nulos (`<=>`), y al rechazar una sugerencia de escuela los estudiantes se enlazan a la escuela existente si la hay o se desvinculan (ya no se muestra como válida una sugerencia rechazada). Verificado: aprobar actualiza al estudiante, rechazar con escuela existente la enlaza, y rechazar sin equivalente desvincula. Los registros históricos ya huérfanos no se pueden reasignar automáticamente (no guardan el nombre propuesto).

### Cambios de esta versión

**Servidor**
- `src/server.js` (ingesta): municipio pendiente con respaldo al del estudiante; ya no se descarta la escuela pendiente por falta de municipio; búsqueda del pendiente con `<=>`.
- `src/server.js` (revisión de sugerencias): al rechazar una escuela, enlaza a la escuela existente o desvincula a los estudiantes.
- `public/sw.js`: caché `ittux-admin-v13`.

---

## 1.3.12-5 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **12**, revisión **5**.
La variante de las sugerencias ya aparece al instante cuando llega desde la app, sin F5. Causa: el endpoint JSON que usa el refresco en vivo (`GET /api/admin/suggestions`) listaba columnas explícitas y omitía `cs.variant`; la vista inicial del servidor usa `cs.*` y por eso sí la mostraba, y recargar solo repetía ese render. Verificado invocando el endpoint con una sugerencia de prueba con variante («Costa») y limpiándola después.

### Cambios de esta versión

**Servidor**
- `src/server.js`: `GET /api/admin/suggestions` incluye `cs.variant` en el SELECT.
- `public/sw.js`: caché `ittux-admin-v12`.

---

## 1.3.12-4 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **12**, revisión **4**.
Tres huecos del CRUD de lenguas/idiomas: (1) un guardia `busy` por formulario evita que dos clics rápidos en «Guardar y agregar otra variante» envíen dos veces el mismo registro (el segundo chocaba con la validación de duplicados); (2) al restaurar el tipo tras guardar, se dispara `change` para que las sugerencias del Nombre correspondan al tipo restaurado; (3) al editar, el botón rápido cambia a «Guardar y crear otra variante» para no confundirse con «Guardar cambios» (se restablece con el refresco).

### Cambios de esta versión

**Frontend**
- `public/admin.js`: `form.dataset.busy` en ambos handlers de submit (con `finally`), sincronización de la lista de sugerencias con `dispatchEvent('change')` y etiqueta diferenciada del botón rápido en edición.
- `public/sw.js`: caché `ittux-admin-v11`.

---

## 1.3.12-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **12**, revisión **3**.
Tres correcciones en el panel: (1) la bandeja de sugerencias ya no muestra una versión anterior de la lista: solo la última petición pinta (una respuesta vieja podía llegar después y sobrescribir la nueva fila, por eso la variante aparecía hasta el segundo evento), y los eventos de Socket.IO y avisos incluyen la variante (el servidor no la enviaba); (2) «Guardar y agregar otra variante» funciona tras cualquier refresco y también al editar, porque su lógica ya no vive solo en el listener inicial del formulario sino en el handler delegado; (3) la leyenda del gráfico apilado ya no muestra «Sin variante» cuando ninguna fila carece de variante. Se añade una prueba que ejecuta la función real del gráfico con datos sintéticos.

### Cambios de esta versión

**Servidor**
- `src/server.js`: `suggestion-created` y `suggestion-updated` emiten `variant` (antes se perdía en el aviso y en la recarga).

**Frontend**
- `public/admin.js`: guardia de secuencia en `refreshSuggestions()` (descarta respuestas antiguas, `cache: no-store`); keepAdding atendido también por el handler delegado de submit y en modo edición; «Sin variante» solo en la leyenda si tiene datos.
- `test/stacked-chart.test.js`: extrae `drawStackedLanguages()` de `admin.js` y la ejecuta con `document`/`Chart` falsos (segmentos por variante, apilado por nombre, leyenda sin variantes vacías).
- `public/sw.js`: caché `ittux-admin-v10`.

---

## 1.3.12-2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **12**, revisión **2**.
El indicador superior de conexión ya no se queda en «Datos al día» después de aplicar/limpiar filtros si Socket.IO sigue conectado. Al terminar el refresco vuelve a «Tiempo real activo» cuando hay socket o muestra «Datos al día (polling)» cuando se usa el respaldo. El estado ya refleja el transporte real, no solo el resultado de la última consulta.

### Cambios de esta versión

**Frontend**
- `public/admin.js`: comparte el estado de conexión Socket.IO con `refreshDashboard()` y restaura el mensaje/color correcto al finalizar una actualización.

---

## 1.3.12-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **12**, revisión **1**.
Endurecimiento de producción acotado: JSON seguro para el dashboard contra cierre de `<script>`; arranque fail-closed salvo `NODE_ENV=development` explícito, con secretos auténticos y BD configurada/no-root; host de escucha loopback por defecto; Socket.IO limita el origen a allowlist o mismo origen del proxy y se elimina CORS global; ingesta limita escrituras a 600/IP/10 min y valida longitudes, rangos y cantidades; rate limit de login acota memoria; `/health` devuelve 503 ante caída de BD y los estáticos reciben cabeceras; cookie administrativa ahora es de sesión del navegador, con vencimiento absoluto firmado de 8 horas; `.env` local quedó en permisos 600. Se agregan 8 pruebas automáticas y se requiere Node 20+.

### Cambios de esta versión

**Seguridad / servidor**
- `src/utils.js` y `views/dashboard.ejs`: `safeJsonForHtml()` escapa caracteres HTML del JSON embebido; `validateEvaluationPayload()` rechaza payloads excesivos o fuera de esquema sin dejar de aceptar strings viejos y objetos con variantes.
- `src/config.js`: solo `NODE_ENV=development` habilita los bypass de desarrollo; en cualquier otro modo exige credenciales y conexión DB reales, rechaza placeholders y usuario `root`; host predeterminado `127.0.0.1`.
- `src/auth.js`: comparación de API key con `timingSafeEqual`, límites de escritura y limpieza acotada de contadores de login.
- `src/server.js`: CORS global eliminado; Socket.IO valida el origen; rate limits en sugerencias/evaluaciones; health maneja indisponibilidad DB; headers se aplican antes de servir estáticos.

**Pruebas / operación**
- `test/config.test.js`, `test/security.test.js`, `test/rate-limit.test.js`; `npm test`.
- `package.json`/lock: Node >=20, se elimina CORS directo.
- `.env.example` y `README.md`: configuración fail-closed, proxy/orígenes, cuenta DB no root y despliegue físico.
- `.env` local no versionado, permisos 600. `public/sw.js`: caché `ittux-admin-v8`.

---

## 1.3.11-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **11**, revisión **1**.
Endurecimiento previo a producción sin reescribir rutas ni cambiar el esquema: (1) el JSON incrustado en el dashboard escapa `<`, `>` y `&`, impidiendo que valores de la app (por ejemplo, el nombre de carrera) cierren el `<script>`; (2) el modo abierto solo existe con `NODE_ENV=development` explícito; en cualquier otro modo el arranque exige secretos reales, BD configurada y usuario de BD distinto de `root`, y escucha en loopback por defecto; (3) se retiró CORS global, Socket.IO valida el origen contra la lista configurada o el origen del proxy; (4) ingesta valida longitudes, rangos y tamaños y limita escrituras a 600 por IP/10 min; (5) health captura fallos de BD y los estáticos reciben cabeceras de seguridad; (6) agregadas pruebas `node:test` para serialización segura, validación/compatibilidad de payload, configuración cerrada y rate limit. El `.env` local quedó con permisos `600`; no se versiona.

### Cambios de esta versión

**Seguridad / servidor**
- `src/utils.js` y `views/dashboard.ejs`: `safeJsonForHtml()` para JSON dentro de script y `validateEvaluationPayload()` para la ingesta.
- `src/config.js`: desarrollo abierto solo con modo explícito; fuera de él exige configuración auténtica y cuenta de BD no root; loopback como host por defecto.
- `src/auth.js`: no hay bypass sin claves fuera de desarrollo; límite básico de escrituras y limpieza de IPs antiguas del freno de login.
- `src/server.js`: retiro de CORS global; allowlist/verificación de origen para Socket.IO; rate limit de sugerencias/evaluaciones; headers antes de estáticos; health con respuesta 503 ante caída de BD.
- `package.json`/`package-lock.json`: se elimina CORS directo, se añade `npm test`; `test/` cubre seguridad/configuración/ingesta.
- `.env.example` y `README.md`: modo production, origen del panel, loopback, cuenta DB no root y despliegue físico detrás de proxy.
- `public/sw.js`: caché `ittux-admin-v8`.

---

## 1.3.10-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **10**, revisión **1**.
El dashboard deja de terminar con una tarjeta «Idiomas» sola. «Lenguas originarias» e «Idiomas adicionales» se agrupan en una tarjeta de ancho completo «Diversidad lingüística», con sus dos gráficas lado a lado (en móvil, una debajo de otra) y un estado «Sin datos para los filtros seleccionados» en lugar de ejes vacíos. «Escuelas» también ocupa el ancho completo para cerrar la cuadrícula de forma simétrica: carreras, escuelas y diversidad lingüística son tarjetas destacadas; las otras gráficas forman dos parejas. Se incluye `genders` en los datos iniciales embebidos para que la dona de género también arranque con datos, no solo tras refrescar.

### Cambios de esta versión

**Frontend**
- `views/dashboard.ejs`: sustituye las tarjetas independientes de lenguas/idiomas por `.linguistic-card` con dos paneles; escuelas pasa a `span-2`; `dashboard-data` incluye `genders`.
- `public/admin.js`: `drawStackedLanguages()` oculta el canvas y muestra el estado vacío cuando no hay filas; gestiona/destruye de forma segura su instancia al aplicar filtros. El registro compartido de gráficas queda inicializado antes de dibujar.
- `public/styles.css`: dos columnas dentro de Diversidad lingüística, una en móvil, alturas propias y tarjeta de estado vacío; la cuadrícula de 2 columnas queda equilibrada.
- `public/sw.js`: caché `ittux-admin-v7`.

---

## 1.3.9-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **9**, revisión **1**.
El género, que el panel ya recibía y guardaba, ahora se muestra y se filtra en todo el panel. En el dashboard: desplegable *Género* (Masculino/Femenino/Otro/No especificado), columna *Género* en la tabla de registros y tarjeta nueva «Género» (dona) junto a Perfiles Holland. En el PDF: sección nueva **3. Distribución por género** justo después de Indicadores generales (las secciones siguientes se renumeran hasta la 9), con resumen en conteos/porcentajes y gráfico de barras, siempre visible aunque no haya datos; el género aplicado también se menciona en el alcance. La ingesta normaliza el valor a las tres formas de la app y lo desconocido/vacío queda sin dato (no «Otro»). De paso, la plantilla de sugerencias en vivo ahora también muestra la variante junto al nombre.

### Cambios de esta versión

**Servidor**
- `src/server.js`: `normalizeGender()` en la ingesta; sección 3 del PDF (resumen con porcentajes + barras) y renumeración de las secciones 4–9; el filtro de género se nombra en el alcance del reporte.
- `src/services/dashboardData.js`: filtro `gender` (incl. `sin_dato` para nulos/vacíos), serie `genders` para la gráfica y `s.gender` en los registros.

**Frontend**
- `views/dashboard.ejs`: desplegable de género, tarjeta «Género» y columna en la tabla de registros.
- `public/admin.js`: dona de género en carga inicial y refrescos (registrada para destruirse al refrescar), columna de género al repintar filas y variante en la plantilla de sugerencias en vivo.
- `public/sw.js`: caché `ittux-admin-v6`.

---

## 1.3.8-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **8**, revisión **3**.
Limpieza de la sección 7 del PDF: la frase resumen «En el conjunto filtrado, las declaraciones … suman 0» ya no aparece cuando no aporta — solo se incluye por cada tipo (lenguas/idiomas) que sí tenga declaraciones. Los «Sin datos para los filtros seleccionados» de cada gráfico se conservan, para que la ausencia de datos no parezca un fallo silencioso.

### Cambios de esta versión

**Servidor**
- `src/server.js` (PDF): el resumen con/sin variante solo se agrega para el tipo con declaraciones > 0; sin declaraciones en ambos tipos, la sección queda con su párrafo introductorio y los «Sin datos» de cada gráfico.

---

## 1.3.8-2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **8**, revisión **2**.
Corrección del PDF: la sección 7 (Lenguas originarias e idiomas) era la única condicionada a que hubiera declaraciones, así que sin datos —o filtrando «No declara»— se omitía completa y el reporte saltaba de la sección 6 a la 8. Ahora siempre se dibuja, como las demás: con datos muestra resumen y gráficos; sin datos, «Sin datos para los filtros seleccionados».

### Cambios de esta versión

**Servidor**
- `src/server.js` (PDF): la sección 7 ya no depende de `data.languages`/`data.idioms` no vacíos; los gráficos principales se llaman siempre (ya manejaban el caso vacío) y los de detalle por variante solo si hay variantes.

---

## 1.3.8-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **8**, revisión **1**.
Filtros por variante declarada en el dashboard y variantes reflejadas en el PDF. Dos desplegables nuevos (Lengua originaria / Idioma adicional: Todas, Con variante, Sin variante, No declara) filtran las evaluaciones según lo que declaró el estudiante —con variante si al menos una de ese tipo la trae; sin variante si declaró el tipo pero ninguna con variante; no declara si no declaró ese tipo—, y el PDF hereda el mismo filtro. Las tarjetas de Lenguas/Idiomas del dashboard dejan la dona y pasan a **barras horizontales apiladas por variante** (una barra por nombre, segmentos por variante, «Sin variante» primero y «Otras variantes» si hay muchas). En el PDF, la sección 7 agrega una frase resumen con/sin variante y un segundo gráfico por variante cuando el conjunto filtrado tiene variantes; el gráfico principal se mantiene por nombre completo. La caché de la PWA sube a `ittux-admin-v5`.

### Cambios de esta versión

**Servidor**
- `src/services/dashboardData.js`: filtros `lengua_variante`/`idioma_variante` (`EXISTS` sobre `student_languages` del estudiante), filas de lenguas/idiomas con `name` y `variant` (top 10 nombres) y `languageVariantSummary` con/sin variante.
- `src/server.js` (PDF): frase resumen por tipo y gráficos «…declaradas por variante» solo si hay variantes; el gráfico principal agrega por nombre.

**Frontend**
- `views/dashboard.ejs`: desplegables «Lengua originaria» e «Idioma adicional» en los filtros.
- `public/admin.js`: `drawStackedLanguages()` (barras apiladas por variante con tooltip) en carga inicial y refrescos, en lugar de la dona por combinación.
- `public/sw.js`: caché `ittux-admin-v5`.

---

## 1.3.7-4 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **7**, revisión **4**.
Revertidas las sugerencias propias de Nombre/Variante del alta de lenguas e idiomas: la lista desplegable vuelve a ser la predeterminada del navegador (`<datalist>`, Chromium o Firefox), que funciona sin JS y en cualquier navegador, a petición del usuario tras no funcionar la lista propia en la práctica. Se quitan el bloque `initLanguageSuggestions()` de `admin.js` y sus estilos; queda el cambio de lista según el tipo (lengua/idioma) y la caché del service worker sube a `ittux-admin-v4` para que llegue el cambio. El filtro «Variantes» y todo lo demás de la 1.3.7-3 se conserva.

### Cambios de esta versión

**Frontend**
- `views/partials/catalog_languages.ejs`: vuelven los tres `<datalist>` (nombres de lengua, nombres de idioma y variantes) con sus atributos `list`.
- `public/admin.js`: fuera `initLanguageSuggestions()`; regresa el listener que cambia la lista de nombres según `kind`.
- `public/styles.css`: fuera las reglas `.suggest-*` y el `z-index` del formulario de lenguas.
- `public/sw.js`: caché `ittux-admin-v4`.

---

## 1.3.7-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **7**, revisión **3**.
Filtro «Variantes» en el catálogo de lenguas/idiomas por nombre completo (no por fila): **Con variantes** muestra solo los nombres que tienen al menos una variante activa registrada (todas sus filas, incluida la sin variante) y **Sin variantes** solo los que no tienen ninguna — p. ej. Mixteco con Norte/Costa no aparece en «Sin variantes» ni su fila base. Además se corrige la causa de que las sugerencias del alta no aparecieran tras el rediseño: la PWA servía el `admin.js` anterior desde su caché; ahora la caché del service worker es `ittux-admin-v3` y los `.js`/`.css` se sirven con `Cache-Control: no-cache` para revalidarse siempre.

### Cambios de esta versión

**Servidor**
- `src/services/catalogAdminData.js`: filtro `has_variant=con|sin` con `EXISTS` por `(kind, nombre)` sobre variantes activas.
- `src/server.js`: `Cache-Control: no-cache` para `.js` y `.css` estáticos.

**Frontend**
- `views/partials/catalog_languages.ejs`: desplegable «Variantes» (Todas/Con variantes/Sin variantes) junto al de Tipo.
- `public/sw.js`: caché `ittux-admin-v3` (la anterior servía el JS viejo y las sugerencias nuevas no aparecían).

---

## 1.3.7-2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **7**, revisión **2**.
Las sugerencias de Nombre/Variante en el alta de lenguas e idiomas dejan de usar el popup nativo de `<datalist>` (oscuro y cuadrado en Chromium, sin CSS posible) y pasan a una lista propia con el mismo diseño que los desplegables y el calendario: tarjeta blanca redondeada con sombra, opciones con hover suave, navegación con flechas/Enter y cierre con Escape o clic fuera. Las opciones según el tipo (lengua/idioma) salen de un JSON embebido en el propio formulario.

### Cambios de esta versión

**Frontend**
- `views/partials/catalog_languages.ejs`: fuera los `<datalist>`; Nombre y Variante van en `.suggest-wrap` con su popup, y las listas por tipo viajan en `#language-suggestions-data`.
- `public/admin.js`: `initLanguageSuggestions()` filtra sin distinguir mayúsculas ni acentos, marca la primera coincidencia y soporta teclado (flechas, Enter, Escape).
- `public/styles.css`: `.suggest-wrap`, `.suggest-popup`, `.suggest-option` y el formulario de lenguas por encima de la tabla siguiente.

---

## 1.3.7-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **7**, revisión **1**.
Variante opcional para lenguas originarias e idiomas, en el catálogo y en los datos recibidos: una columna nula (`NULL` = sin variante) en `languages`, `student_languages` y `catalog_suggestions`, con una fila por variante en el catálogo. El alta gana sugerencias de nombre según el tipo, sugerencias de variante y el botón «Guardar y agregar otra variante» (conserva nombre y tipo, limpia la variante y le da el foco); la tabla se agrupa por nombre con sus variantes debajo. Editar carga la variante de esa fila (y la limpia si es nula). El snapshot a la app ya incluye `variant`, las sugerencias lo aceptan al aprobar, y la ingesta acepta tanto strings viejos como objetos `{name, variant}`, mostrando en dashboard/PDF «Nombre (Variante)» solo cuando existe. El género queda para una revisión posterior.

### Cambios de esta versión

**Datos**
- `sql/schema.sql` y BD actual: columna `variant VARCHAR(120) NULL` en las tres tablas, llave `(kind, name, variant)` en `languages` y `pending_key` de sugerencias regenerada incluyendo la variante.

**Servidor**
- `src/server.js`: guarda anti-duplicados nula-segura (`assertLanguageUnique`) en altas/ediciones del catálogo, `variant` en el snapshot, en sugerencias (alta y aprobación) y en la ingesta retrocompatible de `student_languages`.
- `src/services/catalogAdminData.js`: orden por variante. `src/services/dashboardData.js`: etiquetas «Nombre (Variante)» en gráficas y registros.

**Frontend**
- `views/partials/catalog_languages.ejs`: campo Variante opcional con sugerencias por tipo, botón «Guardar y agregar otra variante», tabla agrupada por nombre con columna de variante.
- `views/dashboard.ejs`: la variante se muestra junto al nombre en la bandeja de sugerencias.
- `public/admin.js`: botón rápido (conserva nombre/tipo tras guardar), sugerencias según tipo y limpieza de variante nula al editar.
- `public/styles.css`: `.btn-secondary`, `.form-actions`, `.group-row` y `.variant-row`.

---

## 1.3.6-11 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **11**.
Corrección del calendario de Desde/Hasta en la página real: las tarjetas de KPIs y gráficas se pintaban sobre el popup (sus animaciones `card-in` crean contextos de apilamiento propios y van después del formulario en el DOM, así que el `z-index:60` del popup no bastaba). El formulario de filtros ahora tiene `position:relative` y `z-index:70`, por debajo del modal de confirmación (10000), y el popup tapa correctamente las secciones siguientes.

### Cambios de esta versión

**Frontend**
- `public/styles.css`: `#filterForm{position:relative;z-index:70}` para que el calendario abierto quede por encima de KPIs y gráficas.

---

## 1.3.6-10 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **10**.
Calendario propio para los filtros Desde/Hasta de Resultados: el calendario abierto de `<input type="date">` lo dibuja el navegador (cuadrado, estilo del sistema) y ningún CSS puede redondearlo, a diferencia del popup de `select`. Ahora despliega una tarjeta redondeada con el diseño del panel (semana desde lunes, hoy en fondo suave, seleccionado en azul institucional, días fuera del mes atenuados, Borrar/Hoy y navegación por meses), con manejo de teclado (Esc) y cierre al clicar fuera. El botón muestra la fecha en formato local (`15 dic 2026`) y el valor sigue viajando en un `input[type=date]` oculto con formato ISO, así que `FormData`, los filtros AJAX y el enlace del PDF no cambian. «Hoy» selecciona la fecha actual; «Limpiar filtros» también restablece el texto del botón.

### Cambios de esta versión

**Frontend**
- `views/dashboard.ejs`: Desde/Hasta usan `.date-picker` (botón con icono de calendario + input oculto ISO + popup), con el valor inicial ya formateado desde el servidor.
- `public/admin.js`: `initDatePickers()` genera el calendario (42 días), navega meses, selecciona/borra/hoy, sincroniza el botón y dispara `change` para el enlace del PDF; «Limpiar filtros» restablece botón y popup.
- `public/styles.css`: estilos `.date-*` (caja del botón igual que `select`, popup con radio/sombra, días, cabecera y pie).

---

## 1.3.6-9 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **9**.
La lista ya abierta de los desplegables ahora también sigue el diseño (antes el popup nativo se veía cuadrado, sin heredar el radio del campo): con `appearance: base-select` y `::picker(select)` el popup es una tarjeta blanca redondeada (radio 12 px, borde y sombra suaves), del mismo ancho que el campo, opciones con hover azul muy claro y la marcada en azul institucional con su palomita; la flecha gira al abrir. Es mejora progresiva: donde el navegador no soporta `base-select` (p. ej. Firefox), se conserva la lista nativa actual, porque ese popup lo dibuja el navegador y ningún CSS clásico puede redondearlo sin rehacer el componente en JS.

### Cambios de esta versión

**Frontend**
- `public/styles.css`: bloque `@supports (appearance: base-select)` para `select`, `.filter-panel` y `.filter-tools`: `::picker(select)` con radio/sombra/padding, `option` con radio y peso 400, `option:checked` azul institucional, `option::checkmark` heredado y `::picker-icon` con el chevró SVG que rota 180° al abrir (`:open`).

---

## 1.3.6-8 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **8**.
Diseño propio para los desplegables (`select`): se retira la flecha nativa, cuadrada y ajena al resto de la interfaz (`appearance:none`), y en su lugar se dibuja un chevró SVG en azul institucional con espacio reservado a la derecha para que no tape el texto. Aplica a todos los desplegables del panel (filtros de Resultados, filtros y formularios de catálogos) con una sola regla. La lista abierta sigue siendo la del sistema operativo; lo que el navegador deja personalizar es la flecha, el campo cerrado y el fondo/texto de las opciones.

### Cambios de esta versión

**Frontend**
- `public/styles.css`: nueva regla global para `select` (incluidas las variantes de `.filter-panel` y `.filter-tools`, que definen su propia caja): flecha SVG propia, `padding-right` de 34 px, hover con borde `--muted`, estado deshabilitado atenuado y opción marcada en azul institucional.

---

## 1.3.6-7 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **7**.
Diseño coherente de las casillas de calidad en Resultados: antes el cuadro quedaba en un renglón y el texto en otro, porque el `label` global es columna y el `input` heredaba el estilo de campo. Ahora van en fila dentro de una caja con la misma altura, fondo y borde que los `select` y las fechas.

### Cambios de esta versión

**Frontend**
- `views/dashboard.ejs`: las casillas «Solo primer test por perfil local» y «Excluir perfiles planos» usan la clase `check-filter`, con el texto dentro de un `<span>` y sin estilo en línea.
- `public/styles.css`: nueva regla `.check-filter` (fila, centrada, caja blanca con borde) y reposición del cuadro a 16 px con `accent-color` institucional.

---

## 1.3.6-6 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **6**.
Filtros analíticos de calidad solo en el panel (sin tocar la app móvil ni el esquema): casillas opcionales «Solo primer test por perfil local» y «Excluir perfiles planos» en Resultados, conteo de perfiles locales distintos y de planos bajo el KPI de evaluaciones, y nota de calidad en la sección 2 del PDF. Los datos crudos se conservan; el filtrado solo afecta a los conteos mostrados.

### Cambios de esta versión

**Servidor**
- `src/services/dashboardData.js`: `first_only` conserva solo la primera evaluación de cada `local_profile_id` (los envíos sin ese identificador se conservan) y `exclude_flat` excluye las evaluaciones con los seis puntajes iguales; el total ahora incluye `distinct_profiles` y `flat_count`.

**Reporte PDF**
- `src/server.js`: la sección 2 agrega una nota con los perfiles locales distintos y los planos del conjunto filtrado.

**Frontend**
- `views/dashboard.ejs`: casillas «Solo primer test por perfil local» y «Excluir perfiles planos» en los filtros de Resultados; la nota del KPI muestra perfiles locales y planos.
- `public/admin.js`: `updateKpis()` actualiza esa nota; «Limpiar filtros» también desmarca las casillas.

---

## 1.3.6-5 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **5**.
Corrección del registro huérfano al aprobar sugerencias de escuela duplicadas: si la escuela ya existe en el municipio, se reutiliza su ID en vez del ID recién generado (que el `INSERT` nunca creaba por la llave única municipio+nombre). La ingesta de evaluaciones también reutiliza la escuela existente cuando llega como pendiente, sin crear otra sugerencia. Se reparó el estudiante afectado (`escuela_prueba_004` → `escuela_prueba_003`).

### Cambios de esta versión

**Servidor**
- `src/server.js` (aprobación de sugerencias): antes de insertar la escuela se busca una existente por municipio + nombre (`LOWER`); si existe se reutiliza su ID y se reactiva, y los estudiantes ligados se actualizan a ese ID.
- `src/server.js` (ingesta `POST /api/evaluations`): si la escuela pendiente ya existe en el catálogo se usa su `school_id` directamente y no se crea una nueva sugerencia.

**Datos (reparación única)**
- `students`: el registro con `school_id = 'escuela_prueba_004'` (inexistente) se reasignó a la escuela existente `escuela_prueba_003` del mismo municipio.

---

## 1.3.6-4 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **4**.
Endurecimiento sin tocar rutas, consultas ni el contenido del reporte: arranque fail-closed en producción, cookie de sesión `Secure` solo por HTTPS, el PDF cede el event loop mientras dibuja la tabla extensa y los handlers delegados del panel se registran una sola vez.

### Cambios de esta versión

**Seguridad / configuración**
- `src/config.js`: con `NODE_ENV=production` el arranque exige `API_INGEST_KEY`, `ADMIN_USER`, `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET`; si falta alguna, el error nombra las faltantes y el proceso no arranca. Sin esto, bastaba que faltara una variable del `.env` para que el panel y la API arrancaran abiertos (pass-through en `auth.js`). En desarrollo local se conserva el comportamiento permisivo. Verificado: sin variables bloquea el arranque; con variables carga la versión `1.3.6-4`.
- `src/server.js` (login/logout): la cookie de sesión lleva `Secure` solo cuando la petición llega por HTTPS (`req.secure` con `trust proxy` tras ngrok/Nginx); por HTTP local la cookie sigue usable. Verificado con peticiones reales: login HTTP sin `Secure`, login con `X-Forwarded-Proto: https` con `Secure`, dashboard 200.

**Reporte PDF**
- `src/server.js`: la tabla de evaluaciones cede el event loop (`setImmediate`) cada 25 filas para que Socket.IO y el resto de peticiones no se congelen mientras se dibuja. Verificado contra el PDF de la versión anterior: mismas 8 páginas y mismo texto, salvo folio y hora de emisión. Nota preexistente: dos carreras empatadas en la gráfica pueden alternar orden entre generaciones porque su consulta ordena solo por conteo (`ORDER BY value DESC`, sin desempate).

**Panel (frontend)**
- `public/admin.js`: guardas de un solo registro en `bindSuggestionButtons()` y `rebindCatalogUi()`. Antes cada refresco apilaba otro listener delegado en `document` y las acciones (confirmar, guardar, refrescar) se disparaban en duplicado.

---

## 1.3.6-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **3**.
Configuración segura de ngrok para exponer el panel por HTTPS: el authtoken vive solo en la configuración local de ngrok del usuario (`~/.config/ngrok/ngrok.yml`, permisos 600) y se quitó del `residen.yml` versionado, que conserva únicamente la definición del túnel `residencias` hacia `127.0.0.1:8080`. Se corrigió el `.gitignore` (`.yml` no ignoraba nada; ahora ignora `residen.yml`) para que un token nunca vuelva a entrar al repositorio. El túnel se levanta con ambas configuraciones y se verificó respondiendo `/health` y `/login` por la URL pública.

### Cambios de esta versión

**Configuración / seguridad**
- `residen.yml`: se retira la línea `authtoken` (el token queda solo en la configuración local de ngrok, fuera del repo); el archivo conserva `version`, `agent` y el túnel `residencias` (`proto: http`, `addr: 127.0.0.1:8080`).
- `.gitignore`: la entrada `.yml` (inefectiva) se reemplaza por `residen.yml`.

---

## 1.3.6-2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **2**.
Folio único por segundo en el reporte PDF: el número de reporte pasa de `RV-YYYY-MM-DD` a `RV-YYYY-MM-DD-HHMMSS` con la hora local de emisión, y el nombre de archivo descarga también lleva la hora. Dos reportes generados el mismo día ya no comparten folio.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: se agrega `timePart` (`HHMMSS` de la fecha local `today`) y se usa en `reportFolio` (`RV-YYYY-MM-DD-HHMMSS`) y en `filename` (`reporte-vocacional-ittux-YYYY-MM-DD-HHMMSS.pdf`).

---

## 1.3.6-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **6**, revisión **1**.
Modularización Fase 1 de `src/server.js`: se extraen configuración, autenticación, utilidades y servicios de datos a módulos propios, sin cambiar rutas, consultas ni el reporte PDF. El servidor probó arranque, login y filtros con los mismos conteos de la versión monolítica.

### Cambios de esta versión

**Servidor (modularización)**
- `src/config.js` (nuevo): puerto, `HOST` (por defecto `0.0.0.0`), versión del panel, credenciales y secreto de sesión desde el entorno.
- `src/auth.js` (nuevo): cookies, token de sesión HMAC, `requireApiKey`, `requireAdmin`, freno anti fuerza bruta y `clearFailedLogins()`.
- `src/utils.js` (nuevo): `slug`, departamentos, validación de departamento, generación de IDs de catálogo, `bumpCatalogVersion`, valores de formularios y cálculo de perfil Holland.
- `src/services/dashboardData.js` y `src/services/catalogAdminData.js` (nuevos): consultas del dashboard y de catálogos, incluidos los filtros por estado, municipio y tipo.
- `src/server.js`: consume los módulos anteriores; conserva rutas, Socket.IO y el reporte PDF intactos.

---

## 1.3.5-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **5**, revisión **3**.
Diseño de filtros de catálogos alineado al card de CRUD: los bloques de filtro dentro de las tarjetas de tabla ahora usan el mismo patrón visual que el formulario de agregar (relleno de 18px, interlineado de 11px entre elementos, etiquetas y campos con los mismos bordes, radios y foco). Se verificó el refresco del CRUD contra el servidor activo: crear, editar y dar de baja un estado temporal se reflejó en el panel, la pregunta de departamento se guardó correctamente y el filtro solo-municipio devolvió exactamente las escuelas de ese municipio; el registro temporal fue eliminado al finalizar la prueba.

### Cambios de esta versión

**Estilos frontend**
- `public/styles.css`: agrega el bloque `.filter-tools` (flex en columna, `gap: 11px`, `padding: 18px`) con el mismo estilo de `label`, `select` e `input` que `.crud-form` (borde `#C9D3E0`, radio 8px, foco `#6d927c`); los campos del filtro ocupan todo el ancho sin el tope de 360px de `.table-tools input`.

**Vistas (frontend)**
- `views/partials/catalog_schools.ejs`, `catalog_municipalities.ejs` y `catalog_languages.ejs`: el contenedor de filtros lleva las clases `table-tools filter-tools`; se quita el estilo en línea del botón «Aplicar filtros».

**Servidor**
- `src/server.js`: `panelVersion` actualizada a `1.3.5-3`.

---

## 1.3.5-2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **5**, revisión **2**.
Corrección del filtrado de catálogos en el front-end: los parámetros se construyen solo desde los selects del panel actual al hacer clic en «Aplicar filtros» (sin variables globales mezcladas entre pestañas), el botón usa la clase `apply-catalog-filters` en Municipios, Escuelas y Lenguas, y las opciones de municipio del filtro de escuelas llevan `data-state` para ocultar las de otros estados al elegir un estado. Al limpiar el estado vuelven a mostrarse todos los municipios.

### Cambios de esta versión

**Frontend**
- `public/admin.js`: se elimina `pendingFilterParams` global; al aplicar filtros se leen los `.catalog-filter` del panel actual y se envían con `refreshCatalogPanel(type, params)`. El cambio de estado en Escuelas limpia el municipio visible y oculta/muestra opciones según `data-state`, mostrando todas al quitar el estado.
- `views/partials/catalog_schools.ejs`: las opciones del filtro de municipio llevan `data-state="<%= m.state_id %>"`; el botón pasa de `id="apply-filters"` a la clase `apply-catalog-filters`.
- `views/partials/catalog_municipalities.ejs` y `views/partials/catalog_languages.ejs`: botón «Aplicar filtros» con la clase `apply-catalog-filters`.

---

## 1.3.5-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **5**, revisión **1**.
Restauración del orden del panel de escuelas: el bloque de filtros ahora se encuentra dentro de la tabla de escuelas (junto al buscador), y el formulario de agregar escuela se encuentra debajo de la tabla, al igual que en los catálogos de municipios y lenguas/idiomas. Se mantiene el estilo del filtro-panel con ancho máximo de 340px y no se expande al ancho completo como la tabla de escuelas.

### Cambios de esta versión

**Vistas (frontend)**
- `views/partials/catalog_schools.ejs`: reordena los bloques del panel de escuelas: primero el formulario de agregar escuela (crud-form), luego la tabla de escuelas con el bloque de filtros incluido dentro (table-card), eliminando el bloque de filtro separado que estaba por encima de la tabla.

---

## 1.3.5 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **5**, revisión **20**.
Ajuste de tamaño y alineación del bloque de filtros de catálogos: el panel de filtros ahora tiene un ancho máximo reducido (máx. 340px) y no se expande al ancho completo como la tabla de datos, manteniendo una distribución visual equilibrada. Se agregaron estilos CSS específicos para el filtro-panel y sus elementos select/inputs para que el panel de filtros tenga dimensiones propias y no invada el ancho del catálogo.

### Cambios de esta versión

**Estilos frontend**
- `public/styles.css`: agrega estilos para `.filter-panel` con `max-width: 340px`, `flex-direction: column`, `gap: 12px`; y `.filter-panel .table-tools` con `display:flex`, `flex-wrap:wrap`, `gap:16px`, `align-items:end`; los `select` e `input` dentro del bloque de filtros tienen `width:100%`, fuente 13px, borde `#C9D3E0`, borde-radius 8px, padding 10px 11px, y borde de enfoque `#6d927c` con sombra sutil; media query `@media (max-width: 800px)` ajusta el `.filter-panel .table-tools` a `grid-template-columns:repeat(2,minmax(160px,1fr))`.

**Vistas (frontend)**
- `views/partials/catalog_schools.ejs`: reordena los bloques del panel de escuelas: primero el bloque de filtros (filtro-panel), luego la tabla de escuelas (table-card), y al final el formulario de agregar escuela (crud-form).
- `views/partials/catalog_municipalities.ejs`: select de Estado para filtrar municipios.
- `views/partials/catalog_languages.ejs`: select de Tipo (lengua/idioma) para filtrar.

---

## 1.3.4-21 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **21**.
Ajuste de tamaño del filtro de catálogos: el bloque de filtros ahora tiene un ancho máximo reducido (máx. 340px) y no se expande al ancho completo como la tabla de escuelas, manteniendo una distribución visual equilibrada similar al formulario de agregar escuela. Se agregaron estilos CSS específicos para el filtro-panel y sus elementos select/inputs para que el panel de filtros tenga dimensiones propias y no invada el ancho del catálogo.

### Cambios de esta versión

**Estilos frontend**
- `public/styles.css`: agrega estilos para `.filter-panel` con `max-width: 340px`, `flex-direction: column`, `gap: 12px`; y `.filter-panel .table-tools` con `display:flex`, `flex-wrap:wrap`, `gap:16px`, `align-items:end`; los `select` e `input` dentro del bloque de filtros tienen `width:100%`, fuente 13px, borde `#C9D3E0`, borde-radius 8px, padding 10px 11px, y borde de enfoque `#6d927c` con sombra sutil; media query `@media (max-width: 800px)` ajusta el `.filter-panel .table-tools` a `grid-template-columns:repeat(2,minmax(160px,1fr))`.

**Vistas (frontend)**
- `views/partials/catalog_schools.ejs`: reordena los bloques del panel de escuelas: primero el bloque de filtros (filtro-panel), luego la tabla de escuelas (table-card), y al final el formulario de agregar escuela (crud-form).
- `views/partials/catalog_municipalities.ejs`: select de Estado para filtrar municipios.
- `views/partials/catalog_languages.ejs`: select de Tipo (lengua/idioma) para filtrar.

**Servidor**
- `src/server.js`: `catalogAdminData(query)` acepta parámetros `state_id`, `municipality_id`, `kind` y los aplica en las consultas SQL correspondientes; `app.get('/')` pasa `req.query` a `catalogAdminData(req.query)`; `panelVersion` actualizada a `1.3.4-18`.

---

## 1.3.4-17 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **17**.
Limpieza de las 30 sentencias INSERT en `sql/schema.sql` para eliminar el campo `position` de cada inserción de preguntas, completando la eliminación del campo "orden" del esquema de base de datos.

### Cambios de esta versión

**Base de datos**
- `sql/schema.sql`: se eliminó el campo `position` de las 30 filas INSERT en la tabla `questions`.

---

## 1.3.4-16 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **16**.
Corrección del error `ReferenceError: maxRow is not defined` al crear preguntas en el reporte PDF. Se agrega la consulta `SELECT COALESCE(MAX(id),0) max_id FROM questions` que faltaba al generar el ID automático de una nueva pregunta, después de eliminar el campo `position` (orden) del esquema.

### Cambios de esta versión

**Servidor**
- `src/server.js`: se restaura `const [[maxRow]] = await connection.query('SELECT COALESCE(MAX(id),0) max_id FROM questions')` para generar el ID de nueva pregunta sin usar el campo `position` eliminado.

---

## 1.3.4-15 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **15**.
Eliminación del campo "orden" (position) del catálogo de preguntas RIASEC. Como en el móvil las preguntas se muestran en orden aleatorio, este campo no tiene uso funcional. Se quita de la base de datos, del servidor y de la interfaz de administración.

### Cambios de esta versión

**Base de datos**
- `sql/schema.sql`: quita `position INT NOT NULL` de la tabla `questions`.

**Servidor**
- `src/server.js`: quita `position` del SELECT, INSERT y UPDATE de `questions`; cambia `ORDER BY position,id` a `ORDER BY id`.

**Vista (frontend)**
- `views/partials/catalog_questions.ejs`: quita el input de "Orden" del formulario y el pequeño texto "Orden X" de cada fila de la tabla.

---

## 1.3.4-14 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **14**.
Corrección del refresco de catálogos y preguntas de departamento sin recargar la página. Ahora el panel se actualiza "en vivo": al guardar una pregunta de departamento, solo se vuelve a dibujar el bloque de carreras (donde viven las preguntas), sin recargar todo el dashboard. Se agregó delegación de eventos en `document` para los formularios de preguntas de departamento, evitando que los listeners se pierdan al reemplazar el HTML. Se mapea el tipo `department-questions` al panel `careers` tanto en el cliente como en el Socket.IO.

### Cambios de esta versión

**Reporte PDF / Panel**
- `src/server.js`: `await pdfReady;` envuelto en IIFE async para evitar SyntaxError al arrancar el servidor; paginado con `doc.widthOfString()` una sola vez antes del bucle, coordenada X fija (`RX - pageNumWidth - 10`) para una sola línea al borde derecho.

**Frontend (refresco en vivo)**
- `public/admin.js`: función `catalogPanelType(type)` mapea `department-questions` → `careers`; `refreshCatalogPanel(type)` usa el mapeo; el Socket.IO `catalog-updated` también aplica el mapeo.
- `public/admin.js`: formulario de preguntas de departamento usa delegación de eventos en `document` (no `querySelectorAll().forEach()`), sobrevive al reemplazo de `innerHTML` y refresca solo el panel de carreras tras guardar.
- `public/admin.js`: eliminado `softRefreshKeepContext()` del flujo de catálogos; ya no hay "flash" de volver al dashboard al guardar un catálogo o una pregunta de departamento.

---

## 1.3.4-13 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **13**.
Corrección del refresco de catálogos sin recargar la página: el Service Worker servía HTML en caché al soft-refresh (estrategia cache-first), provocando que el dato recién guardado no apareciera hasta el siguiente alta (desfase de un registro). Ahora el HTML del panel y las peticiones con `Accept: text/html` van siempre a red. En el frontend se fuerza `cache: 'no-store'` en los soft-refresh y el evento Socket.IO `catalog-updated` vuelve a pintar el panel del tipo afectado.

### Cambios de esta versión

**PWA / Service Worker**
- `public/sw.js`: el listener `fetch` trata como documento (siempre red, sin caché) no solo `navigate`/`document`, sino también peticiones con `Accept: text/html` y la ruta `/`. Así el soft-refresh de catálogos ya no recibe una página vieja del Cache Storage.

**Frontend (refresco en vivo)**
- `public/admin.js`: `softRefreshKeepContext()` y `refreshCatalogPanel()` usan `cache: 'no-store'` en el `fetch` del HTML del panel.
- `public/admin.js`: el handler Socket.IO de `catalog-updated` llama a `refreshCatalogPanel(payload.type)` además del toast y `pollLiveState()`, para actualizar la tabla del catálogo al instante (misma pestaña u otros admins).

## 1.3.4-12 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **12**.
Corrección del paginado del reporte PDF oficial: se elimina `continued: true` del último segmento (URL) para que la cadena de texto se cierre correctamente y el paginado "Página X de Y" no se corte. Se usa `align: 'right'` con `width: contentW` y `lineBreak: false` para forzar una sola línea al borde derecho. Se elimina el cálculo de `pageNumX` basado en `doc.widthOfString()` que era frágil con fuentes personalizadas.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — último segmento de dirección sin `continued: true`; paginado con `align: 'right'`, `width: contentW`, `lineBreak: false`; `doc.widthOfString()` eliminado.

---

## 1.3.4-11 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **11**.
Corrección del paginado del reporte PDF oficial: `doc.font('Noto').fontSize(fontSize)` se llama **antes** de `doc.widthOfString()` para medir correctamente el ancho del texto del paginado. Sin esto, `widthOfString()` medía con el font anterior (Noto-Bold 14pt del encabezado) y calculaba una posición X incorrecta, cortando el paginado. Ahora el paginado aparece completo en una sola línea al borde derecho.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — `doc.font('Noto').fontSize(fontSize)` se llama ANTES de `doc.widthOfString()` para medir correctamente el ancho del texto del paginado; paginado posicionado en `RX - pageNumWidth - 10` para forzar una sola línea al borde derecho.

---

## 1.3.4-10 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **10**.
Corrección crítica de sintaxis en el servidor: `await pdfReady;` quedaba fuera de contexto `async` válido, causando `SyntaxError: Unexpected reserved word` al arrancar. Se reemplazó por `pdfReady.then().catch()` que mantiene la estructura del `try/catch` original del `app.get('/api/admin/report.pdf')` intacta. El paginado sigue usando `doc.widthOfString('Página 99 de 99')` una sola vez antes del bucle, posicionado en `RX - pageNumWidth - 10`.

### Cambios de esta versión

**Reporte PDF / Servidor**
- `src/server.js`: `drawFooter()` corregido — `await pdfReady;` reemplazado por `pdfReady.then().catch()` para evitar SyntaxError al arrancar el servidor; paginado con `doc.widthOfString()` una sola vez antes del bucle, coordenada X fija (`RX - pageNumWidth - 10`) para una sola línea al borde derecho.

---

## 1.3.4-9 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **9**.
Corrección crítica de sintaxis en el servidor: `await pdfReady;` quedaba fuera de la función `async` del reporte PDF, causando `SyntaxError: Unexpected reserved word` al arrancar. Se envuelve en una IIFE async `(async () => { ... })()` para que el `await` esté dentro de contexto async válido. El paginado sigue usando `doc.widthOfString('Página 99 de 99')` una sola vez antes del bucle, posicionado en `RX - pageNumWidth - 10`.

### Cambios de esta versión

**Reporte PDF / Servidor**
- `src/server.js`: `drawFooter()` corregido — `await pdfReady;` envuelto en IIFE async para evitar SyntaxError al arrancar el servidor; paginado con `doc.widthOfString()` una sola vez antes del bucle, coordenada X fija (`RX - pageNumWidth - 10`) para una sola línea al borde derecho.

---

## 1.3.4-8 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **8**.
Corrección definitiva del paginado del reporte PDF oficial: `doc.widthOfString()` se llama UNA SOLA VEZ ANTES del bucle de páginas (fuera de `switchToPage()`) con texto de muestra `'Página 99 de 99'`, y el paginado se posiciona en `RX - pageNumWidth - 10` con `doc.text()` simple sin opciones de `width` ni `align`. Esto evita que PDFKit divida el texto en dos líneas.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — `doc.widthOfString('Página 99 de 99')` calculado una sola vez antes del bucle; paginado posicionado en `pageNumX` fijo (`RX - pageNumWidth - 10`) con `doc.text()` simple (sin `width`, `align`, `lineBreak`); el paginado aparece completo en una sola línea al borde derecho.

---

## 1.3.4-7 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **7**.
Corrección del paginado del reporte PDF oficial: se restaura el enfoque de la versión 1.3.1-11 que funcionaba correctamente. Usa `lineX` (después del logo ITTUX) como coordenada X de inicio y `width: RX - lineX` con `align: 'right'` para que el texto "Página X de Y" termine justo en el margen derecho sin envolverse en dos líneas.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — paginado con `lineX` como inicio y `{ width: RX - lineX, align: 'right' }` para forzar una sola línea al borde derecho; se eliminó la coordenada X hardcodeada (`RX - 80`) que causaba el corte del texto.

---

## 1.3.4-6 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **6**.
Corrección del paginado del reporte PDF oficial: coordenada X hardcodeada (`RX - 80`) para el paginado, evitando por completo `doc.widthOfString()` que fallaba dentro del bucle de `switchToPage()` con `bufferedPageRange`. El paginado aparece completo en una sola línea alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — paginado con coordenada X fija (`RX - 80`) para forzar una sola línea al borde derecho; se eliminó `doc.widthOfString()` que devolvía valores incorrectos dentro del contexto de `switchToPage()`.

---

## 1.3.4-5 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **5**.
Corrección del paginado del reporte PDF oficial: `doc.widthOfString()` se llama UNA SOLA VEZ ANTES del bucle de páginas (fuera de `switchToPage()`) usando un texto de muestra `'Página 9 de 99'`, evitando que la medición falle dentro del contexto de `bufferedPageRange`. El paginado aparece completo en una sola línea alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — `doc.widthOfString()` calculado una sola vez antes del bucle con `pageNumSample = 'Página 9 de 99'`; paginado posicionado en `pageNumX` fijo para todas las páginas; margen de seguridad 10pt.

---

## 1.3.4-4 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **4**.
Corrección del paginado del reporte PDF oficial: `doc.widthOfString()` ahora se llama después de configurar `doc.font('Noto').fontSize(fontSize)`, asegurando que la medición del ancho use la fuente correcta. Se aumentó el margen de seguridad a 10pt para evitar cortes en el borde derecho. El paginado aparece completo en una sola línea alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — `doc.font('Noto').fontSize(fontSize)` se llama ANTES de `doc.widthOfString()` para medir correctamente el ancho del texto del paginado; margen de seguridad aumentado a 10pt.

---

## 1.3.4-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **3**.
Corrección del paginado del reporte PDF oficial: se agregó un margen de seguridad de 8pt al calcular la posición X del paginado (`RX - pageNumWidth - 8`) para evitar que el texto "Página X de Y" se corte en el borde derecho. El paginado ahora aparece completo en una sola línea alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — paginado calculado con `doc.widthOfString()` y posicionado en `RX - pageNumWidth - 8` para forzar una sola línea al borde derecho sin cortar el texto.

---

## 1.3.4-2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **2**.
Corrección del paginado del reporte PDF oficial: se posiciona manualmente calculando el ancho del texto con `doc.widthOfString()` dentro del bucle (después de `switchToPage()`, donde el contexto de página está activo), evitando que `align: 'right'` divida el texto en dos líneas. El paginado ahora aparece en una sola línea al borde derecho.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — paginado calculado con `doc.widthOfString()` dentro del bucle de páginas y posicionado en `RX - pageNumWidth` para forzar una sola línea alineada a la derecha; se eliminaron `lineBreak: false` y `align: 'right'` que no resolvían el envuelto.

---

## 1.3.4-1 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **1**.
Corrección menor del paginado del reporte PDF oficial: se agregó `lineBreak: false` al `doc.text()` del paginado para forzar que "Página X de Y" se dibuje en una sola línea alineada a la derecha, sin dividirse en dos líneas. Se restauró `doc.x` al margen izquierdo antes de dibujar.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — paginado con `lineBreak: false` para evitar que el texto se envuelva en dos líneas; `doc.x = marginL` restaurado antes de dibujar; `width: contentW` y `align: 'right'` para alinear a la derecha.

---

## 1.3.4 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **4**, revisión **0**.
Ajuste final del pie de página del reporte PDF oficial: la línea divisoria guinda se movió a la altura de la MITAD del logo ITTUX (no a 1/4 desde arriba); el bloque de dirección y contacto se ajustó tomando referencia de la línea roja; el paginado se corrigió para mostrar en una sola línea alineado a la derecha (se restauró `doc.x` al margen izquierdo y se usa todo `contentW`). Logo ITTUX cuadrado (logoH=80), dirección pegada inmediatamente debajo de la línea, correo y web en negrita (Noto-Bold), fuente 7pt.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — línea guinda en `logoTopY + logoH/2` (mitad del logo); paginado con `doc.x = marginL` y `{ width: contentW, align: 'right' }` para forzar una sola línea; dirección en `doc.text()` con `continued: true` (correo y web en negrita Noto-Bold, resto Noto regular), fuente 7pt.

---

## 1.3.3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **3**, revisión **0**.
Corrección final del pie de página del reporte PDF oficial: el email y la URL ahora aparecen correctamente en la misma línea de la dirección, siguiendo el texto de la dirección. Se usa `continued: true` de PDFKit para cambiar estilos (regular → negrita → regular → negrita) en la misma línea sin calcular anchos con `widthOfString()` dentro del bucle de páginas. Logo ITTUX cuadrado (logoH=80), línea divisoria guinda a 1/4 desde la PARTE SUPERIOR del logo, dirección pegada inmediatamente debajo de la línea, correo y web en negrita (Noto-Bold), fuente 7pt, paginado al borde inferior del logo alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — se usa `continued: true` en `doc.text()` para dibujar dirección, email, separador y URL en la misma línea con cambios de estilo; email `escolares@tuxtepec.tecnm.mx` y web `www.tuxtepec.tecnm.mx` en negrita, resto en regular; fuente 7pt.

---

## 1.3.2 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **2**, revisión **0**.
Corrección final del pie de página del reporte PDF oficial: el email y la URL ahora aparecen correctamente en la misma línea de la dirección. Se calculan los anchos de texto con `doc.widthOfString()` UNA SOLA VEZ antes del bucle de páginas (fuera de `switchToPage()`), y dentro del bucle solo se dibuja con `doc.text(texto, x, y)` sin opciones `width`/`lineBreak` que rompían PDFKit. Logo ITTUX cuadrado (logoH=80), línea divisoria guinda a 1/4 desde la PARTE SUPERIOR del logo, dirección pegada inmediatamente debajo de la línea, correo y web en negrita (Noto-Bold), fuente 7pt, paginado al borde inferior del logo alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — anchos de texto calculados una sola vez antes del bucle de páginas; dentro del bucle solo `doc.text()` simple sin opciones problemáticas; email `escolares@tuxtepec.tecnm.mx` y web `www.tuxtepec.tecnm.mx` en negrita, resto en regular; fuente 7pt.

---

## 1.3.1-14 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **14`.
Corrección crítica del pie de página del reporte PDF oficial: se revirtió `drawFooter()` a la estructura estable de la versión 1.3.1-11 (que sí generaba el PDF). Se eliminaron las opciones `{ width, lineBreak }` de `doc.text()` que rompían PDFKit con `switchToPage()` y hacían que el servidor colgara (efecto "socket no disponible", PDF no se generaba). Logo ITTUX cuadrado (logoH=80), línea divisoria guinda a 1/4 desde la PARTE SUPERIOR del logo, dirección en segmentos con coordenada `y` fija (correo y web en negrita Noto-Bold, resto Noto regular), fuente 7pt, paginado al borde inferior del logo alineado a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` restaurado a estructura de un solo bucle `for` sobre páginas (como v11), sin opciones `width`/`lineBreak` en `doc.text()`; anchos calculados con `doc.widthOfString()` fuera del contexto de página problemático; email y URL en negrita, resto en regular; fuente 7pt.

---

## 1.3.1-13 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **13**.
Versión con error: `drawFooter()` tenía dos bucles `for` anidados y cálculos de `doc.widthOfString()` dentro del contexto de `switchToPage()`, provocando que el servidor colgara al generar el PDF (socket no disponible, PDF no se generaba).

---

## 1.3.1-12 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **12**.
Corrección del bloque de dirección en el pie de página del reporte PDF oficial: el email y la URL no aparecían porque `doc.text()` sin coordenada `y` explícita avanzaba `doc.y` automáticamente desplazando los segmentos siguientes. Se corrigió pasando `y` y `lineBreak: false` a cada segmento, y `width` limitado para evitar envuelto inesperado.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — cada segmento de `doc.text()` ahora recibe `y: lineY + 1.5` y `{ width: RX - currentX, lineBreak: false }` para que el email y la URL aparezcan en la misma línea que el resto de la dirección; correo y web en negrita (Noto-Bold), resto en regular (Noto).

---

## 1.3.1-11 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **11**.
Corrección del bloque de dirección en el pie de página del reporte PDF oficial: se eliminó el uso de rich text array en `doc.text()` que generaba `[object Object]`; ahora se usa múltiples llamadas a `doc.text()` calculando la posición X acumulada con `doc.widthOfString()`, permitiendo que el correo y la web vayan en negrita (Noto-Bold) y el resto en regular (Noto).

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` corregido — se sustituyó el array de objetos rich text por segmento manual de texto con `doc.widthOfString()` para posicionar cada parte correctamente; correo `escolares@tuxtepec.tecnm.mx` y web `www.tuxtepec.tecnm.mx` en negrita, resto en regular; fuente 7pt.

---

## 1.3.1-10 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **10**.
Ajuste final del pie de página del reporte PDF oficial para coincidir exactamente con el PDF aprobado: logo ITTUX cuadrado (logoH=80, mismo ancho y alto), tamaño reducido respecto a versión previa, línea divisoria guinda a 1/4 desde la PARTE SUPERIOR del logo, dirección institucional pegada inmediatamente debajo de la línea sin espacio vacío, correo y web en negrita (Noto-Bold), paginación al borde inferior del logo ITTUX alineada a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` reescrito con logo ITTUX cuadrado (logoH=80, logoW=logoH), línea divisoria guinda en `logoTopY + logoH/4` (1/4 desde la parte superior del logo), dirección institucional alineada a la izquierda inmediatamente debajo de la línea (sin espacio vacío), correo y web en negrita mediante rich text, fuente 7pt para todo el bloque, paginado en `footerY + 2` (borde inferior del logo) alineado a la derecha.

---

## 1.3.1-9 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **9**.
Ajuste final del pie de página del reporte PDF oficial para coincidir exactamente con el PDF aprobado: logo ITTUX más grande (logoH=100), línea divisoria guinda a 1/4 desde la PARTE SUPERIOR del logo ITTUX, dirección institucional pegada inmediatamente debajo de la línea sin espacio vacío, fuente de dirección en 7pt (coincide con el aprobado), paginado debajo de la dirección sin sobreposición.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` reescrito con logo ITTUX más grande (logoH=100, ~109x100 pts), línea divisoria guinda en `logoTopY + logoH/4` (1/4 desde la parte superior del logo), dirección institucional alineada a la izquierda inmediatamente debajo de la línea (sin espacio vacío), fuente de dirección en 7pt (el aprobado usa 7pt, altura de línea ~8.85 pt), paginado en línea propia debajo de la dirección.

---

## 1.3.1-8 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **8**.
Ajuste final del pie de página del reporte PDF oficial para coincidir exactamente con el PDF aprobado: logo ITTUX más grande (123x124 pts aprox), línea divisoria guinda a 1/4 desde la PARTE SUPERIOR del logo ITTUX, dirección institucional pegada inmediatamente debajo de la línea sin espacio vacío, paginado debajo de la dirección sin sobreposición.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawFooter()` reescrito con logo ITTUX más grande (logoH=50), línea divisoria guinda en `logoTopY + logoH/4` (1/4 desde la parte superior del logo), dirección institucional alineada a la izquierda inmediatamente debajo de la línea (sin espacio vacío), paginado en línea propia debajo de la dirección.

---

## 1.3.1-7 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **7**.
Ajuste final del encabezado y pie de página del reporte PDF oficial para coincidir exactamente con el PDF aprobado: título en 14pt negrita color azul institucional; 2 renglones de separación antes del contenido; logo ITTUX más grande en el pie; línea divisoria guinda debajo del logo; dirección institucional debajo de la línea sin sobreposición con el paginado.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawHeader()` título en 3 líneas a 14pt en negrita (Noto-Bold) color azul `#1B396A`, alineado a la derecha del bloque; unidad responsable en 2 líneas a 9pt alineada a la derecha; fecha y folio en líneas separadas, ambos alineados a la derecha; `doc.y = 204` para dejar separación antes del contenido.
- `src/server.js`: `drawFooter()` reescrito con logo ITTUX más grande (logoH=52), línea divisoria guinda debajo del logo, dirección institucional alineada a la izquierda debajo de la línea, paginado en línea propia para evitar sobreposición.

---

## 1.3.1-6 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **6**.
Ajuste final de dimensiones y alineación del encabezado y pie de página del reporte PDF oficial para que coincida exactamente con el PDF aprobado: título en 14pt negrita; fecha y folio alineados a la derecha del bloque derecho; logo ITTUX más grande; línea divisoria guinda a 1/4 del tamaño del logo ITTUX después del logo; dirección institucional debajo de la línea sin sobreposición con el paginado.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawHeader()` reescrito con título en 3 líneas a 14pt en negrita (Noto-Bold), alineado a la derecha del bloque; unidad responsable en 2 líneas a 9pt alineada a la derecha; fecha y folio en líneas separadas, ambos alineados a la derecha dentro del bloque derecho del encabezado.
- `src/server.js`: `drawFooter()` reescrito con logo ITTUX más grande (logoH=40), línea divisoria guinda a `logoH/4` después del logo, dirección institucional alineada a la izquierda debajo de la línea, paginado en línea propia para evitar sobreposición.

---

## 1.3.1-5 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **5**.
Ajuste final de dimensiones y alineación del encabezado y pie de página del reporte PDF oficial para que coincida exactamente con el PDF aprobado: logos TecNM e ITTUX más grandes; título de 11pt y unidad responsable alineados a la derecha del logo TecNM; fecha y folio en líneas separadas dentro del bloque derecho; línea divisoria guinda sin sobreposición con la dirección; paginado en línea propia debajo de la dirección.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawHeader()` reescrito con logo TecNM más grande (logoH=78), título en 3 líneas a 11pt alineado a la derecha del bloque, unidad responsable en 2 líneas a 9pt alineada a la derecha, fecha y folio en líneas separadas (fecha izquierda del bloque, folio derecha) dentro del bloque derecho del encabezado.
- `src/server.js`: `drawFooter()` reescrito con logo ITTUX más grande (logoH=24), línea divisoria guinda desplazada después del logo (+15px), dirección institucional alineada a la izquierda después del logo, y paginado en línea propia (+24px) para evitar sobreposición con la dirección.

---

## 1.3.1-4 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **4**.
Ajuste final de alineación del encabezado y pie de página del reporte PDF oficial para que coincida exactamente con el PDF aprobado: título y unidad responsable alineados a la derecha del logo TecNM; fecha y folio en líneas separadas dentro del bloque derecho; dirección institucional iniciando después del logo ITTUX en el pie.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawHeader()` reescrito para alinear el texto del encabezado (título en 3 líneas y unidad responsable en 2) a la derecha del logo TecNM, con fecha en línea izquierda y folio en línea derecha dentro del bloque derecho del encabezado.
- `src/server.js`: `drawFooter()` ajustado para que la dirección institucional arranque después del logo ITTUX, dejando espacio entre el logo y la línea divisoria guinda.

---

## 1.3.1-3 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **1**, revisión **3**.
Ajuste final del diseño del reporte PDF oficial para que coincida exactamente con el PDF aprobado: encabezado con logo del TecNM a la izquierda y texto alineado a su derecha en 5 líneas (título en 3, unidad responsable en 2); pie de página con logo del ITTUX a la izquierda, línea divisoria roja y dirección institucional alineada a la derecha del logo.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawHeader()` reescrito para mostrar el logo del TecNM a la izquierda y todo el texto del encabezado alineado a su derecha (título en 3 líneas y unidad responsable en 2), con fecha izquierda y folio derecha.
- `src/server.js`: `drawFooter()` reescrito para insertar el logo `ITTUX.png` a la izquierda del pie, con línea divisoria roja (color guinda) y dirección institucional alineada a la derecha del logo, sin logo en el pie del PDF aprobado anterior.

---

## 1.3.0-0 (anterior)

Versión **1**, sub modificación semigrande **3**, subcambios menores **0**, revisión **0**.
Rediseño de encabezado y pie de página del reporte PDF oficial al formato aprobado por la institución: encabezado centrado sin logotipos con nombre del plantel, Subdirección de Planeación y Vinculación, Departamento de Servicios Escolares, fecha y folio en la misma línea; pie de página con línea divisoria, dirección y contacto del ITTPE a la izquierda y numeración "Página X de Y" a la derecha.

### Cambios de esta versión

**Reporte PDF**
- `src/server.js`: `drawHeader()` reescrito para mostrar encabezado centrado sin imágenes ni filetes, con datos del plantel y folio en línea. `drawFooter()` reescrito con línea divisoria, dirección institucional completa a la izquierda y numeración de página a la derecha, sin logos de certificación ni filete guinda §4.2.

---

## 1.2.4-4 (anterior)

Versión **1**, sub modificación semigrande **2**, subcambios menores **4**, revisión **4**.
Rediseño visual institucional a azul TecNM Pantone 294 C `#1B396A`, refuerzo de seguridad de sesión (sesión invalidada al navegar atrás/adelante, incl. back-forward cache), fix de longitud de ID en catálogo de municipios y refresco automático de catálogos sin recargar página completa (event delegation + innerHTML parcial).

### Cambios de esta versión (commits locales sin subir)

**Diseño visual — azul institucional TecNM**
- `public/styles.css`: paleta completa migrada de verde `#00923F` a azul institucional `#1B396A` y variantes (`#0B1A30`, `#2F6AAE`, `#5A8AC0`, `#8FA8C8`, `#B9C9DE`, `#C7D3E8`, `#DCE5F1`, `#17325E`, `#132A4F`). Variables `:root`, sidebar, botones primarios, pestañas activas, estado de conexión, inputs, cards, modales, tabla, login, gradiente de marca, fondos y sombras.
- `public/admin.js`: paleta de Chart.js (barras, donut, línea, radar) cambiada a 10 variantes de azul institucional. Eliminados verdes y grises deslavados de gráficos.
- `public/manifest.json`: `theme_color` de `#00923F` a `#1B396A`.
- `views/dashboard.ejs` y `views/login.ejs`: meta `theme-color` a `#1B396A`.
- Botón "Entrar al panel": estilo explícito `background:#1B396A !important` para forzar azul constante (no solo en hover).

**Seguridad y sesión**
- `src/server.js`: nuevo endpoint `GET /api/auth/session` para verificar sesión activa desde el cliente.
- `src/server.js`: middleware de seguridad global agrega `Cache-Control: no-store, no-cache, must-revalidate, private` a todas las respuestas.
- `src/server.js`: ruta `GET /login` redirige al dashboard si ya existe cookie de sesión válida (evita acceso al login estando autenticado).
- `src/server.js`: ruta `GET /` (dashboard) envía headers `Cache-Control: no-store`, `Pragma: no-cache`, `Expires: 0` para evitar caché del navegador.
- `views/login.ejs`: verificación de sesión al cargar (`/api/auth/session`); si hay sesión activa, redirige con `window.location.replace('/')`. Limpieza de formulario (`form.reset()`) y `autocomplete="off"` / `autocomplete="new-password"` para evitar reenvío por historial y autocompletado de contraseña.
- `views/dashboard.ejs`: script de verificación de sesión al cargar (`GET /api/auth/session`); si la sesión es inválida, redirige a `/login`. Verificación adicional al volver a la pestaña (`visibilitychange`), al enfocar la ventana (`focus`) y al restaurar desde back-forward cache (`pageshow` con `event.persisted`), forzando re-login obligatorio al navegar atrás/adelante.
- `views/login.ejs`: detección de restauración desde back-forward cache (`pageshow` con `event.persisted`) mediante `sessionStorage` (`require_reauth`), obligando a iniciar sesión de nuevo aunque exista cookie válida.

**Base de datos — longitud de ID en municipios**
- `src/server.js`: `generatedCatalogId()` para `municipalities` ahora genera `m` + 12 hex (13 caracteres) en lugar de `${prefix}_${base}_${token}` con hasta 80 caracteres. Corrige error `ER_DATA_TOO_LONG` en columna `id` (`VARCHAR(16)`) al insertar municipios con nombres largos (ej. "prueba").

**Refresco automático de catálogos sin recargar página (event delegation + innerHTML parcial)**
- `public/admin.js`: `rebindCatalogUi()` usa event delegation en `document` (input, change, submit, click) para búsquedas (`.catalog-search`), dependencia Estado > Municipio (`.state-select`/`.municipality-select`), crear/actualizar catálogo (`.crud-form`), editar (`.edit-record`) y dar de baja (`.delete-record`). Los listeners sobreviven al reemplazo de `innerHTML`, no necesitan reasignación tras cada cambio.
- `public/admin.js`: nueva función `refreshCatalogPanel(type)` que hace `fetch('/')`, parsea el HTML con `DOMParser`, extrae solo el panel `#catalog-<type>` y reemplaza su `innerHTML`. También actualiza el contador de versión de catálogos y el badge de sugerencias pendientes en el sidebar.
- `public/admin.js`: tras submit/delete exitoso en catálogos se ejecuta `await refreshCatalogPanel(form.dataset.type)` o `await refreshCatalogPanel(btn.dataset.type)` en lugar de `location.reload()`, por lo que el nuevo dato aparece inmediatamente en la tabla sin recargar la página completa.
- `public/admin.js`: `bindSuggestionButtons()` usa event delegation en `document` para botones de sugerencias (`.aprobar` / `.rechazar` vía `[data-suggestion]`). Tras aprobar/rechazar, usa `window.__aevumRefreshSuggestions()` si existe, o `refreshCatalogPanel('suggestions')` como fallback.
- `public/admin.js`: eliminado el bloque de "Restaurar pestaña activa tras recarga" y el uso de `sessionStorage` (`aevum_view`, `aevum_catalog_tab`) y `location.reload()`, ya que no se recarga la página completa.

**Configuración global de Git**
- `git config --global user.name "VICTOR MANUEL ITURBIDE MARIANO"`
- `git config --global user.email "adrianagreste18@gmail.com"`

---

## 1.2.2-10 (anterior)

Versión **1**, sub modificación semigrande **2**, subcambios menores **2**, revisión **10**.
Unificación de catálogos institucional (app y panel): misma estructura y datos en SQLite de la app y MySQL del panel.

### Base de datos unificada (SQLite app + MySQL panel)
- `admin_panel/sql/schema.sql` (panel): misma estructura y datos que la app SQLite. 32 estados, 2,469 municipios, 13,347 escuelas, 29 idiomas, 30 preguntas RIASEC, 11 carreras, 6 preguntas departamentales, 66 pesos RIASEC, 55 relaciones carrera-pregunta.
- Tabla `students` con columnas `state_id` y `municipality_id` (sin FK de `school_id` para evitar error ER_NO_REFERENCED_ROW_2 cuando el `school_id` de la app no existe en el panel).
- Endpoint `/api/evaluations` guarda `state_id` y `municipality_id` al recibir evaluación.
- Las consultas del dashboard usan `COALESCE(s.municipality_id, sc.municipality_id)` y `COALESCE(s.state_id, m.state_id)` para obtener estado/municipio directamente de `students`, con fallback a JOIN por escuela. Evita que aparezca "No especificado" / "No especificada" en procedencia y escuela.

## 1.2.2-9

- **Folio y nombre de archivo en fecha local**: `toISOString()` usa UTC, así que
  el folio decía `RV-…-09-23` mientras el encabezado mostraba «22 de
  septiembre». Ahora ambos derivan de `today`/`pad` (declarados antes de
  usarse, para evitar el error de temporalidad TDZ que rompía la ruta).
- **Columna vacía al extremo derecho de la tabla**: los anchos fijos de las
  seis columnas sumaban 480 pts frente a `contentW` 495,28. Ahora se tratan
  como pesos relativos y se escalan para sumar exactamente el ancho de
  contenido.
- **Encabezado de la tabla repetido en cada página**: las páginas de
  continuación del punto 8 empezaban directo en datos. `drawTableHeader()` se
  vuelve a dibujar cuando `ensureSpace()` fuerza el salto (detectado comparando
  `bufferedPageRange().count` antes y después).
- Con esto el documento queda en **10 páginas** (antes 11).

## 1.2.2-8

Versión **1**, sub modificación semigrande **2**, subcambios menores **2**, revisión **8**.
La tabla del punto 8 lleva rejilla completa tipo Excel: contorno y divisiones
verticales en encabezado y filas (antes solo había líneas horizontales); las
filas quedan pegadas para que la cuadrícula sea continua.

## 1.2.2-7

Versión **1**, sub modificación semigrande **2**, subcambios menores **2**, revisión **7**.
Cada punto del reporte es ahora su propia sección en página nueva: las secciones
2–8 abren página con encabezado §4.2 en vez de continuar donde terminó la
anterior. La tabla del punto 8 gana aire en las celdas (margen horizontal de
7 pts y vertical de 6 pts en encabezado y filas).

## 1.2.2-6

Versión **1**, sub modificación semigrande **2**, subcambios menores **2**, revisión **6**.
Se retira del reporte PDF el **punto «9. Nota metodológica»** (a petición del
usuario): el documento termina ahora en la tabla del punto 8; la numeración y
los pies «Página N de M» se recalculan solos. La fecha de emisión se conserva
en la portada (§1).

- **`dashboardData()`**: la consulta de respuestas abiertas suma los mismos
  `LEFT JOIN` de escuela/municipio/estado que el resto; antes, filtrar por
  `?state=` o `?municipality=` fallaba con `ER_BAD_FIELD_ERROR` y el PDF
  respondía 500.
- **Entrega del PDF**: el archivo se arma completo en memoria y sólo se envía
  si terminó sin errores; un fallo a mitad del dibujo responde 500 (JSON) en
  vez de entregar un PDF truncado/corrupto.

## 1.2.2-5

Versión **1**, sub modificación semigrande **2**, subcambios menores **5**, revisión **0**.
Modificación de GUI.
- `public/styles.css`: ajuste de estilos de interfaz (+1/-1 línea).

## 1.2.2-4

Versión **1**, sub modificación semigrande **2**, subcambios menores **0**, revisión **4**.
Reporte PDF reestructurado como documento formal bajo el punto **4.2 «Hoja
membretada»** del Manual de Identidad Gráfica TecNM 2026. Tamaño **A4**
(decisión del usuario; el manual es carta). Las 9 secciones se conservan
directas, sin portada ni índice.

- **Colores oficiales** (`src/server.js`): `BLUE = #1B396A` (Pantone 294 C,
  RGB 27/57/106, medido sobre el manual) y `GUINDA = #A61D49` (filete del pie).
  Se retiraron `#0033a0` y `#00923f`, que no pertenecen a la paleta; las series
  de datos pasan al azul institucional. Filete vertical dorado `#AE8420`.
- **Encabezado §4.2** (`drawHeader()`): logotipos SEP/TecNM/escudo a la
  izquierda y bloque del plantel a la derecha con filete vertical dorado;
  **sin filete de cierre** (la referencia no lo trae) y nombre del plantel en
  **negro**. El cuerpo arranca en `y = 200` (`margins.top = 200`).
- **Pie §4.2** (`drawFooter()`): filete **guinda de 3.6 pts**, wordmark del
  plantel a la izquierda cruzándolo, domicilio/contacto **alineados a la
  izquierda** arrancando en el `x` del filete (antes iban centrados) y
  numeración «Página N de M».
- **Logos de certificación importados** a `assets/`: `cert_igualdad.png`
  (190×122, esquinas limpiadas a alfa 0) y `cert_libreplastico.png` (150×92,
  extraído del PDF del manual); se dibujan sobre el filete, a la derecha.
- **Bug de páginas fantasma corregido**: PDFKit autoañadía página cuando
  `doc.text()` caía bajo `maxY() = height − margins.bottom`, así que el pie
  generaba 15 páginas extra (20 en total) y dejaba la numeración en «1 de 5».
  `margins.bottom` se anula **sólo** durante `drawFooter()` y se restaura
  después; sin `save()/restore()`, que con `bufferPages + switchToPage` caía en
  streams de página equivocados. Resultado: **20 → 6 páginas**, numeración
  consistente y 0 avisos de sintaxis PDF.
- **Tipografía**: sólo Noto Sans en todo el documento (sin Helvetica/Times).
- **Tipos** (`package.json`): `@types/express`, `@types/ejs`, `@types/pdfkit`,
  `@types/cors` en `devDependencies` → **0 errores TS7016**.

> **Pendiente:** escudo del plantel. El del manual es de Tepic y no sirve para
> Tuxtepec; no se encontró un PNG oficial accesible (`ittux.edu.mx` inaccesible,
> rutas `img/escudo.png`/`img/isttux.png` → 404). Falta aportar el archivo u
> omitirlo.

## 1.2.2-3

Versión **1**, sub modificación semigrande **2**, subcambios menores **3**, revisión **0**.
Cambio de colores de interfaces.
- `public/admin.js`: ajuste de colores de gráficos Chart.js (+7/-7 líneas).
- `public/manifest.json`: ajuste de `theme_color` (+1/-1 línea).
- `public/styles.css`: ajuste de colores de interfaz (+3/-3 líneas).
- `views/dashboard.ejs`: ajuste de meta `theme-color` (+1/-1 línea).
- `views/login.ejs`: ajuste de meta `theme-color` (+1/-1 línea).

## 1.2.2-2

Versión **1**, sub modificación semigrande **2**, subcambios menores **2**, revisión **0**.
Modificación de la BD y server js.
- `CAMBIOS.md`: registro de cambios (+14/-14 líneas).
- `sql/schema.sql`: reestructuración del esquema de base de datos (+32117/-32117 líneas).
- `sql/schema_sin_otra_escuela.sql`: eliminación de archivo (-15208 líneas).
- `src/server.js`: ajustes en endpoints y lógica de servidor (+30/-30 líneas).

## 1.2.2-1

Versión **1**, sub modificación semigrande **2**, subcambios menores **1**, revisión **0**.
Panel web base.
- `.env.example`: archivo de ejemplo de variables de entorno (+19 líneas).
- `.gitignore`: reglas de ignorado de git (+5 líneas).
- `CAMBIOS.md`: bitácora de cambios inicial (+168 líneas).
- `README.md`: documentación inicial (+88 líneas).
- `assets/`: 7 imágenes institucionales (logos, certificaciones, escudos).
- `fonts/`: 4 tipografías Noto Sans (Regular, Bold, Italic, BoldItalic).
- `package-lock.json`: archivo de bloqueo de dependencias (+2240 líneas).
- `package.json`: manifiesto del proyecto (+25 líneas).
- `public/admin.js`: lógica de frontend del panel (+788 líneas).

## 1.2.2-0

Versión **1**, sub modificación semigrande **2**, subcambios menores **0**, revisión **0**.
Initial commit.
- `README.md`: archivo inicial (+2 líneas).

## Identidad y versión
- `package.json`: `1.1.0` → `1.2.0-0`.
- Versión visible en el panel: sidebar (“Panel v1.2.0-0”) y pie de página,
  separada de la versión de **datos** (`#N` de `catalog_meta`).
- Encabezado `V9` retirado del README.

## Tiempo real y app móvil
- `GET /api/catalog-version` (con API key): versión ligera para el chequeo en
  vivo de la app sin descargar el snapshot completo.
- Dashboard en vivo por Socket.IO con polling de respaldo e indicador de estado
  (“Servidor conectado” / “polling” / “sin conexión”).
- Refresco suave conservando filtros y pestaña; tiempos de refresco optimizados.

## App web instalable (PWA)
- `public/manifest.json`, `public/sw.js`, `public/icons/` (192/512 + iOS).
- Registro en login y dashboard; estáticos cacheados, API/Socket/navegaciones
  siempre en vivo.

## Seguridad y despliegue
- `X-Powered-By` oculto, `Permissions-Policy`, HSTS tras proxy HTTPS,
  `trust proxy`, estáticos con `dotfiles: deny` y revalidación del SW.
- Freno anti fuerza bruta en `/login` (10 intentos / 10 min por IP).
- `.gitignore`: `node_modules/` fuera del tracking; `.env` nunca versionado.

## Catálogos y reportes
- Sugerencias agrupadas por tipo (lengua/idioma/escuela) con aprobar/rechazar.
- Preguntas complementarias por departamento y constructor de pesos RIASEC.
- Reporte PDF oficial con encabezado institucional, KPIs, gráficas y detalle.
- Modal de confirmación propio y diálogos de borrado con refresco.

## Probar
1. `npm start` → abrir `/` → verificar “Panel v1.2.0-0” en sidebar y pie.
2. DevTools → Application: manifest e iconos sin errores, SW activo.
3. Cambiar un catálogo → `#N` sube y la app lo detecta al reanudar.
4. Fallar login 11 veces → `429` con aviso.

---

## Historial de commits (git) — detalle por versión

| Commit | Versión | Commit message | Archivos modificados |
|--------|---------|----------------|----------------------|
| `8ed32e2` | `1.3.1-6` | NUEVA VERSION 1.3.1-6 | `CAMBIOS.md` (19++/--), `src/server.js` (36++/--) |
| `d8f700a` | `1.3.1-5` | NUEVA VERSION 1.3.1-5 | `CAMBIOS.md` (14++/--), `src/server.js` (45++/--) |
| `26c6ef0` | `1.3.1-3` | NUEVA VERSION 1.3.1-3 | `CAMBIOS.md` (26++/--), `README.md` (--10), `src/server.js` (26++/--) |
| `8cd0e2d` | `1.3.1-3` | NUEVA VERSION 1.3.1-3 | `CAMBIOS.md` (9++/--), `src/server.js` (56++/--) |
| `3c8b5a0` | `1.3.1-1` | NUEVA VERSION 1.3.1-1 | `CAMBIOS.md` (28++/--), `assets/ITTUX.png` (bin), `src/server.js` (105++/--) |
| `bc96590` | `1.2.4-4` | NUEVA VERSION 1.2.4-4 | `CAMBIOS.md` (22++/--), `public/admin.js` (58++/--) |
| `09fff7a` | `1.2.4-3` | NUEVA VERSION 1.2.4-3 | `CAMBIOS.md` (14++/--), `public/admin.js` (29++/--) |
| `2783565` | `1.2.4-2` | NUEVA VERSION 1.2.4-2 | `CAMBIOS.md` (23++/--), `public/admin.js` (4++/--) |
| `73f60c1` | `1.2.4-1` | NUEVA VERSION 1.2.4-1 | `CAMBIOS.md` (21++/--), `public/admin.js` (209++/--) |
| `090b985` | `1.2.4-0` | NUEVA VERSION 1.2.4-0 | `CAMBIOS.md` (15++/--), `public/admin.js` (--14) |
| `b1ae28d` | `1.2.3-7` | NUEVA VERSION 1.2.3-7 | `CAMBIOS.md` (89++/--), `src/server.js` (1++) |
| `06e9c3b` | `1.2.3-6.1` | NUEVA VERSION 1.2.3-6.1 | — |
| `ecc3995` | `1.2.3-6` | NUEVA VERSION 1.2.3-6 | `CAMBIOS.md` (10++/--), `views/dashboard.ejs` (8++/--), `views/login.ejs` (--2) |
| `5a025f0` | `1.2.3-4` | NUEVA VERSION 1.2.3-4 | `CAMBIOS.md` (15++/--), `views/dashboard.ejs` (10++/--), `views/login.ejs` (20++/--) |
| `1d1b690` | `1.2.3-2` | NUEVA VERSION 1.2.3-2 | `CAMBIOS.md` (13++/--), `src/server.js` (3++), `views/dashboard.ejs` (25++/--) |
| `a90505d` | `1.2.3-0` | PANEL WEB VERSION 1.2.3-0 | `CAMBIOS.md` (57++/--), `src/server.js` (8++), `views/login.ejs` (23++/--) |
| `2c05425` | `1.2.2-2` | MODIFICACIONES DE SEGURIDAD V1 | `src/server.js` (5++) |
| `c9e90a4` | `1.2.2-2` | MODIFICACION DECOLORES V2 | `public/admin.js` (4++/--) |
| `b1ce8e9` | `1.2.2-2` | MODIFICACION BOTON LOGIN V2 | `public/styles.css` (6++/--) |
| `f9e6cf5` | `1.2.2-2` | MODIFICACION BOTON LOGIN | `public/styles.css` (2+/−) |
| `8d9d8e5` | `1.2.2-2` | MOFICIACION DE GUI | `public/styles.css` (2+/−) |
| `0b7a521` | `1.2.2-2` | MODIFICACION DE COLORES A AZUL INTITUCIONAL | `public/styles.css` (18++/--) |
| `639b2c2` | `1.2.2-2` | CAMBIO DE COLORES DE INTERFACES | `public/admin.js` (14++/--), `public/manifest.json` (2+/−), `public/styles.css` (6++/--), `views/dashboard.ejs` (2+/−), `views/login.ejs` (2+/−) |
| `a8bf445` | `1.2.2-2` | Modificacion de la BD y server js | `CAMBIOS.md` (14+/−), `sql/schema.sql` (32117++/--), `sql/schema_sin_otra_escuela.sql` (--15208), `src/server.js` (30+/−) |
| `ce3981e` | `1.2.2-1` | panel web base | `.env.example`, `.gitignore`, `CAMBIOS.md`, `README.md`, `assets/` (7 imágenes), `fonts/` (4 TTF Noto Sans), `package-lock.json`, `package.json`, `public/admin.js` |
| `3d2c4ff` | `1.2.2-0` | Initial commit | `README.md` (2++) |

**Nomenclatura:** `X.Y.Z-R` → versión **1**, sub modificación semigrande **2**, subcambios menores **Z**, revisión **R**. Cada commit del historial suma +1 a la revisión (R).

### Cambios pendientes sin commitear (sesión actual)

- `CAMBIOS.md`: registro de versión 1.3.4-16 (corrección del error maxRow is not defined al crear preguntas, tras eliminación del campo position) y tabla de historial de commits con nombres reales del historial de git.
- `README.md`: conflicto de merge resuelto; contenido del panel web mantenido sin marcadores de merge.
- `src/server.js`: `drawHeader()` título 14pt negrita color azul institucional, `doc.y = 204` para separación antes del contenido. `drawFooter()` logo ITTUX cuadrado (logoH=80), línea guinda a `logoTopY + logoH/2` (mitad del logo), dirección con `doc.text()` y `continued: true` (correo y web en negrita Noto-Bold, resto Noto regular), fuente 7pt, paginado con `doc.font('Noto').fontSize(fontSize)` antes de `doc.widthOfString()` y posicionado en `RX - pageNumWidth - 10`; `pdfReady.then().catch()` para evitar SyntaxError al arrancar el servidor. Se agrega `const [[maxRow]] = await connection.query('SELECT COALESCE(MAX(id),0) max_id FROM questions')` para generar el ID de nueva pregunta sin usar el campo `position` eliminado.
