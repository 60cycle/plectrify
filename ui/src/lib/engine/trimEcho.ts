/**
 * Module trims' answer to statusEcho: optimistic trim writes awaiting their
 * engine echo.
 *
 * Dragging a module's level bar writes its trim many times a second.
 * `setModuleTrims` shows each value at once and sends the latest to the engine
 * at most every few tens of milliseconds, and every write the engine takes is
 * answered with a whole-rack push. Those pushes trail the drag: each carries a
 * value the pointer has already left, and applied as they come they pulled the
 * marker back behind the cursor on every echo — the bar flickered between the
 * pointer and where it had been. So each module's latest write is remembered
 * with the value it should come back as, and until a push carries it the
 * page's value stands over whatever the push says. A deadline bounds the wait
 * so a write the engine refused (or clamped) cannot pin the page forever.
 */
export const TRIM_ECHO_CONFIRM_MS = 1_000;

export interface PendingTrim {
  expected: number;
  deadline: number;
}

export type PendingTrims = Map<string, PendingTrim>;

// The engine keeps trims as floats, so a written value comes back widened.
const same = (a: number, b: number) => Math.fround(a) === Math.fround(b);

/** Records an optimistic trim write. Call before sending it to the engine. */
export function notePendingTrim(pending: PendingTrims, id: string, trimDb: number, now: number) {
  pending.set(id, { expected: trimDb, deadline: now + TRIM_ECHO_CONFIRM_MS });
}

/** Filters an incoming rack push: a module still awaiting its trim's echo
    keeps the page's value; one whose echo has arrived, whose deadline has
    passed or which is gone is forgotten and takes the push's value. Returns
    the same array when nothing was overridden. */
export function reconcileTrimEcho<T extends { id: string; trimDb?: number }>(
  pending: PendingTrims,
  nodes: T[],
  now: number,
): T[] {
  if (pending.size === 0) return nodes;
  const present = new Set(nodes.map((n) => n.id));
  for (const id of pending.keys()) if (!present.has(id)) pending.delete(id);
  let overridden = false;
  const result = nodes.map((node) => {
    const entry = pending.get(node.id);
    if (!entry) return node;
    if (same(node.trimDb ?? 0, entry.expected) || now >= entry.deadline) {
      pending.delete(node.id);
      return node;
    }
    overridden = true;
    return { ...node, trimDb: entry.expected };
  });
  return overridden ? result : nodes;
}
