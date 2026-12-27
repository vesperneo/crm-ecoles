'use client'

import { useState } from 'react'
import { inputClass, labelClass } from '@/lib/ui'
import { ActionForm } from '../action-form'
import { recordAttendanceAction } from '../actions'

type ClassOption = { id: string; label: string }
type StudentOption = { id: string; label: string }
type EnrollmentRow = { studentId: string; classId: string }

type Props = {
  locale: string
  schoolId: string
  classes: ClassOption[]
  students: StudentOption[]
  enrollments: EnrollmentRow[]
  labels: {
    class: string
    date: string
    students: string
    absent: string
    justified: string
    select: string
    pickClass: string
    noStudent: string
  }
  submitLabel: string
  pendingLabel: string
  errorMessages: Record<string, string>
  successMessages: Record<string, string>
}

export function AttendanceForm({
  locale,
  schoolId,
  classes,
  students,
  enrollments,
  labels,
  submitLabel,
  pendingLabel,
  errorMessages,
  successMessages,
}: Props) {
  const [classId, setClassId] = useState('')

  const classStudents = classId
    ? students.filter((student) =>
        enrollments.some(
          (enrollment) =>
            enrollment.studentId === student.id &&
            enrollment.classId === classId,
        ),
      )
    : []

  return (
    <ActionForm
      action={recordAttendanceAction}
      submitLabel={submitLabel}
      pendingLabel={pendingLabel}
      errorMessages={errorMessages}
      successMessages={successMessages}
    >
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="schoolId" value={schoolId} />

      <div className="space-y-2">
        <label htmlFor="attendance-class" className={labelClass}>
          {labels.class}
        </label>
        <select
          id="attendance-class"
          name="classId"
          required
          value={classId}
          onChange={(event) => setClassId(event.target.value)}
          className={inputClass}
        >
          <option value="" disabled>
            {labels.select}
          </option>
          {classes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <label htmlFor="attendance-date" className={labelClass}>
          {labels.date}
        </label>
        <input
          id="attendance-date"
          name="date"
          type="date"
          required
          className={inputClass}
        />
      </div>

      {classId ? (
        classStudents.length > 0 ? (
          <fieldset className="space-y-2">
            <legend className={labelClass}>{labels.students}</legend>
            {classStudents.map((student) => (
              <div
                key={student.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-3 py-2"
              >
                <span className="text-sm text-foreground">
                  {student.label}
                </span>
                <span className="flex gap-4">
                  <label className="flex items-center gap-1.5 text-sm text-foreground">
                    <input
                      type="checkbox"
                      name={`absent_${student.id}`}
                      value="absent"
                      className="size-4 rounded border-control text-primary accent-primary focus:ring-ring"
                    />
                    {labels.absent}
                  </label>
                  <label className="flex items-center gap-1.5 text-sm text-foreground">
                    <input
                      type="checkbox"
                      name={`justified_${student.id}`}
                      value="justified"
                      className="size-4 rounded border-control text-primary accent-primary focus:ring-ring"
                    />
                    {labels.justified}
                  </label>
                </span>
              </div>
            ))}
          </fieldset>
        ) : (
          <p className="text-sm text-muted-foreground">
            {labels.noStudent}
          </p>
        )
      ) : (
        <p className="text-sm text-muted-foreground">
          {labels.pickClass}
        </p>
      )}
    </ActionForm>
  )
}