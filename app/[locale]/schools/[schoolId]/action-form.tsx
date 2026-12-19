'use client'

import { useActionState, type ReactNode } from 'react'
import type { ActionState } from '@/lib/forms'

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
    <form action={formAction} className="mt-5 space-y-4">
      {children}

      {message ? (
        <p
          role={errorCode ? 'alert' : 'status'}
          className={
            errorCode
              ? 'rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/60 dark:text-red-300'
              : 'rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
          }
        >
          {message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  )
}
