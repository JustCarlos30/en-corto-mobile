// ¿La pantalla de chat está a la vista? Mientras lo esté, un aviso de
// `chat.message` no se repite como banner: la respuesta ya se ve en el chat.
let focused = false;

export const chatFocus = {
  set(value: boolean) {
    focused = value;
  },
  get: () => focused,
};
