import Image from 'next/image'
import { notFound, redirect } from 'next/navigation'
import { listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  updateSchoolProfileAction,
  uploadSchoolLogoAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

const DEFAULT_PRIMARY_COLOR = '#047857'

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  // School settings (branding) are direction-only.
  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school?.roles.includes('direction')) notFound()

  const { data: schoolData, error: schoolError } = await supabase
    .from('schools')
    .select('name, logo_url, primary_color')
    .eq('id', schoolId)
    .single()
  if (schoolError) throw schoolError

  const name = (schoolData.name as string) ?? ''
  const logoUrl = (schoolData.logo_url as string | null) ?? null
  const primaryColor =
    (schoolData.primary_color as string | null) ?? DEFAULT_PRIMARY_COLOR

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="settings">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.settings.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.settings.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {t.settings.profile.title}
            </h3>
            <ActionForm
              action={updateSchoolProfileAction}
              submitLabel={t.settings.profile.submit}
              pendingLabel={t.settings.profile.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="settings-name" className={labelClass}>
                  {t.settings.profile.name}
                </label>
                <input
                  id="settings-name"
                  name="name"
                  defaultValue={name}
                  required
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="settings-color" className={labelClass}>
                  {t.settings.profile.color}
                </label>
                <input
                  id="settings-color"
                  name="primaryColor"
                  type="color"
                  defaultValue={primaryColor}
                  className="h-11 w-20 cursor-pointer rounded-lg border border-control bg-card p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                />
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {t.settings.logo.title}
            </h3>

            {logoUrl ? (
              <Image
                src={logoUrl}
                alt={name}
                width={96}
                height={96}
                className="mt-3 rounded-xl border border-border object-contain"
              />
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                {t.settings.logo.noLogo}
              </p>
            )}

            <p className="mt-2 text-xs text-muted-foreground">
              {t.settings.logo.hint}
            </p>

            <ActionForm
              action={uploadSchoolLogoAction}
              submitLabel={t.settings.logo.submit}
              pendingLabel={t.settings.logo.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="settings-logo" className={labelClass}>
                  {t.settings.logo.file}
                </label>
                <input
                  id="settings-logo"
                  name="file"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  required
                  className={inputClass}
                />
              </div>
            </ActionForm>
          </section>
        </div>
      </div>
    </SchoolShell>
  )
}