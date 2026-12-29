import { useId, type ReactNode } from 'react'
import { useAnimatedDialog } from '../hooks/useAnimatedDialog'

type ModalProps = {
  title: string
  size?: 'small' | 'medium' | 'large' | 'detail'
  children: ReactNode
  onClose: () => void
  onSubmit?: (close: () => void) => void
  actions?: ReactNode
  cancelLabel?: string
  busy?: boolean
}

export default function Modal({
  title,
  size = 'medium',
  children,
  onClose,
  onSubmit,
  actions,
  cancelLabel = onSubmit ? 'Cancel' : 'Close',
  busy = false,
}: ModalProps) {
  const titleId = useId()
  const { ref, close } = useAnimatedDialog(onClose)
  const dismissButton = (
    <button type="button" className="btn" onClick={close} disabled={busy}>{cancelLabel}</button>
  )

  return (
    <dialog
      ref={ref}
      className="modal"
      data-size={size}
      aria-labelledby={titleId}
      aria-busy={busy}
      onCancel={event => {
        event.preventDefault()
        if (!busy) close()
      }}
      onClick={event => {
        // A native select popup can report a click outside the dialog in Firefox.
        if (busy || event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        const { clientX: x, clientY: y } = event
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) close()
      }}
    >
      <header className="modalHeader">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="iconBtn btnClose"
          aria-label="Close"
          data-initial-focus={!onSubmit || undefined}
          disabled={busy}
          onClick={close}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M4 4l12 12M4 16L16 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      {onSubmit ? (
        <form
          className="modalForm"
          onSubmit={event => {
            event.preventDefault()
            if (!busy && !ref.current?.classList.contains('is-closing')) onSubmit(close)
          }}
        >
          <div className="modalBody">
            <fieldset className="modalFields" disabled={busy}>{children}</fieldset>
          </div>
          <footer className="modalFooter">
            {dismissButton}
            {actions}
          </footer>
        </form>
      ) : (
        <>
          <div className="modalBody">{children}</div>
          <footer className="modalFooter">{actions ?? dismissButton}</footer>
        </>
      )}
    </dialog>
  )
}
