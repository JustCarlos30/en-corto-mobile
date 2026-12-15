// Config dinámica sobre app.json: no cambia nada en modo demo; solo toma de
// variables lo que no debe vivir en el repo público.
//
// - EAS_PROJECT_ID (opcional): si `eas init` no escribió `extra.eas.projectId`
//   en app.json, se puede dar aquí. src/push.ts lo lee de `extra.eas.projectId`.
// - GOOGLE_SERVICES_JSON: ruta al google-services.json de Firebase. En EAS es
//   una variable de entorno de tipo archivo; en local, el archivo (ignorado
//   por git) que se deje en la raíz. Sin él la app compila, pero sin push en Android.
import { existsSync } from "node:fs";
import type { ExpoConfig } from "expo/config";

export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  const projectId =
    process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId ?? undefined;
  const googleServices =
    process.env.GOOGLE_SERVICES_JSON ??
    (existsSync("./google-services.json")
      ? "./google-services.json"
      : undefined);
  return {
    ...config,
    name: config.name ?? "En Corto",
    slug: config.slug ?? "en-corto",
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {}),
    },
    android: {
      ...config.android,
      ...(googleServices ? { googleServicesFile: googleServices } : {}),
    },
  };
};
