# Despliegue en Easypanel (Proyecto `aplicaciones`)

1. Crea un **nuevo servicio App** independiente en el proyecto **`aplicaciones`** (sin tocar el servicio de Revit MCP Studio).
2. Conéctalo al repositorio GitHub de **Civil 3D MCP Studio** (rama `main`) usando el `Dockerfile` de la raíz.
3. Crea/asigna su base de datos PostgreSQL (las tablas se crean automáticamente con prefijo **`c3d_`**: `c3d_studio_projects`).
4. Variables de entorno recomendadas:
   - `PORT=3001`
   - `NODE_ENV=production`
   - `C3D_CLOUD_MODE=true`
   - `DATABASE_URL=postgres://...`
   - `LMS_URL=https://aula.citecplus.com`
   - `APP_SLUG=civil3d-mcp-studio`
   - `CONNECTOR_DOWNLOAD_URL=https://github.com/citecsdrl-cpu/civil3d-mcp-studio/releases/latest/download/Civil3DMcp_Conector_Setup.exe`
5. Asigna un dominio propio apuntando al puerto `3001` (Easypanel habilita HTTPS y WebSocket `wss://.../ws-agent`).
