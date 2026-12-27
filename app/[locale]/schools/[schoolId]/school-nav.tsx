'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  LanguagesIcon,
  MenuIcon,
  SchoolIcon,
  XIcon,
  navIconByKey,
} from '@/components/icons'

export type NavItem = {
  key: string
  href: string
  label: string
}

export type NavGroup = {
  label: string
  items: NavItem[]
}

type Props = {
  dir: 'ltr' | 'rtl'
  locale: 'fr' | 'ar'
  schoolName: string
  pageTitle: string
  appName: string
  groups: NavGroup[]
  active: string
  schoolsHref: string
  schoolsLabel: string
  switchHref: string
  switchLabel: string
  labels: {
    skipToContent: string
    openMenu: string
    closeMenu: string
    mainNav: string
    language: string
  }
  children: ReactNode
}

const focusRingCard =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'

export function SchoolNav({
  dir,
  locale,
  schoolName,
  pageTitle,
  appName,
  groups,
  active,
  schoolsHref,
  schoolsLabel,
  switchHref,
  switchLabel,
  labels,
  children,
}: Props) {
  const [open, setOpen] = useState(false)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const asideRef = useRef<HTMLElement>(null)
  const initial = schoolName.trim().charAt(0).toUpperCase() || '?'

  useEffect(() => {
    if (!open) return

    closeRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        toggleRef.current?.focus()
        return
      }

      if (event.key !== 'Tab' || !asideRef.current) return

      const focusable = Array.from(
        asideRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled])',
        ),
      ).filter((element) => element.offsetParent !== null)

      if (focusable.length === 0) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const activeElement = document.activeElement

      if (event.shiftKey) {
        if (activeElement === first || !asideRef.current.contains(activeElement)) {
          event.preventDefault()
          last.focus()
        }
      } else if (activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    const media = window.matchMedia('(min-width: 1024px)')
    const handleBreakpoint = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)
    media.addEventListener('change', handleBreakpoint)

    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', handleKeyDown)
      media.removeEventListener('change', handleBreakpoint)
    }
  }, [open])

  const closeAndRestoreFocus = () => {
    setOpen(false)
    toggleRef.current?.focus()
  }

  return (
    <div
      dir={dir}
      lang={locale}
      className="min-h-dvh bg-background text-foreground"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:bg-primary focus:px-4 focus:text-sm focus:font-semibold focus:text-on-primary focus:shadow-lg"
      >
        {labels.skipToContent}
      </a>

      <div className="flex min-h-dvh">
        {open ? (
          <div
            aria-hidden="true"
            onClick={closeAndRestoreFocus}
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          />
        ) : null}

        <aside
          ref={asideRef}
          id="school-nav-panel"
          role={open ? 'dialog' : undefined}
          aria-modal={open ? true : undefined}
          aria-label={open ? schoolName : undefined}
          className={`${
            open ? 'flex' : 'hidden'
          } fixed inset-y-0 start-0 z-50 w-72 max-w-[85vw] flex-col overflow-hidden border-e border-border bg-card shadow-xl lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-dvh lg:w-64 lg:max-w-none lg:shrink-0 lg:shadow-none print:hidden`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-3">
            <Link
              href={schoolsHref}
              className={`flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 transition-colors duration-200 hover:bg-muted ${focusRingCard}`}
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary font-heading text-sm font-semibold text-on-primary"
              >
                {initial}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground">
                  {schoolName}
                </span>
                <span className="block truncate font-heading text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  {appName}
                </span>
              </span>
            </Link>
            <button
              ref={closeRef}
              type="button"
              onClick={closeAndRestoreFocus}
              aria-label={labels.closeMenu}
              className={`inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground lg:hidden ${focusRingCard}`}
            >
              <XIcon className="size-5" />
            </button>
          </div>

          <nav
            aria-label={labels.mainNav}
            className="flex-1 overflow-y-auto px-3 py-3"
          >
            {groups.map((group) => (
              <div key={group.label} className="mb-5 last:mb-0">
                <p className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = navIconByKey[item.key] ?? SchoolIcon
                    const isActive = item.key === active
                    return (
                      <li key={item.key}>
                        <Link
                          href={item.href}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => setOpen(false)}
                          className={`group flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-200 ${focusRingCard} ${
                            isActive
                              ? 'bg-primary-soft font-semibold text-primary-soft-foreground'
                              : 'font-medium text-muted-foreground hover:bg-muted hover:text-foreground'
                          }`}
                        >
                          <Icon
                            className={`size-5 shrink-0 ${
                              isActive
                                ? 'text-primary'
                                : 'text-muted-foreground group-hover:text-foreground'
                            }`}
                          />
                          <span className="min-w-0 truncate">{item.label}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="space-y-0.5 border-t border-border p-3">
            <Link
              href={schoolsHref}
              onClick={() => setOpen(false)}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground ${focusRingCard}`}
            >
              <SchoolIcon className="size-5 shrink-0" />
              <span className="min-w-0 truncate">{schoolsLabel}</span>
            </Link>
            <Link
              href={switchHref}
              hrefLang={locale === 'fr' ? 'ar' : 'fr'}
              lang={locale === 'fr' ? 'ar' : 'fr'}
              dir={locale === 'fr' ? 'rtl' : 'ltr'}
              aria-label={switchLabel}
              onClick={() => setOpen(false)}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground ${focusRingCard}`}
            >
              <LanguagesIcon className="size-5 shrink-0" />
              <span className="min-w-0 truncate">
                {locale === 'fr' ? 'العربية' : 'Français'}
              </span>
            </Link>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-card/95 px-2 backdrop-blur lg:hidden print:hidden">
            <button
              ref={toggleRef}
              type="button"
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="school-nav-panel"
              aria-label={labels.openMenu}
              className={`inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors duration-200 hover:bg-muted ${focusRingCard}`}
            >
              <MenuIcon className="size-5" />
            </button>
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary font-heading text-xs font-semibold text-on-primary"
            >
              {initial}
            </span>
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
              {schoolName}
            </p>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1">
            <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
              <h1 className="sr-only">{pageTitle}</h1>
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
