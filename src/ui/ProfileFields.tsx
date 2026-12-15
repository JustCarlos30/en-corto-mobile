import { StyleSheet, View } from "react-native";
import { parsePesos } from "../lib/format";
import type { ProfileErrors, ProfileForm } from "../lib/profile";
import { useVocab } from "../state/business";
import { colors, themed } from "../theme/tokens";
import { DepositPicker } from "./DepositPicker";
import { Field } from "./kit";
import { Text } from "./Text";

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
  const v = useVocab();
  const price = parsePesos(form.price);
  const priceMinor =
    price !== null && price >= 100 && price <= 10_000_000 ? price : null;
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
      <View style={s.deposit}>
        <Text style={s.label} accessibilityRole="header">
          ¿Pides anticipo para apartar?
        </Text>
        <DepositPicker
          value={form.deposit}
          onChange={(deposit) => onChange({ deposit })}
          priceMinor={priceMinor}
          client={v.client}
          visit={v.visit}
          error={errors.deposit}
        />
      </View>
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

const s = themed(() =>
  StyleSheet.create({
    deposit: { gap: 8, marginBottom: 18 },
    label: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
  }),
);
