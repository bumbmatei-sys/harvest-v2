import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * The server's page is seen, and typed into, before it is ready. A field the app controls then takes the app's own value and the words were lost.
 * This reads what is in the field as it becomes ready and gives it to the field's `onChange`, as if it had just been typed. Returns the field's ref.
 */
export function useKeptTyping<T extends Field>(value: unknown, ref?: Ref<T>) {
  const field = useRef<T>(null), drawn = useRef(value);
  // The caller's own ref gets the field too.
  useImperativeHandle(ref, () => field.current as T, []);
  useLayoutEffect(() => {
    const node = field.current, app = drawn.current;
    // Only a field the app controls, holding something the app has not heard of. A field drawn by the app itself holds the app's value.
    if (!node || typeof app !== "string" || !node.value || node.value === app) return;
    const typed = node.value, native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value")!.set!;
    node.value = app;
    native.call(node, typed);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }, []);
  return field;
}
