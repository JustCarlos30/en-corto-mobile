import type { ProfileErrors, ProfileForm } from "../lib/profile";
import { Field } from "./kit";

/** Campos del consultorio, compartidos por el alta y el perfil. */
export function ProfileFields({
  form,
  errors,
  onChange,
  clabeHelp,
}: {
  form: ProfileForm;
  errors: ProfileErrors;
  onChange: (patch: Partial<ProfileForm>) => void;
  clabeHelp: string;
}) {
  return (
    <>
      <Field
        label="Tu nombre"
        value={form.name}
        onChangeText={(name) => onChange({ name })}
        error={errors.name}
        autoComplete="name"
        placeholder="Ej. Mariana Lozano"
      />
      <Field
        label="Consultorio"
        value={form.clinic}
        onChangeText={(clinic) => onChange({ clinic })}
        error={errors.clinic}
        placeholder="Ej. Nutrición Lozano"
      />
      <Field
        label="Especialidad (opcional)"
        value={form.specialty}
        onChangeText={(specialty) => onChange({ specialty })}
        error={errors.specialty}
        placeholder="Ej. Nutrición"
      />
      <Field
        label="Precio de la consulta (pesos)"
        value={form.price}
        onChangeText={(price) => onChange({ price })}
        error={errors.price}
        keyboardType="decimal-pad"
        placeholder="Ej. 550"
      />
      <Field
        label="Anticipo para apartar (pesos, opcional)"
        value={form.deposit}
        onChangeText={(deposit) => onChange({ deposit })}
        error={errors.deposit}
        keyboardType="decimal-pad"
        placeholder="Ej. 200"
        help="Déjalo vacío si no pides anticipo."
      />
      <Field
        label="CLABE donde recibes"
        value={form.clabe}
        onChangeText={(clabe) =>
          onChange({ clabe: clabe.replace(/[^\d\s-]/g, "") })
        }
        error={errors.clabe}
        keyboardType="number-pad"
        placeholder="18 dígitos"
        maxLength={24}
        help={clabeHelp}
        autoComplete="off"
      />
      <Field
        label="Titular de la cuenta"
        value={form.holder}
        onChangeText={(holder) => onChange({ holder })}
        error={errors.holder}
        placeholder="Como aparece en el banco"
      />
    </>
  );
}
