# En Corto · móvil

App móvil (Expo + React Native + TypeScript) de En Corto: cobra tus consultas por WhatsApp con CoDi y te avisa «¡Ya cayó!» cuando el banco confirma.

Parte del monorepo [en-corto](https://github.com/JustCarlos30/en-corto) (submodule `mobile/`). Es un canal completo, igual que WhatsApp, y un cliente de la API v1 de [en-corto-backend](https://github.com/JustCarlos30/en-corto-backend): no contiene lógica de negocio. Las reglas («solo el banco confirma un pago», «nada se envía sin el sí de la operadora») viven en el backend.

```sh
pnpm install
pnpm setup:tools       # gitleaks en .tools/bin (lo usa el hook pre-commit)
cp .env.example .env   # EXPO_PUBLIC_API_URL apunta al backend; sin ella, modo demo
pnpm start             # Expo: abre con Expo Go, o pulsa a / i / w
pnpm android | pnpm ios | pnpm web
pnpm test              # vitest: sesión/refresh, SSE, CLABE, planes
pnpm check             # lint + typecheck + pruebas + export web (dist/)
pnpm api:types         # regenera src/api/schema.d.ts desde openapi/openapi.yaml
```

**Modo demo.** Sin `EXPO_PUBLIC_API_URL` (o con `EXPO_PUBLIC_API_MOCK=1`) la app usa una API simulada dentro de la app con los datos de la landing: 12 citas de $550, el banco confirmó 11 y falta Luis. Entra con cualquier número y el código `123456`; un número que termina en `0000` abre el alta. Ver [`src/api/README.md`](src/api/README.md).

## Pantallas (`src/app`, expo-router)

| Ruta | Qué hace |
| --- | --- |
| `login` | Teléfono → código por WhatsApp → sesión. |
| `alta` | Sesión `signup`: datos del consultorio (CLABE con dígito de control) → resumen → confirmar. |
| `(tabs)/index` | Hoy: «Van X de Y · $ confirmado», citas con su estado, en vivo por SSE. |
| `(tabs)/planes` | Planes pendientes: aprobar todo, algunos pasos, o rechazar; cuenta regresiva. |
| `(tabs)/chat` | Chat con el asistente; las respuestas llegan por eventos. |
| `(tabs)/cobros` | Cobros y pagos por periodo; detalle en `cobro/[id]` (cancelar si se puede). |
| `(tabs)/pacientes` | Búsqueda, detalle con historial (`paciente/[id]`) y alta (`paciente/nuevo`). |
| `(tabs)/ajustes` | Perfil (`perfil`), cuenta bancaria, Google Calendar, avisos, sesiones, memoria, salir. |

Push: al entrar se registra el token de Expo (`POST /v1/devices`); tocar un aviso con `chargeId` abre ese cobro. Requiere `extra.eas.projectId` en `app.json` (EAS) para obtener el token.

Con pnpm, Expo necesita `node_modules` plano: `.npmrc` define `node-linker=hoisted`. Para agregar dependencias usa `npx expo install <paquete>` (elige versiones compatibles con el SDK) y luego fija la versión exacta en `package.json`.
