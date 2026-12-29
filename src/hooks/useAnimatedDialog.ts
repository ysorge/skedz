import { useLayoutEffect, useRef } from 'react'

export function useAnimatedDialog(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    dialog.showModal()
    const initialFocus = dialog.querySelector<HTMLElement>('[data-initial-focus]')
    initialFocus?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])

  async function close() {
    const dialog = ref.current
    if (!dialog?.open || dialog.classList.contains('is-closing')) return

    // CSS owns the timing. With reduced motion there are no animations to await.
    dialog.classList.add('is-closing')
    await Promise.allSettled(dialog.getAnimations().map(animation => animation.finished))
    if (!dialog.open) return
    dialog.close()
    onClose()
  }

  return { ref, close }
}
