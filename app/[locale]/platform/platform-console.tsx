'use client'

import { useActionState, useMemo, useState } from 'react'
import {
  BanIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CircleCheckIcon,
  CreditCardIcon,
  PlusIcon,
  SchoolIcon,
  SearchIcon,
  XIcon,
} from '@/components/icons'
import { formatMAD } from '@/lib/format'
import { inputClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { setSchoolStatusAction } from './actions'
import { CreateSchoolDialog, SchoolDetailPanel } from './platform-panels'

const messages = { fr, ar }

type Locale = 'fr' | 'ar'

export type PlatformSubscription = {
  plan: string
  startsOn: string | null
  endsOn: string | null
  amount: string | number | null
  notes: string | null
}

export type PlatformStaff = {
  membershipId: string
  email: string
  role: string
}

export type PlatformSchool = {
  id: string
  name: string
  status: string
  createdAt: string
  subscription: PlatformSubscription | null
  staff: PlatformStaff[]
}

type StatusFilter = 'all' | 'active' | 'suspended'
type SortKey = 'name' | 'status' | 'createdAt'
type SortDir = 'asc' | 'desc'
type KpiPreset = 'all' | 'active' | 'suspended' | 'subscribed'

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'

const compactPrimary = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-colors duration-200 hover:bg-primary-hover ${focusRing} disabled:cursor-not-allowed disabled:opacity-60`

const compactGhost = `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-control bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors duration-200 hover:bg-muted ${focusRing}`

function StatusBadge({
  status,
  labels,
}: {
  status: string
  labels: Record<string, string>
}) {
  const active = status === 'active'
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
        active
          ? 'bg-success-soft text-success-soft-foreground'
          : 'bg-danger-soft text-danger-soft-foreground'
      }`}
    >
      {active ? (
        <CircleCheckIcon className="size-3.5" />
      ) : (
        <BanIcon className="size-3.5" />
      )}
      {labels[status] ?? status}
    </span>
  )
}

function SubscriptionCell({
  subscription,
  noLabel,
  periodLabel,
}: {
  subscription: PlatformSubscription | null
  noLabel: string
  periodLabel: string
}) {
  if (!subscription) {
    return <span className="text-sm text-muted-foreground">{noLabel}</span>
  }
  const period = [subscription.startsOn, subscription.endsOn]
    .filter(Boolean)
    .join(' → ')
  return (
    <div>
      <p className="font-medium text-foreground">{subscription.plan}</p>
      <p className="text-xs text-muted-foreground">
        {period || periodLabel}
        {subscription.amount != null ? ` · ${formatMAD(subscription.amount)}` : ''}
      </p>
    </div>
  )
}

/** Compact activate/suspend action for a table row or card. */
function StatusToggle({
  locale,
  school,
}: {
  locale: Locale
  school: PlatformSchool
}) {
  const t = messages[locale]
  const p = t.platform
  const active = school.status === 'active'
  const errorMessages = { ...t.admin.errors, ...p.errors } as Record<
    string,
    string
  >
  const [state, formAction, pending] = useActionState(
    setSchoolStatusAction,
    null,
  )
  const errorCode = state && 'error' in state ? state.error : null

  return (
    <div className="flex flex-col items-end gap-1">
      <form action={formAction} aria-busy={pending} className="inline-flex">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="schoolId" value={school.id} />
        <input
          type="hidden"
          name="status"
          value={active ? 'suspended' : 'active'}
        />
        <button
          type="submit"
          disabled={pending}
          className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors duration-200 ${focusRing} disabled:cursor-not-allowed disabled:opacity-60 ${
            active
              ? 'border-control text-foreground hover:bg-muted'
              : 'border-primary text-primary hover:bg-primary-soft'
          }`}
        >
          {pending ? (
            <span
              aria-hidden="true"
              className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          ) : null}
          {active ? p.schools.suspend : p.schools.enable}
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

function KpiCard({
  icon: Icon,
  label,
  value,
  active,
  onClick,
}: {
  icon: typeof SchoolIcon
  label: string
  value: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-start transition-colors duration-200 ${focusRing} ${
        active
          ? 'border-primary bg-primary-soft'
          : 'border-border bg-card hover:border-primary'
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
          active
            ? 'bg-primary text-on-primary'
            : 'bg-muted text-muted-foreground'
        }`}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0">
        <span
          className={`block font-heading text-2xl font-semibold tabular-nums ${
            active ? 'text-primary-soft-foreground' : 'text-foreground'
          }`}
        >
          {value}
        </span>
        <span
          className={`block truncate text-xs font-medium ${
            active ? 'text-primary-soft-foreground' : 'text-muted-foreground'
          }`}
        >
          {label}
        </span>
      </span>
    </button>
  )
}

function SortHeader({
  label,
  sortKey,
  current,
  onSort,
  align = 'start',
}: {
  label: string
  sortKey: SortKey
  current: { key: SortKey; dir: SortDir }
  onSort: (key: SortKey) => void
  align?: 'start' | 'end'
}) {
  const active = current.key === sortKey
  return (
    <th
      scope="col"
      aria-sort={
        active
          ? current.dir === 'asc'
            ? 'ascending'
            : 'descending'
          : 'none'
      }
      className={`px-4 py-3 font-medium ${align === 'end' ? 'text-end' : 'text-start'}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`group inline-flex cursor-pointer items-center gap-1 rounded transition-colors duration-150 hover:text-foreground ${focusRing}`}
      >
        {label}
        {active ? (
          current.dir === 'asc' ? (
            <ChevronUpIcon className="size-3.5" />
          ) : (
            <ChevronDownIcon className="size-3.5" />
          )
        ) : (
          <ChevronDownIcon className="size-3.5 opacity-0 transition-opacity duration-150 group-hover:opacity-40" />
        )}
      </button>
    </th>
  )
}

function EmptyState({
  icon: Icon,
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon: typeof SchoolIcon
  title: string
  text: string
  actionLabel: string
  onAction: () => void
}) {
  return (
    <div className="rounded-xl border border-dashed border-control bg-card px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="mx-auto flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground"
      >
        <Icon className="size-6" />
      </span>
      <p className="mt-4 text-base font-semibold text-foreground">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        {text}
      </p>
      <button
        type="button"
        onClick={onAction}
        className={`${compactPrimary} mt-5`}
      >
        {actionLabel}
      </button>
    </div>
  )
}

export function PlatformConsole({
  locale,
  schools,
}: {
  locale: Locale
  schools: PlatformSchool[]
}) {
  const t = messages[locale]
  const p = t.platform
  const statusLabels = p.schools.status as Record<string, string>

  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [subscribedOnly, setSubscribedOnly] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({
    key: 'name',
    dir: 'asc',
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)

  const kpis = useMemo(
    () => ({
      total: schools.length,
      active: schools.filter((s) => s.status === 'active').length,
      suspended: schools.filter((s) => s.status === 'suspended').length,
      subscribed: schools.filter((s) => s.subscription != null).length,
    }),
    [schools],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = schools.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false
      if (subscribedOnly && s.subscription == null) return false
      if (q && !s.name.toLowerCase().includes(q)) return false
      return true
    })
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      let cmp = 0
      if (sort.key === 'name') cmp = a.name.localeCompare(b.name, 'fr')
      else if (sort.key === 'status') cmp = a.status.localeCompare(b.status)
      else cmp = a.createdAt.localeCompare(b.createdAt)
      return cmp * dir
    })
  }, [schools, query, statusFilter, subscribedOnly, sort])

  const selectedSchool =
    schools.find((s) => s.id === selectedId) ?? null
  const isFiltered =
    query.trim() !== '' || statusFilter !== 'all' || subscribedOnly

  const applyPreset = (preset: KpiPreset) => {
    if (preset === 'subscribed') {
      setSubscribedOnly(true)
      setStatusFilter('all')
    } else {
      setSubscribedOnly(false)
      setStatusFilter(preset)
    }
  }

  const onSort = (key: SortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    )

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setSubscribedOnly(false)
  }

  return (
    <div className="space-y-6">
      <section
        aria-label={p.kpi.title}
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <KpiCard
          icon={SchoolIcon}
          label={p.kpi.total}
          value={kpis.total}
          active={statusFilter === 'all' && !subscribedOnly}
          onClick={() => applyPreset('all')}
        />
        <KpiCard
          icon={CircleCheckIcon}
          label={p.kpi.active}
          value={kpis.active}
          active={statusFilter === 'active'}
          onClick={() => applyPreset('active')}
        />
        <KpiCard
          icon={BanIcon}
          label={p.kpi.suspended}
          value={kpis.suspended}
          active={statusFilter === 'suspended'}
          onClick={() => applyPreset('suspended')}
        />
        <KpiCard
          icon={CreditCardIcon}
          label={p.kpi.subscribed}
          value={kpis.subscribed}
          active={subscribedOnly}
          onClick={() => applyPreset('subscribed')}
        />
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-64">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={p.search.placeholder}
            aria-label={p.search.label}
            className={`${inputClass} ps-10`}
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={p.search.clear}
              className={`absolute end-2 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground ${focusRing}`}
            >
              <XIcon className="size-4" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className={compactPrimary}
        >
          <PlusIcon className="size-4" />
          {p.toolbar.create}
        </button>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-sm text-muted-foreground">
          {filtered.length} / {schools.length} {p.toolbar.results}
        </p>
        {isFiltered ? (
          <button
            type="button"
            onClick={clearFilters}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-primary transition-colors duration-200 hover:bg-primary-soft ${focusRing}`}
          >
            <XIcon className="size-4" />
            {p.toolbar.clear}
          </button>
        ) : null}
      </div>

      {schools.length === 0 ? (
        <EmptyState
          icon={SchoolIcon}
          title={p.empty.noSchoolsTitle}
          text={p.empty.noSchoolsText}
          actionLabel={p.toolbar.create}
          onAction={() => setCreateOpen(true)}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchIcon}
          title={p.empty.noResultsTitle}
          text={p.empty.noResultsText}
          actionLabel={p.toolbar.clear}
          onAction={clearFilters}
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-border bg-card lg:block">
            <table className="w-full text-sm">
              <caption className="sr-only">{p.table.caption}</caption>
              <thead className="border-b border-border bg-muted text-muted-foreground">
                <tr>
                  <SortHeader
                    label={p.table.school}
                    sortKey="name"
                    current={sort}
                    onSort={onSort}
                  />
                  <SortHeader
                    label={p.table.status}
                    sortKey="status"
                    current={sort}
                    onSort={onSort}
                  />
                  <th
                    scope="col"
                    className="px-4 py-3 text-start font-medium"
                  >
                    {p.table.subscription}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3 text-end font-medium"
                  >
                    {p.table.actions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((school) => (
                  <tr
                    key={school.id}
                    className="transition-colors duration-150 hover:bg-muted"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft font-heading text-sm font-semibold text-primary-soft-foreground"
                        >
                          {school.name.trim().charAt(0).toUpperCase() || '?'}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">
                            {school.name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {p.schools.created} :{' '}
                            {school.createdAt.slice(0, 10)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={school.status}
                        labels={statusLabels}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <SubscriptionCell
                        subscription={school.subscription}
                        noLabel={p.schools.noSubscription}
                        periodLabel="—"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedId(school.id)}
                          className={compactGhost}
                        >
                          {p.table.manageAction}
                        </button>
                        <StatusToggle locale={locale} school={school} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="space-y-3 lg:hidden">
            {filtered.map((school) => (
              <li
                key={school.id}
                className="rounded-xl border border-border bg-card p-4 text-card-foreground"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft font-heading text-sm font-semibold text-primary-soft-foreground"
                    >
                      {school.name.trim().charAt(0).toUpperCase() || '?'}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-foreground">
                        {school.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {p.schools.created} :{' '}
                        {school.createdAt.slice(0, 10)}
                      </p>
                    </div>
                  </div>
                  <StatusBadge
                    status={school.status}
                    labels={statusLabels}
                  />
                </div>
                <div className="mt-3 border-t border-border pt-3">
                  <SubscriptionCell
                    subscription={school.subscription}
                    noLabel={p.schools.noSubscription}
                    periodLabel="—"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(school.id)}
                    className={compactGhost}
                  >
                    {p.table.manageAction}
                  </button>
                  <StatusToggle locale={locale} school={school} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <SchoolDetailPanel
        locale={locale}
        school={selectedSchool}
        onClose={() => setSelectedId(null)}
      />
      <CreateSchoolDialog
        locale={locale}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
      />
    </div>
  )
}