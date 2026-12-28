'use client'

import { useEffect, useRef, useActionState, type ReactNode } from 'react'
import { SchoolIcon, XIcon } from '@/components/icons'
import { formatMAD } from '@/lib/format'
import { inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../schools/[schoolId]/action-form'
import type { PlatformSchool } from './platform-console'
import {
  assignSchoolRoleAction,
  createSchoolAction,
  revokeSchoolRoleAction,
  setSubscriptionAction,
} from './actions'

const messages = { fr, ar }

type Locale = 'fr' | 'ar'

/** Roles the editor may assign to a school (mirrors the RLS policy). */
const ASSIGNABLE_ROLES = [
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
] as const

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'

/**
 * Accessible overlay shell (lot : console plateforme). Renders a right-side
 * slide-over panel (LTR) / left (RTL) or a centered modal, with backdrop,
 * focus trap, Escape-to-close and body scroll lock — same discipline as
 * `school-nav.tsx`. Motion stays subtle (design dial 2/10).
 */
function ConsoleOverlay({
  open,
  onClose,
  title,
  variant,
  labels,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  variant: 'panel' | 'modal'
  labels: { close: string }
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!open) return

    restoreRef.current = document.activeElement as HTMLElement | null
    closeRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element.offsetParent !== null)

      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const activeElement = document.activeElement

      if (event.shiftKey) {
        if (
          activeElement === first ||
          !panelRef.current.contains(activeElement)
        ) {
          event.preventDefault()
          last.focus()
        }
      } else if (activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown, true)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown, true)
      restoreRef.current?.focus()
    }
  }, [open, onClose])

  if (!open) return null

  const positionClass =
    variant === 'panel'
      ? 'inset-y-0 end-0 h-full w-full max-w-md'
      : 'inset-x-4 top-[12%] mx-auto max-w-lg rounded-2xl'

  return (
    <div className="fixed inset-0 z-50">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px] motion-safe:transition-opacity"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`absolute flex flex-col overflow-hidden border-border bg-card shadow-xl ${positionClass} ${
          variant === 'panel' ? 'border-s' : 'border'
        }`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <h2 className="min-w-0 truncate text-base font-semibold text-foreground">
            {title}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={labels.close}
            className={`inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground ${focusRing}`}
          >
            <XIcon className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          {children}
        </div>
      </div>
    </div>
  )
}

function SubscriptionSummary({
  school,
  labels,
}: {
  school: PlatformSchool
  labels: {
    plan: string
    amount: string
    startsOn: string
    endsOn: string
  }
}) {
  const subscription = school.subscription
  if (!subscription) return null
  return (
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div>
        <dt className="text-muted-foreground">{labels.plan}</dt>
        <dd className="font-medium text-foreground">{subscription.plan}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{labels.amount}</dt>
        <dd className="font-medium text-foreground">
          {formatMAD(subscription.amount)}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{labels.startsOn}</dt>
        <dd className="font-medium text-foreground">
          {subscription.startsOn ?? '—'}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">{labels.endsOn}</dt>
        <dd className="font-medium text-foreground">
          {subscription.endsOn ?? '—'}
        </dd>
      </div>
    </dl>
  )
}

/** Compact revoke action for a staff row (lot 16). */
function RevokeButton({
  locale,
  schoolId,
  membershipId,
  label,
  pendingLabel,
  errorMessages,
}: {
  locale: Locale
  schoolId: string
  membershipId: string
  label: string
  pendingLabel: string
  errorMessages: Record<string, string>
}) {
  const [state, formAction, pending] = useActionState(
    revokeSchoolRoleAction,
    null,
  )
  const errorCode = state && 'error' in state ? state.error : null

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <form action={formAction} aria-busy={pending} className="inline-flex">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="schoolId" value={schoolId} />
        <input type="hidden" name="membershipId" value={membershipId} />
        <button
          type="submit"
          disabled={pending}
          className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-control px-3 py-1.5 text-xs font-semibold text-foreground transition-colors duration-200 hover:bg-danger-soft hover:text-danger-soft-foreground ${focusRing} disabled:cursor-not-allowed disabled:opacity-60`}
        >
          {pending ? (
            <span
              aria-hidden="true"
              className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          ) : null}
          {pending ? pendingLabel : label}
        </button>
      </form>
      {errorCode ? (
        <p
          role="alert"
          className="text-xs font-medium text-danger-soft-foreground"
        >
          {errorMessages[errorCode] ?? errorMessages.error}
        </p>
      ) : null}
    </div>
  )
}

/** Slide-over : manage one school's subscription (no more school dropdown). */
export function SchoolDetailPanel({
  locale,
  school,
  onClose,
}: {
  locale: Locale
  school: PlatformSchool | null
  onClose: () => void
}) {
  const t = messages[locale]
  const errorMessages = { ...t.admin.errors, ...t.platform.errors } as Record<
    string,
    string
  >
  const successMessages = {
    ...t.admin.success,
    ...t.platform.success,
  } as Record<string, string>
  const statusLabels = t.platform.schools.status as Record<string, string>
  const roleLabels = t.schools.roles as Record<string, string>
  const subscription = school?.subscription

  return (
    <ConsoleOverlay
      open={school != null}
      onClose={onClose}
      title={t.platform.detail.title}
      variant="panel"
      labels={{ close: t.platform.detail.close }}
    >
      {school ? (
        <div className="space-y-6">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-foreground"
            >
              <SchoolIcon className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold text-foreground">
                {school.name}
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {t.platform.schools.created} :{' '}
                {school.createdAt.slice(0, 10)} ·{' '}
                {statusLabels[school.status] ?? school.status}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-4">
            <p className="text-sm font-medium text-foreground">
              {t.platform.subscription.title}
            </p>
            <div className="mt-2">
              {subscription ? (
                <SubscriptionSummary
                  school={school}
                  labels={{
                    plan: t.platform.subscription.plan,
                    amount: t.platform.subscription.amount,
                    startsOn: t.platform.subscription.startsOn,
                    endsOn: t.platform.subscription.endsOn,
                  }}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t.platform.schools.noSubscription}
                </p>
              )}
            </div>
          </div>

          {/* Keyed by school so switching schools resets the uncontrolled form. */}
          <ActionForm
            key={`sub-${school.id}`}
            action={setSubscriptionAction}
            submitLabel={t.platform.subscription.submit}
            pendingLabel={t.platform.subscription.pending}
            errorMessages={errorMessages}
            successMessages={successMessages}
          >
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="schoolId" value={school.id} />

            <div className="space-y-2">
              <label
                htmlFor="detail-plan"
                className={labelClass}
              >
                {t.platform.subscription.plan}
              </label>
              <input
                id="detail-plan"
                name="plan"
                type="text"
                required
                defaultValue={subscription?.plan ?? ''}
                className={inputClass}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor="detail-starts"
                  className={labelClass}
                >
                  {t.platform.subscription.startsOn}
                </label>
                <input
                  id="detail-starts"
                  name="startsOn"
                  type="date"
                  defaultValue={subscription?.startsOn ?? ''}
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label
                  htmlFor="detail-ends"
                  className={labelClass}
                >
                  {t.platform.subscription.endsOn}
                </label>
                <input
                  id="detail-ends"
                  name="endsOn"
                  type="date"
                  defaultValue={subscription?.endsOn ?? ''}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="detail-amount"
                className={labelClass}
              >
                {t.platform.subscription.amount}
              </label>
              <input
                id="detail-amount"
                name="amount"
                type="number"
                step="0.01"
                min="0.01"
                max="99999999.99"
                defaultValue={subscription?.amount != null ? String(subscription.amount) : ''}
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="detail-notes"
                className={labelClass}
              >
                {t.platform.subscription.notes}
              </label>
              <input
                id="detail-notes"
                name="notes"
                type="text"
                defaultValue={subscription?.notes ?? ''}
                className={inputClass}
              />
            </div>
          </ActionForm>

          <div className="rounded-xl border border-border bg-background p-4">
            <p className="text-sm font-medium text-foreground">
              {t.platform.staff.title}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t.platform.staff.hint}
            </p>
          </div>

          {school.staff.length > 0 ? (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-background">
              {school.staff.map((member) => (
                <li
                  key={member.membershipId}
                  className="flex items-center justify-between gap-2 px-4 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {member.email}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {roleLabels[member.role] ?? member.role}
                    </p>
                  </div>
                  <RevokeButton
                    locale={locale}
                    schoolId={school.id}
                    membershipId={member.membershipId}
                    label={t.platform.staff.revoke}
                    pendingLabel={t.platform.staff.revokePending}
                    errorMessages={errorMessages}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-control bg-background px-4 py-3 text-sm text-muted-foreground">
              {t.platform.staff.listEmpty}
            </p>
          )}

          <ActionForm
            key={`staff-${school.id}`}
            action={assignSchoolRoleAction}
            submitLabel={t.platform.staff.submit}
            pendingLabel={t.platform.staff.pending}
            errorMessages={errorMessages}
            successMessages={successMessages}
          >
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="schoolId" value={school.id} />

            <div className="space-y-2">
              <label htmlFor="staff-email" className={labelClass}>
                {t.platform.staff.email}
              </label>
              <input
                id="staff-email"
                name="email"
                type="email"
                required
                autoComplete="off"
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="staff-role" className={labelClass}>
                {t.platform.staff.role}
              </label>
              <select
                id="staff-role"
                name="role"
                required
                defaultValue="direction"
                className={inputClass}
              >
                {ASSIGNABLE_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {roleLabels[role] ?? role}
                  </option>
                ))}
              </select>
            </div>
          </ActionForm>
        </div>
      ) : null}
    </ConsoleOverlay>
  )
}

/** Modal : create a school from the toolbar. */
export function CreateSchoolDialog({
  locale,
  open,
  onClose,
}: {
  locale: Locale
  open: boolean
  onClose: () => void
}) {
  const t = messages[locale]
  const errorMessages = { ...t.admin.errors, ...t.platform.errors }
  const successMessages = {
    ...t.admin.success,
    ...t.platform.success,
  }

  return (
    <ConsoleOverlay
      open={open}
      onClose={onClose}
      title={t.platform.create.title}
      variant="modal"
      labels={{ close: t.platform.detail.close }}
    >
      <ActionForm
        action={createSchoolAction}
        submitLabel={t.platform.create.submit}
        pendingLabel={t.platform.create.pending}
        errorMessages={errorMessages}
        successMessages={successMessages}
      >
        <input type="hidden" name="locale" value={locale} />
        <div className="space-y-2">
          <label htmlFor="dialog-school-name" className={labelClass}>
            {t.platform.create.name}
          </label>
          <input
            id="dialog-school-name"
            name="name"
            type="text"
            required
            autoComplete="off"
            className={inputClass}
          />
        </div>
      </ActionForm>
    </ConsoleOverlay>
  )
}