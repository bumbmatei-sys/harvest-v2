/** A press on a toast (its "Try again" or close button) is not a press outside the open sheet or dialog: the panel stays. */
export function keepForToast(event: { target: EventTarget | null; preventDefault: () => void; detail?: { originalEvent?: Event } }) {
  const target = event.detail?.originalEvent?.target ?? event.target
  if (target instanceof Element && target.closest("[data-sonner-toaster]")) event.preventDefault()
}
