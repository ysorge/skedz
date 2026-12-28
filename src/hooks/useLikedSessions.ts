import { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { updateLikedSessions } from '../data/userPreferences'
import type { ScheduleKey } from '../data/storage'
import type { Session } from '../data/normalizeSchedule'

/**
 * Custom hook for managing liked/favorited sessions.
 * Persists independently from schedule data to prevent loss on refresh.
 */
export function useLikedSessions(
  scheduleKey: ScheduleKey | undefined,
  sessions: Session[] | null,
  initialLikedIds?: string[],
) {
  const [editedIds, setLikedIds] = useState<Set<string> | null>(null)
  const likedIds = useMemo(() => editedIds ?? new Set(initialLikedIds), [editedIds, initialLikedIds])
  const [showMyChoicesOnly, setShowMyChoicesOnly] = useState(false)

  // Keep the row handler stable when a single favorite changes.
  const currentIds = useRef(likedIds)
  useLayoutEffect(() => {
    currentIds.current = likedIds
  }, [likedIds])

  useEffect(() => {
    setLikedIds(null)
    setShowMyChoicesOnly(false)
  }, [scheduleKey])

  const toggleLike = useCallback(
    async (sessionId: string) => {
      if (!scheduleKey) return

      const previous = currentIds.current
      const nextLiked = new Set(previous)
      if (nextLiked.has(sessionId)) {
        nextLiked.delete(sessionId)
      } else {
        nextLiked.add(sessionId)
      }

      currentIds.current = nextLiked
      setLikedIds(nextLiked)

      // Auto-disable "My Choices" filter if no liked sessions remain
      if (nextLiked.size === 0) {
        setShowMyChoicesOnly(false)
      }

      try {
        await updateLikedSessions(scheduleKey, Array.from(nextLiked))
      } catch (error) {
        console.error('Failed to save liked sessions:', error)
        // Revert on failure
        if (currentIds.current === nextLiked) setLikedIds(previous)
      }
    },
    [scheduleKey]
  )

  const likedSessions = useMemo(() => {
    if (!sessions) return []
    return sessions.filter(s => likedIds.has(s.id)).sort((a, b) => a.start.getTime() - b.start.getTime())
  }, [sessions, likedIds])

  const toggleMyChoicesFilter = useCallback(() => {
    setShowMyChoicesOnly(prev => !prev)
  }, [])

  return {
    likedIds,
    likedSessions,
    showMyChoicesOnly,
    toggleLike,
    toggleMyChoicesFilter,
  }
}
