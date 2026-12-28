import React, { useId, useState, useEffect } from 'react'

export default function CollapsibleSection(props: {
  title: string
  defaultOpen?: boolean
  storageKey?: string
  children: React.ReactNode
}) {
  const contentId = useId()
  const [isOpen, setIsOpen] = useState(() => {
    if (props.storageKey) {
      const stored = localStorage.getItem(`collapsible:${props.storageKey}`)
      if (stored !== null) {
        return stored === 'true'
      }
    }
    return props.defaultOpen ?? false
  })

  useEffect(() => {
    if (props.storageKey) {
      localStorage.setItem(`collapsible:${props.storageKey}`, String(isOpen))
    }
  }, [isOpen, props.storageKey])

  return (
    <div className="collapsibleSection">
      <button
        type="button"
        className="collapsibleHeader"
        onClick={() => setIsOpen(!isOpen)}
        aria-controls={contentId}
        aria-expanded={isOpen}
      >
        <span>{props.title}</span>
        <span className="collapsibleArrow" aria-hidden="true">▼</span>
      </button>
      <div
        id={contentId}
        className="collapsibleContent"
        ref={element => { if (element) element.inert = !isOpen }}
      >
        <div className="collapsibleClip">
          <div className="collapsibleBody">{props.children}</div>
        </div>
      </div>
    </div>
  )
}
