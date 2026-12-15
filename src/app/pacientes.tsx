import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { api } from "../api/client";
import { call } from "../api/errors";
import type { Patient } from "../api/types";
import { usePaged } from "../hooks/useApi";
import { useVocab } from "../state/business";
import { colors, themed } from "../theme/tokens";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Title,
  ui,
} from "../ui/kit";
import { Text } from "../ui/Text";

function PatientRow({ p }: { p: Patient }) {
  return (
    <Card
      onPress={() => router.push(`/paciente/${p.id}`)}
      label={`${p.alias}, teléfono que termina en ${p.phone.slice(-4)}`}
      style={s.patient}
    >
      <View style={ui.row}>
        <View style={ui.grow}>
          <Text style={ui.strong}>{p.alias}</Text>
          <Text style={ui.ink3}>•••• {p.phone.slice(-4)}</Text>
        </View>
        {!p.consent ? <Chip label="Sin consentimiento" tone="bad" /> : null}
      </View>
    </Card>
  );
}

export default function Pacientes() {
  const v = useVocab();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");

  // Espera a que se deje de escribir antes de buscar.
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const list = usePaged<Patient>(
    (cursor) =>
      call(
        api.GET("/patients", {
          params: { query: { ...(q ? { q } : {}), cursor, limit: 50 } },
        }),
      ),
    [q],
  );

  const header = (
    <View>
      <View style={s.head}>
        <Title>{v.Clients}</Title>
        <Button
          label="Agregar"
          compact
          onPress={() => router.push("/paciente/nuevo")}
        />
      </View>
      <TextInput
        value={input}
        onChangeText={setInput}
        placeholder="Buscar por nombre o teléfono"
        placeholderTextColor={colors.ink3}
        style={s.search}
        accessibilityLabel={`Buscar ${v.clients} por nombre o teléfono`}
        returnKeyType="search"
        autoCorrect={false}
        maxLength={80}
      />
    </View>
  );

  return (
    <View style={ui.page}>
      <FlatList
        data={list.items}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PatientRow p={item} />}
        ItemSeparatorComponent={undefined}
        ListHeaderComponent={header}
        ListEmptyComponent={
          list.loading ? (
            <Loading />
          ) : list.error ? (
            <ErrorBox message={list.error} onRetry={() => list.reload()} />
          ) : q ? (
            <Empty
              title={`Nadie coincide con «${q}».`}
              text="Revisa cómo se escribe o agrégalo."
            />
          ) : (
            <Empty
              title={`Agrega tu primer ${v.client}.`}
              text="Con su nombre y su WhatsApp ya le puedes mandar un cobro."
            >
              <Button
                label={`Agregar ${v.client}`}
                onPress={() => router.push("/paciente/nuevo")}
              />
            </Empty>
          )
        }
        ListFooterComponent={
          list.loadingMore ? <Loading label="Cargando más…" /> : undefined
        }
        onEndReached={() => list.loadMore()}
        onEndReachedThreshold={0.4}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={ui.pad}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={() => list.reload()}
            tintColor={colors.accentText}
          />
        }
      />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    patient: {
      backgroundColor: "transparent",
      borderWidth: 0,
      borderBottomWidth: 1,
      borderRadius: 0,
      paddingHorizontal: 4,
      paddingVertical: 14,
    },
    head: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    search: {
      minHeight: 46,
      borderRadius: 23,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      color: colors.ink,
      fontSize: 16,
      paddingHorizontal: 18,
      marginBottom: 14,
    },
  }),
);
