import { memo } from 'react'
import { parseMarkdown } from '../utils/markdown'

function SessionText({ abstract, description }: { abstract?: string; description?: string }) {
  return (
    <>
      {abstract && (
        <div>
          <h3>Abstract</h3>
          <div className="prose" dangerouslySetInnerHTML={{ __html: parseMarkdown(abstract) }} />
        </div>
      )}
      {description && (
        <div>
          <h3>Description</h3>
          <div className="prose" dangerouslySetInnerHTML={{ __html: parseMarkdown(description) }} />
        </div>
      )}
    </>
  )
}

export default memo(SessionText)
