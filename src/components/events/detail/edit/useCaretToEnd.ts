/**
 * useCaretToEnd — on the event "Edit in Preview" surface, entering a field (tapping
 * its pencil, or the text itself) should drop the caret at the END of the text,
 * ready to append. Spread `selection` + `onSelectionChange` onto the TextInput and
 * call `caretToEnd()` from its `onFocus`.
 *
 * We take control of the selection for a single tick to place the caret at the end,
 * then release it on the next selection change so the host can move the caret freely
 * afterwards (a controlled `selection` would otherwise fight normal editing).
 */
import { useCallback, useState } from 'react';

type Selection = { start: number; end: number } | undefined;

export function useCaretToEnd(value: string) {
  const [selection, setSelection] = useState<Selection>(undefined);

  const caretToEnd = useCallback(() => {
    const end = value.length;
    setSelection({ start: end, end });
  }, [value]);

  // Release our control once the caret has been placed, so normal editing works.
  const onSelectionChange = useCallback(() => {
    setSelection((s) => (s ? undefined : s));
  }, []);

  return { selection, caretToEnd, onSelectionChange };
}
