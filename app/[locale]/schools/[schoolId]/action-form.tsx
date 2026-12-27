'use client'

import { useActionState, type ReactNode } from 'react'
import type { ActionState } from '@/lib/forms'
import { buttonClass, errorNoteClass, successNoteClass } from '@/lib/ui'

type Props = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>
  submitLabel: string
  pendingLabel: string
  errorMessages: Record<string, string>
  successMessages: Record<string, string>
  children: ReactNode
}

export function ActionForm({
  action,
  submitLabel,
  pendingLabel,
  errorMessages,
  successMessages,
  children,
}: Props) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    action,
    null,
  )

  const errorCode = state && 'error' in state ? state.error : null
  const okCode = state && 'ok' in state ? state.ok : null
  const message = errorCode
    ? (errorMessages[errorCode] ?? errorMessages.error)
    : okCode
      ? (successMessages[okCode] ?? okCode)
      : null

  return (
    <form action={formAction} aria-busy={pending} className="mt-5 space-y-4">
      {children}

      {message ? (
        <p
          role={errorCode ? 'alert' : 'status'}
          className={errorCode ? errorNoteClass : successNoteClass}
        >
          {message}
        </p>
      ) : null}

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? (
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        ) : null}
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  )
}
