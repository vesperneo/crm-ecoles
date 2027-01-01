import { notFound, redirect } from 'next/navigation'
import { listMySchools, type Locale } from '@/lib/schools'
import {
  listMyNotifications,
  notificationThreadId,
} from '@/lib/server/notifications'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  broadcastNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  openNotificationThreadAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

const TARGET_ROLES = [
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
] as const

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const roleLabels = messages[locale].schools.roles as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school) notFound()

  const canBroadcast =
    school.roles.includes('direction') || school.roles.includes('secretariat')

  const notifications = await listMyNotifications(user.id, schoolId)
  const unreadCount = notifications.filter(
    (notification) => notification.readAt === null,
  ).length

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="notifications">
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {t.notifications.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t.notifications.subtitle}
            </p>
          </div>
          {unreadCount > 0 ? (
            <div className="w-56 shrink-0">
              <ActionForm
                action={markAllNotificationsReadAction}
                submitLabel={t.notifications.markAllRead}
                pendingLabel={t.notifications.markAllReadPending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />
              </ActionForm>
            </div>
          ) : null}
        </header>

        <div className={canBroadcast ? 'grid gap-6 lg:grid-cols-2' : ''}>
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {t.notifications.inbox.title}
              {unreadCount > 0 ? (
                <span className="ms-2 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary-soft-foreground">
                  {unreadCount} {t.notifications.unreadWord}
                </span>
              ) : null}
            </h3>

            {notifications.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {t.notifications.inbox.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {notifications.map((notification) => {
                  const threadId = notificationThreadId(notification)
                  const titleClass =
                    notification.readAt === null
                      ? 'font-semibold text-foreground'
                      : 'font-medium text-foreground'
                  const threadTitleClass =
                    notification.readAt === null
                      ? 'font-semibold text-primary'
                      : 'font-medium text-primary'
                  return (
                    <li
                    key={notification.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      {threadId ? (
                        <form action={openNotificationThreadAction}>
                          <input type="hidden" name="locale" value={locale} />
                          <input
                            type="hidden"
                            name="schoolId"
                            value={schoolId}
                          />
                          <input
                            type="hidden"
                            name="notificationId"
                            value={notification.id}
                          />
                          <input
                            type="hidden"
                            name="threadId"
                            value={threadId}
                          />
                          <button
                            type="submit"
                            className="group block w-full rounded-md text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                          >
                            <span
                              className={`block ${threadTitleClass} group-hover:underline`}
                            >
                              {notification.title}
                            </span>
                            {notification.body ? (
                              <span className="mt-0.5 block text-sm text-muted-foreground">
                                {notification.body}
                              </span>
                            ) : null}
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {notification.createdAt.slice(0, 10)} ·{' '}
                              <span className="font-medium text-primary">
                                {t.notifications.inbox.openThread}
                              </span>
                            </span>
                          </button>
                        </form>
                      ) : (
                        <>
                          <p className={titleClass}>{notification.title}</p>
                          {notification.body ? (
                            <p className="mt-0.5 text-sm text-muted-foreground">
                              {notification.body}
                            </p>
                          ) : null}
                          <p className="mt-1 text-xs text-muted-foreground">
                            {notification.createdAt.slice(0, 10)}
                          </p>
                        </>
                      )}
                    </div>
                    {notification.readAt === null ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary-soft-foreground">
                          {t.notifications.unread}
                        </span>
                        <div className="w-32">
                          <ActionForm
                            action={markNotificationReadAction}
                            submitLabel={t.notifications.markRead}
                            pendingLabel={t.notifications.markReadPending}
                            errorMessages={t.errors}
                            successMessages={t.success}
                          >
                            <input type="hidden" name="locale" value={locale} />
                            <input
                              type="hidden"
                              name="schoolId"
                              value={schoolId}
                            />
                            <input
                              type="hidden"
                              name="notificationId"
                              value={notification.id}
                            />
                          </ActionForm>
                        </div>
                      </div>
                    ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {canBroadcast ? (
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-foreground">
                {t.notifications.broadcast.title}
              </h3>
              <ActionForm
                action={broadcastNotificationAction}
                submitLabel={t.notifications.broadcast.submit}
                pendingLabel={t.notifications.broadcast.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label
                    htmlFor="notification-title"
                    className={labelClass}
                  >
                    {t.notifications.broadcast.subject}
                  </label>
                  <input
                    id="notification-title"
                    name="title"
                    type="text"
                    required
                    maxLength={200}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="notification-body"
                    className={labelClass}
                  >
                    {t.notifications.broadcast.body}
                  </label>
                  <textarea
                    id="notification-body"
                    name="body"
                    rows={4}
                    maxLength={2000}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="notification-target"
                    className={labelClass}
                  >
                    {t.notifications.broadcast.target}
                  </label>
                  <select
                    id="notification-target"
                    name="target"
                    defaultValue="all"
                    className={inputClass}
                  >
                    <option value="all">
                      {t.notifications.broadcast.targetAll}
                    </option>
                    {TARGET_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {roleLabels[role] ?? role}
                      </option>
                    ))}
                  </select>
                </div>
              </ActionForm>
            </section>
          ) : null}
        </div>
      </div>
    </SchoolShell>
  )
}