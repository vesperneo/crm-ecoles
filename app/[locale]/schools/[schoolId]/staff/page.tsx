import { notFound, redirect } from 'next/navigation'
import { getUserEmails } from '@/lib/server/admin'
import { listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { inviteMemberAction, removeMemberAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

const STAFF_ROLES = [
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
] as const

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type MemberRow = { id: string; user_id: string; role: string }

export default async function StaffPage({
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

  // Staff management is direction-only.
  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school?.roles.includes('direction')) notFound()

  const { data: memberData, error: memberError } = await supabase
    .from('memberships')
    .select('id, user_id, role')
    .eq('school_id', schoolId)
    .in('role', [...STAFF_ROLES])
    .order('role')
  if (memberError) throw memberError

  const members = (memberData ?? []) as unknown as MemberRow[]
  const emails = await getUserEmails(members.map((member) => member.user_id))

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="staff">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.staff.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.staff.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.staff.list.title}
            </h3>
            {members.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.staff.list.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {members.map((member) => {
                  const email =
                    emails.get(member.user_id) ?? member.user_id
                  const canRevoke = member.user_id !== user.id
                  return (
                    <li
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-zinc-950 dark:text-white">
                          {email}
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                          {roleLabels[member.role] ?? member.role}
                        </p>
                      </div>
                      {canRevoke ? (
                        <div className="w-36 shrink-0">
                          <ActionForm
                            action={removeMemberAction}
                            submitLabel={t.staff.list.revoke}
                            pendingLabel={t.staff.list.revokePending}
                            errorMessages={t.errors}
                            successMessages={t.success}
                          >
                            <input
                              type="hidden"
                              name="locale"
                              value={locale}
                            />
                            <input
                              type="hidden"
                              name="schoolId"
                              value={schoolId}
                            />
                            <input
                              type="hidden"
                              name="membershipId"
                              value={member.id}
                            />
                          </ActionForm>
                        </div>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.staff.invite.title}
            </h3>
            <ActionForm
              action={inviteMemberAction}
              submitLabel={t.staff.invite.submit}
              pendingLabel={t.staff.invite.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="staff-email" className={labelClass}>
                  {t.staff.invite.email}
                </label>
                <input
                  id="staff-email"
                  name="email"
                  type="email"
                  required
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="staff-role" className={labelClass}>
                  {t.staff.invite.role}
                </label>
                <select
                  id="staff-role"
                  name="role"
                  required
                  defaultValue="enseignant"
                  className={inputClass}
                >
                  {STAFF_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {roleLabels[role] ?? role}
                    </option>
                  ))}
                </select>
              </div>
            </ActionForm>
          </section>
        </div>
      </div>
    </SchoolShell>
  )
}