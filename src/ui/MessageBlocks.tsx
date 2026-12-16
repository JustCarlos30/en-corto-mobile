// Mensaje del equipo con listas con estilo (tipo bloque de herramienta):
// encabezados chicos, filas agrupadas en una caja con borde fino y la hora
// en columna fija. El parseo vive en lib/message-blocks.ts (puro, con pruebas).
import { Fragment } from "react";
import { type StyleProp, StyleSheet, type TextStyle, View } from "react-native";
import { type MessageBlock, messageBlocks } from "../lib/message-blocks";
import { colors, themed } from "../theme/tokens";
import { Text } from "./Text";

export function MessageBlocks({
  text,
  textStyle,
}: {
  text: string;
  /** Estilo del párrafo (el mismo de la burbuja). */
  textStyle?: StyleProp<TextStyle>;
}) {
  const blocks = messageBlocks(text);
  return (
    <View style={s.root}>
      {blocks.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: el orden de los bloques es fijo
        <Block key={i} block={b} first={i === 0} textStyle={textStyle} />
      ))}
    </View>
  );
}

function Block({
  block,
  first,
  textStyle,
}: {
  block: MessageBlock;
  first: boolean;
  textStyle?: StyleProp<TextStyle>;
}) {
  if (block.kind === "paragraph")
    return <Text style={textStyle}>{block.text}</Text>;
  if (block.kind === "heading")
    return (
      <Text
        style={[s.heading, first && s.headingFirst]}
        accessibilityRole="header"
      >
        {block.text}
      </Text>
    );
  const timed = block.rows.some((r) => r.time);
  return (
    <View style={s.box}>
      {block.rows.map((r, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: filas en orden fijo
        <Fragment key={i}>
          {i > 0 ? <View style={s.sep} /> : null}
          <View style={s.row}>
            {timed ? (
              <Text style={s.time}>{r.time ?? ""}</Text>
            ) : (
              <Text style={s.dot}>•</Text>
            )}
            <Text style={s.body}>
              <Text style={s.title}>{r.title}</Text>
              {r.details.length > 0 ? (
                <Text style={s.detail}>{`  ${r.details.join(" · ")}`}</Text>
              ) : null}
            </Text>
          </View>
        </Fragment>
      ))}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    root: { gap: 6 },
    heading: {
      color: colors.ink3,
      fontSize: 12,
      fontWeight: "600",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      marginTop: 6,
    },
    headingFirst: { marginTop: 0 },
    box: {
      backgroundColor: colors.surface2,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 8,
      overflow: "hidden",
    },
    sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
    row: {
      flexDirection: "row",
      alignItems: "flex-start",
      paddingHorizontal: 10,
      paddingVertical: 7,
      gap: 10,
    },
    time: {
      color: colors.ink2,
      fontSize: 13,
      lineHeight: 19,
      minWidth: 44,
      fontVariant: ["tabular-nums"],
    },
    dot: { color: colors.ink3, fontSize: 13, lineHeight: 19 },
    body: { flex: 1, fontSize: 14, lineHeight: 19 },
    title: { color: colors.ink, fontSize: 14, fontWeight: "600" },
    detail: { color: colors.ink2, fontSize: 13 },
  }),
);
