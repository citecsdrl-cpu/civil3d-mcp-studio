# Civil 3D MCP Studio · CITEC PLUS

Aplicación web **independiente** para conectar **Autodesk Civil 3D (2024, 2025, 2026 y 2027 · Español / Inglés)** con Google Gemini (BYOK) y flujos de diseño automatizados.

## Componentes

- **`server/`** — Express 5 + WebSocket (`/ws` y `/ws-agent` aislado por `pairCode` `C3D-XXXX`) + PostgreSQL propio (tabla `c3d_studio_projects`) + `AsyncLocalStorage` para `X-Gemini-Api-Key` + SSO con `https://aula.citecplus.com` + exportador Excel `.xlsx` con fórmulas vivas.
- **`web/`** — React/Vite con barra superior mínima, menú lateral de **Proyectos**, modal seguro al cambiar de dibujo `.dwg` y **4 tarjetas grandes**:
  1. **Chat Civil 3D**
  2. **Topografía y Superficies** (TIN desde archivo de puntos + corte/relleno)
  3. **Alineamientos y Perfiles** (desde polilínea + perfil ajustado y balanceado corte≈relleno con vista previa SVG)
  4. **Corredores y Cantidades** (sección típica paramétrica + corredor + Excel `.xlsx` 4 hojas)
- **`bridge/`** — Fork MIT de [`hjlrosales/Civil3D_MCP`](https://github.com/hjlrosales/Civil3D_MCP) con `PackageContents.xml` corregido (`R24.3`–`R26.0`) y módulo **`Civil3D.Tools.Citec`** para los 4 flujos de creación sin hardcodeo ES/EN.
- **`connector-agent/`** — Agente local Windows (`esbuild` + `Node SEA` + `Inno Setup`) sin requerir Node.js, publicado en GitHub Releases con SHA-256.

## Desarrollo local

```powershell
npm install
npm run dev
```

- Backend: `http://localhost:3001`
- Frontend: `http://localhost:5174`

## Compilar para producción

```powershell
npm run build
```

## Compilar extensión C# `Civil3D.Bridge`

Requiere `.NET SDK 8` (para 2025/2026) y `.NET SDK 10` (para 2027) más SDKs/DLLs locales de Autodesk Civil 3D:

```powershell
dotnet build bridge/src/bridges/Civil3D.Bridge/Civil3D.Bridge.csproj -c Release -p:Civil3DYear=2026 -p:TargetFramework=net8.0-windows
dotnet build bridge/src/bridges/Civil3D.Bridge/Civil3D.Bridge.csproj -c Release -p:Civil3DYear=2027 -p:TargetFramework=net10.0-windows
```
