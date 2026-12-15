# src/api

Cliente de la API v1 de [en-corto-backend](https://github.com/JustCarlos30/en-corto-backend). El contrato es `openapi/openapi.yaml` (copia de `docs/api/openapi.yaml` del backend; las razones están en su `docs/api/DECISIONS.md`).

```sh
gh api repos/JustCarlos30/en-corto-backend/contents/docs/api/openapi.yaml \
  -H 'Accept: application/vnd.github.raw' > openapi/openapi.yaml
pnpm api:types   # regenera schema.d.ts con openapi-typescript
```

| Archivo | Qué hace |
| --- | --- |
| `schema.d.ts` | Tipos generados del contrato (no se edita a mano). |
| `types.ts` | Alias cortos de los esquemas. |
| `client.ts` | Cliente tipado (`openapi-fetch`), sesión y `fetch` para SSE. |
| `session.ts` | Access token en memoria, refresh en `expo-secure-store`; rota en cada uso, un solo refresh a la vez, un reintento tras 401; refresh rechazado → login. |
| `sse.ts` | Cliente de `/v1/events` con bearer en cabecera (fetch en streaming), `Last-Event-ID`, `reset`, reconexión con espera creciente. |
| `errors.ts` | `call()` convierte la respuesta en dato o `ApiError` (`code` estable, `message` para mostrar). |
| `mock/` | API simulada en memoria con los datos de la landing (12 citas de $550, falta Luis; cuenta nueva vacía). |

## Modo demo

Sin `EXPO_PUBLIC_API_URL` (o con `EXPO_PUBLIC_API_MOCK=1`) el transporte es `mock/server.ts`: implementa el contrato completo en memoria, así que sesión, refresh y SSE corren igual que contra el backend.

- Cualquier teléfono entra con el código `123456`; si termina en `0000` no tiene cuenta y abre el alta.
- Aprobar el recordatorio a Luis hace que, unos segundos después, el «banco» confirme su pago (`payment.verified`). Fuera de la demo solo el webhook de pey puede hacerlo.
- El «worker» simulado manda los push del contrato (`payment.verified`, `plan.created`, `chat.message`, `patient.alert`) con su `PushData`, respetando las preferencias; la app los muestra como notificación local. Aprobar, rechazar o vencer un plan publica `plan.updated`.
- `workerMs` (opción de `createMockServer`) simula un worker lento: cancelar responde 202 y aprobar deja el plan `pending` hasta el evento. Los pacientes usan ids opacos de 24 hex, como el `publicId` del backend.
- Los datos se reinician al cerrar la app.

## Reglas

Este cliente no contiene lógica de negocio. «Solo el banco confirma un pago» y «nada se envía sin el sí de la operadora» viven en el backend: la app muestra «¡Ya cayó!» solo con `status: verified` y solo aprueba planes con un toque explícito.
