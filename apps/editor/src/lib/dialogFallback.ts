export function attachLightDismissFallback(dialog: HTMLDialogElement | undefined): () => void {
  if (!dialog || typeof window === "undefined" || "closedBy" in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (event: PointerEvent) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  let pressedOutside = false;
  const onPointerDown = (event: PointerEvent) => {
    pressedOutside = isOutside(event);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (pressedOutside && isOutside(event)) {
      dialog.close();
    }
    pressedOutside = false;
  };

  dialog.addEventListener("pointerdown", onPointerDown);
  dialog.addEventListener("pointerup", onPointerUp);
  return () => {
    dialog.removeEventListener("pointerdown", onPointerDown);
    dialog.removeEventListener("pointerup", onPointerUp);
  };
}
