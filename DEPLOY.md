# Guía de despliegue · Panel web App Vocacional ITTUX

> Basada en la entrevista al administrador del Centro de Cómputo (Sprint 0) y en el
> código actual del panel. Es una **sugerencia** de operación: el administrador de
> la infraestructura decide la configuración final.

## 0. Contexto institucional (lo que dijo el Centro de Cómputo)

- **Servidores disponibles:** Windows Server, FreeBSD 14 y OpenSUSE. Cualquiera puede usarse.
- **Software ya instalado:** MariaDB en todos; PostgreSQL en uno; Apache en dos; Nginx en uno. Solo se instala **software libre**.
- **Dominios:** hay dos dominios/subdominios institucionales disponibles.
- **Red:** 200 Mbps de subida y bajada; UPS en los servidores; equipo antiguo con riesgo de daño.
- **Seguridad:** TLS/HTTPS obligatorio. Acceso remoto por **SSH con certificado/llave** (sin contraseña) en Linux/FreeBSD; **Windows por RDP**, limitado a **dos sesiones activas**, por lo que la instalación en Windows se coordina directamente con el administrador.
- **Administración:** el Centro de Cómputo administra la infraestructura durante y después del proyecto.
- **Respaldos:** tareas programadas (cron / Programador de tareas) más respaldos manuales.
- **Datos de escuelas de procedencia:** existen y se pueden proporcionar con autorización.

### Trámite de publicación (requisito institucional)

1. Tener una **beta funcionando localmente**.
2. Enviar un **oficio al subdirector de servicios administrativos**, con atención al administrador del Centro de Cómputo, detallando el software que se instalará (Node.js, MariaDB, Nginx/Apache, el panel).
3. Firmar el **consentimiento para la adquisición del software** desarrollado por parte del Tecnológico.
4. Firmar el compromiso de **manejo seguro de credenciales** (no compartirlas).

Además, el administrador pidió un **documento con recomendaciones de crecimiento horizontal y vertical** (ver sección 5).

---

## 1. Requisitos comunes (Linux y Windows)

- **Node.js 20 o superior** (el panel declara `engines.node >= 20`).
- **MariaDB/MySQL** accesible.
- Archivo `.env` en la raíz del panel con:

```ini
NODE_ENV=production
PORT=8080
HOST=127.0.0.1          # el panel no se expone directo a la red; entra por el proxy
# PANEL_ALLOWED_ORIGINS=  # solo si el proxy reescribe Host (ej. https://panel.ittux.edu.mx)
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=vocacional_app   # cuenta exclusiva de la app; NUNCA root
DB_PASSWORD=...
DB_NAME=app_vocacional_ittux
API_INGEST_KEY=...       # debe coincidir con la llave compilada en la app móvil
ADMIN_USER=...
ADMIN_PASSWORD=...
ADMIN_SESSION_SECRET=... # largo y aleatorio (openssl rand -hex 32)
```

Con `NODE_ENV=production`, si falta un valor, hay un placeholder o `DB_USER=root`, el panel **no arranca** (es intencional). El `.env` nunca se versiona.

- **Base de datos:** `sql/schema.sql` solo para la instalación inicial (hace `DROP DATABASE`). Las actualizaciones posteriores deben ser migraciones aditivas con respaldo previo.
- **App móvil:** debe recompilarse con `APP_VOCACIONAL_API_URL=https://<dominio>/api` y la misma `API_INGEST_KEY`.

---

## 2. Servidor Linux (OpenSUSE)

### 2.1 Paquetes

```bash
sudo zypper install nodejs20 nginx mariadb
sudo systemctl enable --now mariadb nginx
# Alternativa si ya usan Apache: sudo zypper install apache2
node --version   # debe ser >= 20
```

### 2.2 Usuario y directorio

```bash
sudo useradd -r -s /sbin/nologin vocacional
sudo mkdir -p /srv/app-vocacional && sudo chown vocacional:vocacional /srv/app-vocacional
sudo -u vocacional git clone <repo> /srv/app-vocacional/Panel_web
cd /srv/app-vocacional/Panel_web
sudo -u vocacional npm ci
sudo chmod 600 .env     # el .env lo crea el administrador con los valores reales
```

### 2.3 Servicio systemd

`/etc/systemd/system/app-vocacional-panel.service`:

```ini
[Unit]
Description=App Vocacional ITTUX Panel
After=network.target mariadb.service

[Service]
Type=simple
User=vocacional
WorkingDirectory=/srv/app-vocacional/Panel_web
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now app-vocacional-panel
sudo systemctl status app-vocacional-panel
curl -s http://127.0.0.1:8080/health
```

### 2.4 Proxy inverso con HTTPS (Nginx)

El certificado institucional se instala en el proxy; el panel sigue en HTTP local por loopback.

```nginx
server {
    listen 443 ssl;
    server_name panel.ittux.edu.mx;
    ssl_certificate     /etc/ssl/ittux/panel.crt;
    ssl_certificate_key /etc/ssl/ittux/panel.key;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;   # Socket.IO
        proxy_set_header Connection "upgrade";
    }
}
server { listen 80; server_name panel.ittux.edu.mx; return 301 https://$host$request_uri; }
```

Si usan **Apache** en su lugar:

```apache
<VirtualHost *:443>
  ServerName panel.ittux.edu.mx
  SSLEngine on
  SSLCertificateFile    /etc/ssl/ittux/panel.crt
  SSLCertificateKeyFile /etc/ssl/ittux/panel.key
  ProxyPreserveHost On
  ProxyPass        / http://127.0.0.1:8080/ upgrade=websocket
  ProxyPassReverse / http://127.0.0.1:8080/
</VirtualHost>
```

Los encabezados `X-Forwarded-*` son obligatorios: la cookie `Secure`, HSTS y la IP real dependen de ellos.

### 2.5 Cortafuegos (firewalld) y SSH

```bash
sudo firewall-cmd --permanent --add-service=http --add-service=https
sudo firewall-cmd --reload
# SSH solo por llave: PasswordAuthentication no en /etc/ssh/sshd_config
```

El administrador genera el certificado/llave de acceso; no se usan contraseñas para SSH.

### 2.6 Respaldos programados

Script `/usr/local/bin/backup-panel.sh` (ejecutado por cron, leyendo el `.env` con permisos 600):

```bash
#!/bin/bash
set -euo pipefail
cd /srv/app-vocacional/Panel_web
set -a; . ./.env; set +a
mkdir -p /var/backups/vocacional
mysqldump --single-transaction -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASSWORD" "$DB_NAME" \
  | gzip > "/var/backups/vocacional/$(date +%F_%H%M).sql.gz"
find /var/backups/vocacional -name '*.sql.gz' -mtime +30 -delete
```

```cron
# crontab -e (usuario root o vocacional)
0 2 * * * /usr/local/bin/backup-panel.sh
```

Probar la restauración al menos una vez: `gunzip -c archivo.sql.gz | mysql -u ... base_de_prueba`.

### 2.7 Nota para FreeBSD 14

Cambia la gestión: paquetes con `pkg install node20 mariadb106-server nginx`, servicios con `sysrc nginx_enable=YES` / `service nginx start` (sin systemd; el panel se arranca con `daemon` o un script rc propio), cortafuegos `pf` en lugar de firewalld. El resto (proxy, `.env`, respaldos por cron) es igual.

---

## 3. Windows Server

> El acceso remoto es por **RDP con máximo dos sesiones**; coordina cada paso con el administrador del Centro de Cómputo.

### 3.1 Software

1. **Node.js LTS 20+** (instalador MSI desde nodejs.org, software libre).
2. **MariaDB**: ya está instalada en los servidores.
3. **Proxy inverso**: IIS con las extensiones **ARR (Application Request Routing)** y **URL Rewrite**, más la característica **WebSocket Protocol** (todas gratuitas de Microsoft). Alternativa: Nginx para Windows (software libre).

### 3.2 Servicio de Windows para Node

Usar un envoltorio libre como **WinSW** (MIT) o **NSSM** (dominio público). Ejemplo `panel-service.xml` para WinSW:

```xml
<service>
  <id>AppVocacionalPanel</id>
  <name>App Vocacional ITTUX Panel</name>
  <description>Panel administrativo de orientación vocacional</description>
  <executable>C:\Program Files\nodejs\node.exe</executable>
  <arguments>src\server.js</arguments>
  <workingdirectory>C:\apps\Panel_web</workingdirectory>
  <env name="NODE_ENV" value="production"/>
  <onfailure action="restart" delay="3 sec"/>
  <logpath>C:\apps\Panel_web\logs</logpath>
</service>
```

```powershell
.\panel-service.exe install
.\panel-service.exe start
```

### 3.3 Proxy inverso (IIS + ARR)

En ARR, habilitar *Enable proxy* a nivel de servidor. En el sitio, `web.config`:

```xml
<configuration>
  <system.webServer>
    <webSocket enabled="true" />
    <rewrite>
      <rules>
        <rule name="PanelProxy" stopProcessing="true">
          <match url="(.*)" />
          <action type="Rewrite" url="http://127.0.0.1:8080/{R:1}" />
          <serverVariables>
            <set name="HTTP_X_FORWARDED_PROTO" value="https" />
          </serverVariables>
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
```

El certificado HTTPS institucional se enlaza al sitio de IIS (también se puede terminar TLS en Nginx para Windows).

### 3.4 Cortafuegos

```powershell
New-NetFirewallRule -DisplayName "Panel HTTPS" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
New-NetFirewallRule -DisplayName "Panel HTTP"  -Direction Inbound -Protocol TCP -LocalPort 80  -Action Allow
# El puerto 8080 NO se abre: solo lo usa IIS en localhost.
```

### 3.5 `.env` y permisos

```powershell
icacls C:\apps\Panel_web\.env /inheritance:r /grant:r "$($env:USERNAME):(R,W)"
```

### 3.6 Respaldos (Programador de tareas)

```powershell
$env = Get-Content C:\apps\Panel_web\.env | Where-Object { $_ -match '^[A-Z_]+=' }
$cfg = @{}; foreach ($l in $env) { $k,$v = $l.Split('=',2); $cfg[$k]=$v }
& "C:\Program Files\MariaDB 11\bin\mariadb-dump.exe" --single-transaction `
  -h $cfg.DB_HOST -P $cfg.DB_PORT -u $cfg.DB_USER "-p$($cfg.DB_PASSWORD)" $cfg.DB_NAME |
  ForEach-Object { $_ } | Out-File -Encoding utf8 "D:\backups\vocacional\$(Get-Date -Format yyyy-MM-dd_HHmm).sql"
```

Programar diario y probar la restauración.

---

## 4. Verificación tras el despliegue

- [ ] `GET https://<dominio>/health` → `200` con `{"ok":true}` (503 = base de datos caída).
- [ ] Login por HTTPS funciona y la cookie es `HttpOnly`, `SameSite=Lax` y `Secure`.
- [ ] El panel aparece con los indicadores y el PDF se genera (`/api/admin/report.pdf`).
- [ ] La app móvil (compilada contra `https://<dominio>/api`) puede enviar una evaluación de prueba.
- [ ] El tiempo real (Socket.IO) conecta: indicador «Tiempo real activo».
- [ ] El respaldo programado corre y **se restauró** una copia en una base de prueba.
- [ ] `http://<IP>:8080` **no** responde desde otra máquina (solo el proxy entra).
- [ ] `.env` con permisos restringidos y fuera del repositorio.

---

## 5. Crecimiento horizontal y vertical (documento solicitado por el Centro de Cómputo)

- **Vertical (más recursos en un servidor):** la generación del PDF es la tarea más pesada; aumentar RAM/CPU beneficia ese proceso y al pool de conexiones (`connectionLimit: 10` en `src/db.js`).
- **Horizontal (más servidores):** el panel es *stateless* para sesiones (cookie firmada HMAC, sin almacén de sesiones) y la BD es la única fuente de verdad, así que se puede replicar detrás de un balanceador. Consideraciones:
  - Socket.IO requiere *sticky sessions* en el balanceador, o un adaptador compartido (ej. Redis) si se usan varias instancias.
  - La BD es el cuello de botella real: lectura en réplica para el dashboard y escritura en el maestro.
  - Los archivos estáticos pueden servirlos directamente el proxy.
- **Requisitos mínimos sugeridos para pilotar:** 2 vCPU, 2 GB de RAM, disco con espacio para la BD y los respaldos.

---

## 6. Mantenimiento

- Actualizaciones: respaldo → `git pull` → `npm ci` → migración (si la hay) → reinicio del servicio → verificación.
- La URL del túnel de ngrok usada en pruebas **no** es el endpoint definitivo; en producción se usa el dominio institucional.
