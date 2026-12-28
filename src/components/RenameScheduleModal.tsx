import { useId, useState } from 'react'
import { updateScheduleTitle, type ScheduleKey } from '../data/storage'
import Modal from './Modal'

type RenameScheduleModalProps = {
  scheduleKey: ScheduleKey
  initialTitle: string
  onClose: () => void
  onRenamed: (title: string) => void | Promise<void>
}

export default function RenameScheduleModal({
  scheduleKey, initialTitle, onClose, onRenamed,
}: RenameScheduleModalProps) {
  const inputId = useId()
  const [title, setTitle] = useState(initialTitle)
  const [saving, setSaving] = useState(false)

  async function rename(close: () => void) {
    const newTitle = title.trim()
    if (!newTitle) return
    setSaving(true)
    try {
      await updateScheduleTitle(scheduleKey, newTitle)
      await onRenamed(newTitle)
      close()
    } catch (error) {
      setSaving(false)
      console.error('Failed to rename schedule:', error)
      alert('Failed to rename schedule. Please try again.')
    }
  }

  return (
    <Modal
      title="Rename schedule"
      size="small"
      onClose={onClose}
      onSubmit={rename}
      busy={saving}
      actions={
        <button type="submit" className="btn btnPrimary" disabled={saving || !title.trim()}>
          Rename
        </button>
      }
    >
      <div className="field">
        <label htmlFor={inputId}>Schedule title</label>
        <input
          id={inputId}
          type="text"
          data-initial-focus
          value={title}
          onChange={event => setTitle(event.target.value)}
          readOnly={saving}
          required
        />
      </div>
    </Modal>
  )
}
