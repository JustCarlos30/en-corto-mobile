// Formulario de «Entrar con correo» (cuentas de prueba): correo, contraseña con
// mostrar/ocultar y «Entrar». La contraseña vive solo en este estado y se borra
// al entrar; nunca se guarda ni se registra.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { PasswordLoginOutcome } from "../lib/password-login";
import { colors, themed } from "../theme/tokens";
import { Button, ErrorBox, Field } from "./kit";
import { Text } from "./Text";

export function PasswordLoginForm({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit(email: string, password: string): Promise<PasswordLoginOutcome>;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setError(null);
    const r = await onSubmit(email, password);
    if (r.kind === "failed") setError(r.message);
    else setPassword("");
  };

  return (
    <View style={s.form}>
      {error ? <ErrorBox message={error} /> : null}
      <Field
        label="Correo"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        editable={!busy}
      />
      <View>
        <Field
          label="Contraseña"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!show}
          textContentType="password"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="go"
          editable={!busy}
          onSubmitEditing={submit}
        />
        <Pressable
          onPress={() => setShow((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={
            show ? "Ocultar la contraseña" : "Mostrar la contraseña"
          }
          style={s.toggle}
        >
          <Text style={s.toggleText}>{show ? "Ocultar" : "Mostrar"}</Text>
        </Pressable>
      </View>
      <Button
        label="Entrar"
        a11yLabel="Entrar con correo y contraseña"
        onPress={submit}
        busy={busy}
        disabled={!email.trim() || !password}
      />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    form: { marginTop: 8, gap: 12 },
    toggle: {
      position: "absolute",
      right: 4,
      top: 24,
      minHeight: 44,
      minWidth: 44,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 8,
    },
    toggleText: {
      color: colors.accentText,
      fontSize: 14,
      fontWeight: "600",
    },
  }),
);
