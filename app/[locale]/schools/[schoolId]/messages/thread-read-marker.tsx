'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { markThreadReadAction } from '../actions'

/**
 * Marks an opened conversation as read once (server action, timestamp set by
 * the database), then refreshes the server data so the unread badge is gone
 * when going back to the list. Renders nothing; failures are silent because
 * the unread badge is not worth blocking the conversation view.
 */
export function ThreadReadMarker({
  locale,
  schoolId,
  threadId,
}: {
  locale: 'fr' | 'ar'
  schoolId: string
  threadId: string
}) {
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    const formData = new FormData()
    formData.set('locale', locale)
    formData.set('schoolId', schoolId)
    formData.set('threadId', threadId)

    void markThreadReadAction(null, formData)
      .then((state) => {
        if (!cancelled && state?.ok) router.refresh()
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [locale, schoolId, threadId, router])

  return null
}
