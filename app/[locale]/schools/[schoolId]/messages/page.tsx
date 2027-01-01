import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { getUserEmails } from '@/lib/server/admin'
import {
  isImageAttachment,
  listThreadAttachmentLinks,
  type AttachmentLink,
} from '@/lib/server/messaging'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { sendMessageAction, startThreadAction } from '../actions'
import { SchoolShell } from '../school-shell'
import { ThreadReadMarker } from './thread-read-marker'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type StudentRow = { id: string; first_name: string; last_name: string }

type StudentEmbedded =
  | { first_name: string; last_name: string }
  | { first_name: string; last_name: string }[]
  | null

type ThreadRow = {
  id: string
  subject: string
  student_id: string
  last_message_at: string
  students: StudentEmbedded
}

type MessageRow = {
  id: string
  sender_id: string | null
  body: string
  created_at: string
}

type UnreadRow = {
  thread_id: string
  unread_count: number
}

function studentName(embedded: StudentEmbedded): string | null {
  const student = pickEmbedded(embedded)
  return student ? `${student.last_name} ${student.first_name}` : null
}

function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} Mo`
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} Ko`
  return `${bytes} o`
}

function AttachmentField({
  id,
  label,
  hint,
}: {
  id: string
  label: string
  hint: string
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        name="attachments"
        type="file"
        multiple
        accept="application/pdf,image/png,image/jpeg,image/webp"
        aria-describedby={`${id}-hint`}
        className="block w-full cursor-pointer rounded-lg border border-control bg-card px-3 py-2 text-sm text-foreground file:me-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
    </div>
  )
}

function formatDateTime(value: string, locale: Locale): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : 'fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Africa/Casablanca',
  }).format(date)
}

export default async function MessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; schoolId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const { view } = await searchParams
  const viewId = typeof view === 'string' && view ? view : null

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError
  const students = (studentData ?? []) as unknown as StudentRow[]

  const { data: threadData, error: threadError } = await supabase
    .from('message_threads')
    .select(
      'id, subject, student_id, last_message_at, students(first_name, last_name)',
    )
    .eq('school_id', schoolId)
    .order('last_message_at', { ascending: false })
    .limit(50)
  if (threadError) throw threadError
  const threads = (threadData ?? []) as unknown as ThreadRow[]

  const { data: unreadData, error: unreadError } = await supabase.rpc(
    'message_thread_unread',
    { p_school: schoolId },
  )
  if (unreadError) throw unreadError
  const unreadByThread = new Map<string, number>()
  for (const row of (unreadData ?? []) as UnreadRow[]) {
    const count = Number(row.unread_count)
    if (Number.isFinite(count) && count > 0) {
      unreadByThread.set(row.thread_id, count)
    }
  }

  let activeThread: ThreadRow | null = null
  let threadMessages: MessageRow[] = []
  const senderLabels = new Map<string, string>()
  const attachmentsByMessage = new Map<string, AttachmentLink[]>()

  if (viewId) {
    const { data: threadRow, error: threadRowError } = await supabase
      .from('message_threads')
      .select(
        'id, subject, student_id, last_message_at, students(first_name, last_name)',
      )
      .eq('school_id', schoolId)
      .eq('id', viewId)
      .maybeSingle()
    if (threadRowError) throw threadRowError
    if (!threadRow) notFound()
    activeThread = threadRow as unknown as ThreadRow

    const { data: messageData, error: messageError } = await supabase
      .from('messages')
      .select('id, sender_id, body, created_at')
      .eq('school_id', schoolId)
      .eq('thread_id', viewId)
      .order('created_at', { ascending: true })
      .limit(200)
    if (messageError) throw messageError
    threadMessages = (messageData ?? []) as unknown as MessageRow[]

    // Pièces jointes du fil (lot 26) : lignes lues via la session (RLS
    // participants), liens signés de courte durée.
    const attachmentLinks = await listThreadAttachmentLinks(
      supabase,
      activeThread.id,
    )
    for (const link of attachmentLinks) {
      const list = attachmentsByMessage.get(link.messageId) ?? []
      list.push(link)
      attachmentsByMessage.set(link.messageId, list)
    }

    const senderIds = [
      ...new Set(
        threadMessages
          .map((message) => message.sender_id)
          .filter((id): id is string => Boolean(id)),
      ),
    ]
    const emails = await getUserEmails(senderIds)
    for (const id of senderIds) {
      senderLabels.set(
        id,
        id === user.id
          ? t.messages.thread.you
          : (emails.get(id) ?? t.messages.thread.unknownSender),
      )
    }
  }

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="messages">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.messages.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.messages.subtitle}
          </p>
        </header>

        {activeThread ? (
          <section className={cardClass}>
            <ThreadReadMarker
              key={activeThread.id}
              locale={locale}
              schoolId={schoolId}
              threadId={activeThread.id}
            />
            <Link
              href={`/${locale}/schools/${schoolId}/messages`}
              className="text-sm font-medium text-primary"
            >
              {t.messages.thread.back}
            </Link>
            <h3 className="mt-3 text-lg font-semibold text-foreground">
              {activeThread.subject}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {studentName(activeThread.students) ?? '—'}
            </p>

            {threadMessages.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                {t.messages.thread.empty}
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {threadMessages.map((message) => (
                  <li
                    key={message.id}
                    className={
                      message.sender_id === user.id
                        ? 'rounded-lg bg-primary-soft p-3'
                        : 'rounded-lg bg-muted p-3'
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {message.sender_id
                          ? (senderLabels.get(message.sender_id) ??
                            t.messages.thread.unknownSender)
                          : t.messages.thread.unknownSender}
                      </span>
                      <span>{formatDateTime(message.created_at, locale)}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                      {message.body}
                    </p>
                    {attachmentsByMessage.get(message.id) ? (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {attachmentsByMessage
                          .get(message.id)!
                          .map((attachment) =>
                            isImageAttachment(attachment.mimeType) &&
                            attachment.url ? (
                              <li key={attachment.id}>
                                <a
                                  href={attachment.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={t.messages.attachments.open}
                                  className="block max-w-full rounded-lg border border-border bg-card p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element -- signed URL valid 10 min: must not be cached by next/image */}
                                  <img
                                    src={attachment.url}
                                    alt={attachment.fileName}
                                    loading="lazy"
                                    className="max-h-40 w-auto max-w-full rounded-md object-contain"
                                  />
                                  <span className="mt-1 flex max-w-full items-center gap-1.5 text-xs font-medium text-primary">
                                    <span aria-hidden="true">🖼️</span>
                                    <span className="truncate">
                                      {attachment.fileName}
                                    </span>
                                    <span className="shrink-0 text-muted-foreground">
                                      ({formatBytes(attachment.sizeBytes)})
                                    </span>
                                  </span>
                                </a>
                              </li>
                            ) : (
                              <li key={attachment.id}>
                                <a
                                  href={attachment.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={t.messages.attachments.open}
                                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                >
                                  <span aria-hidden="true">📎</span>
                                  <span className="truncate">
                                    {attachment.fileName}
                                  </span>
                                  <span className="shrink-0 text-muted-foreground">
                                    ({formatBytes(attachment.sizeBytes)})
                                  </span>
                                </a>
                              </li>
                            ),
                          )}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-6">
              <h4 className="text-sm font-semibold text-foreground">
                {t.messages.thread.reply}
              </h4>
              <ActionForm
                action={sendMessageAction}
                submitLabel={t.messages.thread.submit}
                pendingLabel={t.messages.thread.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />
                <input
                  type="hidden"
                  name="threadId"
                  value={activeThread.id}
                />
                <div className="space-y-2">
                  <label htmlFor="reply-body" className={labelClass}>
                    {t.messages.thread.body}
                  </label>
                  <textarea
                    id="reply-body"
                    name="body"
                    rows={3}
                    required
                    maxLength={2000}
                    className={inputClass}
                  />
                </div>
                <AttachmentField
                  id="reply-attachments"
                  label={t.messages.attachments.label}
                  hint={t.messages.attachments.hint}
                />
              </ActionForm>
            </div>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-foreground">
                {t.messages.new.title}
              </h3>
              <ActionForm
                action={startThreadAction}
                submitLabel={t.messages.new.submit}
                pendingLabel={t.messages.new.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="thread-student" className={labelClass}>
                    {t.messages.new.student}
                  </label>
                  <select
                    id="thread-student"
                    name="studentId"
                    required
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t.select}
                    </option>
                    {students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.last_name} {student.first_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="thread-subject" className={labelClass}>
                    {t.messages.new.subject}
                  </label>
                  <input
                    id="thread-subject"
                    name="subject"
                    type="text"
                    required
                    maxLength={200}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="thread-body" className={labelClass}>
                    {t.messages.new.body}
                  </label>
                  <textarea
                    id="thread-body"
                    name="body"
                    rows={3}
                    maxLength={2000}
                    className={inputClass}
                  />
                </div>

                <AttachmentField
                  id="thread-attachments"
                  label={t.messages.attachments.label}
                  hint={t.messages.attachments.hint}
                />
              </ActionForm>
            </section>

            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-foreground">
                {t.messages.list.title}
              </h3>
              {threads.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  {t.messages.list.empty}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-border">
                  {threads.map((thread) => {
                    const unread = unreadByThread.get(thread.id) ?? 0
                    return (
                      <li
                        key={thread.id}
                        className="py-3 first:pt-0 last:pb-0"
                      >
                        <Link
                          href={`/${locale}/schools/${schoolId}/messages?view=${thread.id}`}
                          className="block rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p
                              className={
                                unread > 0
                                  ? 'font-semibold text-primary'
                                  : 'font-medium text-primary'
                              }
                            >
                              {thread.subject}
                            </p>
                            <span className="flex shrink-0 items-center gap-2">
                              {unread > 0 ? (
                                <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary-soft-foreground">
                                  {unread} {t.messages.list.unread}
                                </span>
                              ) : null}
                              <span className="text-xs text-muted-foreground">
                                {formatDateTime(thread.last_message_at, locale)}
                              </span>
                            </span>
                          </div>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {studentName(thread.students) ?? '—'}
                          </p>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </SchoolShell>
  )
}
