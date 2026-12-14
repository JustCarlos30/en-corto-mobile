# En Corto · móvil

App móvil (Expo + React Native + TypeScript) de En Corto: cobra tus consultas por WhatsApp con CoDi y te avisa «¡Ya cayó!» cuando el banco confirma.

Parte del monorepo [en-corto](https://github.com/JustCarlos30/en-corto) (submodule `mobile/`). Es un cliente de la API HTTP de [en-corto-backend](https://github.com/JustCarlos30/en-corto-backend): no contiene lógica de negocio. Las reglas («solo el banco confirma un pago», «nada se envía sin el sí del operador») viven en el backend.

```sh
pnpm install
pnpm setup:tools       # gitleaks en .tools/bin (lo usa el hook pre-commit)
cp .env.example .env   # EXPO_PUBLIC_API_URL apunta al backend
pnpm start             # Expo: abre con Expo Go, o pulsa a / i / w
pnpm android | pnpm ios | pnpm web
pnpm check             # lint + typecheck + export web (dist/)
```

Con pnpm, Expo necesita `node_modules` plano: `.npmrc` define `node-linker=hoisted`. Para agregar dependencias usa `npx expo install <paquete>` (elige versiones compatibles con el SDK) y luego fija la versión exacta en `package.json`.

El cliente de la API se generará desde el `openapi.json` del backend; ver [`src/api/README.md`](src/api/README.md).
