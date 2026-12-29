import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

type ActionMenuProps = {
  label: string
  icon?: ReactNode
  actions: {
    label: string
    onSelect: () => void
    destructive?: boolean
  }[]
}

export default function ActionMenu({ label, icon, actions }: ActionMenuProps) {
  const menuId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [initialIndex, setInitialIndex] = useState<number | null>(null)
  const open = initialIndex !== null

  useLayoutEffect(() => {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger || !menu || initialIndex === null) return

    // The mobile filter panel clips its contents. Position the menu in the viewport.
    const position = () => {
      const rect = trigger.getBoundingClientRect()
      const gap = 4
      const margin = 8
      const below = window.innerHeight - rect.bottom - gap - margin
      const above = rect.top - gap - margin
      menu.style.minWidth = `${rect.width}px`
      menu.style.maxHeight = `${Math.max(above, below)}px`
      const opensAbove = menu.offsetHeight > below && above > below
      menu.style.transformOrigin = opensAbove ? 'bottom right' : 'top right'
      const top = opensAbove
        ? rect.top - gap - menu.offsetHeight
        : rect.bottom + gap
      menu.style.top = `${top}px`
      menu.style.left = `${Math.max(margin, rect.right - menu.offsetWidth)}px`
    }

    const onOutsidePress = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !trigger.contains(target) && !menu.contains(target)) {
        setInitialIndex(null)
      }
    }

    const onPanelTransition = (event: TransitionEvent) => {
      if (event.propertyName === 'grid-template-rows') position()
    }

    position()
    menu.querySelectorAll('button')[initialIndex]?.focus({ preventScroll: true })
    document.addEventListener('pointerdown', onOutsidePress)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position)
    document.addEventListener('transitionend', onPanelTransition)
    return () => {
      document.removeEventListener('pointerdown', onOutsidePress)
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position)
      document.removeEventListener('transitionend', onPanelTransition)
    }
  }, [initialIndex])

  function close() {
    setInitialIndex(null)
    triggerRef.current?.focus({ preventScroll: true })
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = actions.length
    let next: number
    switch (event.key) {
      case 'Tab': close(); return
      case 'Escape': event.preventDefault(); close(); return
      case 'ArrowDown': next = (index + 1) % count; break
      case 'ArrowUp': next = (index + count - 1) % count; break
      case 'Home': next = 0; break
      case 'End': next = count - 1; break
      default: return
    }
    event.preventDefault()
    menuRef.current?.querySelectorAll('button')[next]?.focus()
  }

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={icon ? 'iconBtn menuTrigger' : 'btn'}
        aria-label={icon ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setInitialIndex(open ? null : 0)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setInitialIndex(event.key === 'ArrowUp' ? actions.length - 1 : 0)
          }
        }}
      >
        {icon ?? label}
      </button>
      {open && (
        <div ref={menuRef} id={menuId} role="menu" aria-label={label} className="actionMenu">
          {actions.map((action, index) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              data-destructive={action.destructive}
              onKeyDown={event => navigate(event, index)}
              onClick={() => {
                close()
                action.onSelect()
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
