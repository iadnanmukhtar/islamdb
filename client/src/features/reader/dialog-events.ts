export function containDialogArrowKey(event: KeyboardEvent) {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key))
    event.stopPropagation();
}

export function dismissDialogBackdrop(
  event: MouseEvent & { currentTarget: HTMLDialogElement },
  allowClose?: () => boolean | void,
) {
  if (event.target !== event.currentTarget) return;
  const box = event.currentTarget.getBoundingClientRect();
  if (
    (event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom) &&
    allowClose?.() !== false
  )
    event.currentTarget.close();
}
