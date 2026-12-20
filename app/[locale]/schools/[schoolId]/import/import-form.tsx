'use client'

import { useActionState } from 'react'
import type { ImportState } from '@/lib/import'
import {
  buttonClass,
  errorNoteClass,
  inputClass,
  labelClass,
} from '@/lib/ui'
import { confirmImportAction, parseImportAction } from '../actions'

type Props = {
  locale: string
  schoolId: string
  labels: {
    file: string
    analyze: string
    analyzing: string
    previewTitle: string
    valid: string
    invalid: string
    confirm: string
    confirming: string
    resultsTitle: string
    imported: string
    failed: string
    noValidRows: string
  }
  errorMessages: Record<string, string>
}

export function ImportForm({
  locale,
  schoolId,
  labels,
  errorMessages,
}: Props) {
  const [parseState, parseAction, parsePending] =
    useActionState<ImportState, FormData>(parseImportAction, null)
  const [confirmState, confirmAction, confirmPending] =
    useActionState<ImportState, FormData>(confirmImportAction, null)

  const preview = parseState?.phase === 'preview' ? parseState : null
  const results = confirmState?.phase === 'results' ? confirmState : null
  const parseError =
    parseState?.phase === 'error'
      ? (errorMessages[parseState.error] ?? parseState.error)
      : null
  const confirmError =
    confirmState?.phase === 'error'
      ? (errorMessages[confirmState.error] ?? confirmState.error)
      : null

  const validRows = preview ? preview.rows.filter((row) => row.ok) : []

  return (
    <div className="space-y-6">
      <form action={parseAction} className="space-y-4">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="schoolId" value={schoolId} />

        <div className="space-y-2">
          <label htmlFor="import-file" className={labelClass}>
            {labels.file}
          </label>
          <input
            id="import-file"
            name="file"
            type="file"
            accept=".csv,text/csv"
            required
            className={inputClass}
          />
        </div>

        {parseError ? (
          <p role="alert" className={errorNoteClass}>
            {parseError}
          </p>
        ) : null}

        <button type="submit" disabled={parsePending} className={buttonClass}>
          {parsePending ? labels.analyzing : labels.analyze}
        </button>
      </form>

      {preview ? (
        <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm font-semibold text-zinc-950 dark:text-white">
            {labels.previewTitle}
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {labels.valid} : {preview.validCount} · {labels.invalid} :{' '}
            {preview.invalidCount}
          </p>
          <ul className="mt-3 space-y-1 text-sm">
            {preview.rows.map((row) =>
              row.ok ? (
                <li key={row.index} className="text-zinc-700 dark:text-zinc-300">
                  #{row.index} — {row.data.lastName} {row.data.firstName} —{' '}
                  {row.data.cycle}/{row.data.level}
                  {row.data.birthDate ? ` — ${row.data.birthDate}` : ''}
                  {row.data.email ? ` — ${row.data.email}` : ''}
                </li>
              ) : (
                <li
                  key={row.index}
                  className="text-red-700 dark:text-red-300"
                >
                  #{row.index} — {errorMessages[row.error] ?? row.error}
                </li>
              ),
            )}
          </ul>

          {validRows.length > 0 ? (
            <form action={confirmAction} className="mt-4 space-y-4">
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />
              <input
                type="hidden"
                name="rows"
                value={JSON.stringify(
                  validRows.map((row) => ({
                    index: row.index,
                    data: row.data,
                  })),
                )}
              />

              {confirmError ? (
                <p role="alert" className={errorNoteClass}>
                  {confirmError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={confirmPending}
                className={buttonClass}
              >
                {confirmPending ? labels.confirming : labels.confirm}
              </button>
            </form>
          ) : (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
              {labels.noValidRows}
            </p>
          )}
        </div>
      ) : null}

      {results ? (
        <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm font-semibold text-zinc-950 dark:text-white">
            {labels.resultsTitle}
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {labels.imported} : {results.importedCount} · {labels.failed} :{' '}
            {results.failedCount}
          </p>
          {results.failedCount > 0 ? (
            <ul className="mt-3 space-y-1 text-sm">
              {results.results
                .filter((entry) => !entry.ok)
                .map((entry) => (
                  <li
                    key={entry.index}
                    className="text-red-700 dark:text-red-300"
                  >
                    #{entry.index} —{' '}
                    {entry.error
                      ? (errorMessages[entry.error] ?? entry.error)
                      : ''}
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}