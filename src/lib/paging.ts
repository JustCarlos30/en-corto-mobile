// Junta páginas de una lista con cursor hasta que no haya más o se llegue al
// tope. Para Feed, Finanzas e historial, que muestran todo un periodo.
export async function collectPages<T>(
  load: (
    cursor: string | undefined,
  ) => Promise<{ items: T[]; nextCursor: string | null }>,
  max = 400,
): Promise<{ items: T[]; complete: boolean }> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await load(cursor);
    items.push(...page.items);
    if (!page.nextCursor) return { items, complete: true };
    if (items.length >= max) return { items, complete: false };
    cursor = page.nextCursor;
  }
}
