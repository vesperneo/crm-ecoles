'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/forms'
import {
  parseStudentsCsv,
  validateImportRows,
  type ImportRowResult,
  type ImportState,
} from '@/lib/import'
import { importStudents } from '@/lib/server/import-students'
import { CYCLES, LEVELS_BY_CYCLE, type EducationCycle } from '@/lib/levels'
import { DEFAULT_MATERNELLE_COMPETENCIES } from '@/lib/maternelle'
import {
  cycleForLevelIn,
  listSchoolLevels,
} from '@/lib/server/school-levels'
import { assertActiveSchoolStaff } from '@/lib/server/admin'
import {
  recordAttendance,
  type AttendanceStatus,
} from '@/lib/server/attendance'
import {
  recordDisciplineIncident,
  recordPoints,
  recordSanction,
} from '@/lib/server/discipline'
import {
  ATTACHMENT_MAX_COUNT,
  ATTACHMENT_MAX_SIZE,
  canReadThread,
  sendMessage,
  startThread,
  type AttachmentInput,
} from '@/lib/server/messaging'
import { generateBulletin, validateBulletin } from '@/lib/server/bulletins'
import { createHomework } from '@/lib/server/homework'
import { recordGrade } from '@/lib/server/grades'
import { createInvoice, updateInvoice } from '@/lib/server/invoices'
import { convertLead } from '@/lib/server/leads'
import {
  broadcastNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/server/notifications'
import {
  recordPayment,
  voidPayment,
  type PaymentMethod,
} from '@/lib/server/payments'
import {
  MAX_LOGO_SIZE,
  updateSchoolProfile,
  uploadSchoolLogo,
} from '@/lib/server/school_settings'
import {
  addTimetableEntry,
  removeTimetableEntry,
} from '@/lib/server/timetable'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { addGuardian, createStudent } from '@/lib/server/students'
import { inviteMember, removeMember } from '@/lib/server/invite'
import type { Role } from '@/lib/roles'

const KNOWN_ERRORS = new Set([
  'invalid',
  'forbidden',
  'email_required',
  'account_forbidden_for_primaire',
  'duplicate',
  'class_mismatch',
  'student_not_found',
  'lead_not_found',
  'already_enrolled',
  'not_enrolled',
  'bulletin_not_found',
  'no_entries',
  'invoice_not_found',
  'invalid_file',
  'file_too_large',
  'payment_not_found',
  'already_voided',
  'entry_not_found',
  'invalid_teacher',
  'assignment_not_found',
  'member_not_found',
  'last_direction',
  'notification_not_found',
  'incident_not_found',
  'thread_not_found',
  'invalid_attachment',
  'attachment_too_large',
  'too_many_attachments',
])

const STAFF_ROLES = [
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
] as const

type ActionContext = {
  locale: 'fr' | 'ar'
  schoolId: string
  userId: string
  supabase: SupabaseClient
}

type ContextResult =
  | { ok: true; ctx: ActionContext }
  | { ok: false; state: { error: string } }

function formValue(formData: FormData, key: string): string {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

/**
 * Reads the `attachments` file inputs of a message form (lot 26). Browsers
 * submit an empty, nameless File when no file was picked: skipped. Size and
 * count are checked before buffering so oversized uploads never reach memory.
 */
async function formAttachments(formData: FormData): Promise<AttachmentInput[]> {
  const files = formData
    .getAll('attachments')
    .filter((entry): entry is File => typeof entry !== 'string')
    .filter((file) => file.size > 0 || file.name !== '')
  if (files.length === 0) return []
  if (files.length > ATTACHMENT_MAX_COUNT) {
    throw new Error('too_many_attachments')
  }
  const attachments: AttachmentInput[] = []
  for (const file of files) {
    if (file.size > ATTACHMENT_MAX_SIZE) {
      throw new Error('attachment_too_large')
    }
    attachments.push({
      fileName: file.name,
      contentType: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })
  }
  return attachments
}

function errorState(error: unknown): ActionState {
  const message =
    typeof error === 'object' &&
    error !== null &&
    'message' in error
      ? String((error as { message: unknown }).message)
      : ''
  if (KNOWN_ERRORS.has(message)) return { error: message }
  if (message.includes('class_mismatch')) return { error: 'class_mismatch' }
  if (message.includes('duplicate key')) return { error: 'duplicate' }
  if (message.includes('row-level security')) return { error: 'forbidden' }
  return { error: 'error' }
}

async function getContext(formData: FormData): Promise<ContextResult> {
  const locale = formData.get('locale') === 'ar' ? 'ar' : 'fr'
  const schoolId = formValue(formData, 'schoolId')
  if (!schoolId) return { ok: false, state: { error: 'invalid' } }

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  return {
    ok: true,
    ctx: { locale, schoolId, userId: user.id, supabase },
  }
}

async function ensureStaff(ctx: ActionContext): Promise<ActionState> {
  try {
    await assertActiveSchoolStaff(ctx.userId, ctx.schoolId, [
      'direction',
      'secretariat',
    ])
    return null
  } catch (error) {
    return errorState(error)
  }
}

function revalidateSection(ctx: ActionContext, section: string): void {
  revalidatePath(`/${ctx.locale}/schools/${ctx.schoolId}/${section}`)
}

async function classYearId(
  ctx: ActionContext,
  classId: string,
): Promise<string | null> {
  if (!classId) return null
  const { data: classRow, error } = await ctx.supabase
    .from('classes')
    .select('academic_year_id')
    .eq('id', classId)
    .eq('school_id', ctx.schoolId)
    .maybeSingle()
  if (error) throw error
  if (!classRow) return null
  return classRow.academic_year_id as string
}

export async function createStudentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const level = formValue(formData, 'level')
    const catalog = await listSchoolLevels(ctx.schoolId, ctx.supabase)
    const cycle = cycleForLevelIn(catalog, level)
    if (!cycle) return { error: 'invalid' }

    await createStudent(ctx.userId, ctx.schoolId, {
      firstName: formValue(formData, 'firstName'),
      lastName: formValue(formData, 'lastName'),
      birthDate: formValue(formData, 'birthDate') || null,
      cycle,
      level,
      email: formValue(formData, 'email') || null,
    })
    revalidateSection(ctx, 'students')
    return { ok: 'studentCreated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function addGuardianAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    await addGuardian(ctx.userId, ctx.schoolId, formValue(formData, 'studentId'), {
      firstName: formValue(formData, 'firstName'),
      lastName: formValue(formData, 'lastName'),
      email: formValue(formData, 'email'),
      phone: formValue(formData, 'phone') || null,
      relationship: formValue(formData, 'relationship'),
    })
    revalidateSection(ctx, 'students')
    return { ok: 'guardianAdded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function createYearAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const { error } = await ctx.supabase.from('academic_years').insert({
      school_id: ctx.schoolId,
      label: formValue(formData, 'label').trim(),
      starts_on: formValue(formData, 'startsOn') || null,
      ends_on: formValue(formData, 'endsOn') || null,
      is_current: formValue(formData, 'isCurrent') === 'on',
    })
    if (error) throw error
    revalidateSection(ctx, 'classes')
    return { ok: 'yearCreated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function createClassAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const level = formValue(formData, 'level')
    const catalog = await listSchoolLevels(ctx.schoolId, ctx.supabase)
    const cycle = cycleForLevelIn(catalog, level)
    if (!cycle) return { error: 'invalid' }

    const { error } = await ctx.supabase.from('classes').insert({
      school_id: ctx.schoolId,
      academic_year_id: formValue(formData, 'academicYearId'),
      name: formValue(formData, 'name').trim(),
      cycle,
      level,
    })
    if (error) throw error
    revalidateSection(ctx, 'classes')
    return { ok: 'classCreated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function enrollStudentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const studentId = formValue(formData, 'studentId')
    const classId = formValue(formData, 'classId')

    const { data: classRow, error: classError } = await ctx.supabase
      .from('classes')
      .select('id, academic_year_id')
      .eq('id', classId)
      .eq('school_id', ctx.schoolId)
      .maybeSingle()
    if (classError) throw classError
    if (!classRow) return { error: 'invalid' }

    const { error } = await ctx.supabase.from('enrollments').insert({
      school_id: ctx.schoolId,
      student_id: studentId,
      class_id: classId,
      academic_year_id: classRow.academic_year_id as string,
    })
    if (error) throw error
    revalidateSection(ctx, 'classes')
    return { ok: 'enrolled' }
  } catch (error) {
    return errorState(error)
  }
}

export async function assignTeacherAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const classId = formValue(formData, 'classId')
    const teacherUserId = formValue(formData, 'teacherUserId')
    const subject = formValue(formData, 'subject').trim() || null

    const yearId = await classYearId(ctx, classId)
    if (!yearId) return { error: 'invalid' }

    const { error } = await ctx.supabase.from('class_teachers').insert({
      school_id: ctx.schoolId,
      class_id: classId,
      academic_year_id: yearId,
      teacher_user_id: teacherUserId,
      subject,
    })
    if (error) throw error
    revalidateSection(ctx, 'classes')
    return { ok: 'teacherAssigned' }
  } catch (error) {
    return errorState(error)
  }
}

export async function removeTeacherAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const assignmentId = formValue(formData, 'assignmentId')
    const { error } = await ctx.supabase
      .from('class_teachers')
      .delete()
      .eq('id', assignmentId)
      .eq('school_id', ctx.schoolId)
    if (error) throw error
    revalidateSection(ctx, 'classes')
    return { ok: 'teacherRemoved' }
  } catch (error) {
    return errorState(error)
  }
}

export async function inviteMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const email = formValue(formData, 'email').trim().toLowerCase()
    const role = formValue(formData, 'role')
    const allowed: readonly string[] = STAFF_ROLES
    if (!email || !allowed.includes(role)) {
      return { error: 'invalid' }
    }
    await inviteMember(ctx.userId, ctx.schoolId, email, role as Role)
    revalidateSection(ctx, 'staff')
    return { ok: 'memberInvited' }
  } catch (error) {
    return errorState(error)
  }
}

export async function removeMemberAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    await removeMember(
      ctx.userId,
      ctx.schoolId,
      formValue(formData, 'membershipId'),
    )
    revalidateSection(ctx, 'staff')
    return { ok: 'memberRemoved' }
  } catch (error) {
    return errorState(error)
  }
}

export async function initializeLevelsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const { count, error: countError } = await ctx.supabase
      .from('school_levels')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', ctx.schoolId)
    if (countError) throw countError
    if (count && count > 0) return { error: 'invalid' }

    const rows: {
      school_id: string
      cycle: EducationCycle
      label: string
      position: number
      is_active: boolean
    }[] = []
    for (const cycle of CYCLES) {
      LEVELS_BY_CYCLE[cycle].forEach((label, index) => {
        rows.push({
          school_id: ctx.schoolId,
          cycle,
          label,
          position: index + 1,
          is_active: true,
        })
      })
    }

    const { error } = await ctx.supabase.from('school_levels').insert(rows)
    if (error) throw error
    revalidateSection(ctx, 'levels')
    return { ok: 'levelsInitialized' }
  } catch (error) {
    return errorState(error)
  }
}

export async function addLevelAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const cycle = formValue(formData, 'cycle')
    const label = formValue(formData, 'label').trim().toUpperCase()
    if (!(CYCLES as readonly string[]).includes(cycle) || !label) {
      return { error: 'invalid' }
    }

    const { data: existing, error: existingError } = await ctx.supabase
      .from('school_levels')
      .select('position')
      .eq('school_id', ctx.schoolId)
      .eq('cycle', cycle)
    if (existingError) throw existingError
    const position =
      ((existing ?? []) as { position: number }[]).reduce(
        (max, row) => Math.max(max, row.position),
        0,
      ) + 1

    const { error } = await ctx.supabase.from('school_levels').insert({
      school_id: ctx.schoolId,
      cycle,
      label,
      position,
      is_active: true,
    })
    if (error) throw error
    revalidateSection(ctx, 'levels')
    return { ok: 'levelAdded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function toggleLevelAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const levelId = formValue(formData, 'levelId')
    const currentlyActive = formValue(formData, 'isActive') === 'true'
    const { error } = await ctx.supabase
      .from('school_levels')
      .update({ is_active: !currentlyActive })
      .eq('id', levelId)
      .eq('school_id', ctx.schoolId)
    if (error) throw error
    revalidateSection(ctx, 'levels')
    return { ok: 'levelUpdated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function deleteLevelAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const levelId = formValue(formData, 'levelId')
    const { error } = await ctx.supabase
      .from('school_levels')
      .delete()
      .eq('id', levelId)
      .eq('school_id', ctx.schoolId)
    if (error) throw error
    revalidateSection(ctx, 'levels')
    return { ok: 'levelDeleted' }
  } catch (error) {
    return errorState(error)
  }
}

export async function initializeMaternelleCompetenciesAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const { count, error: countError } = await ctx.supabase
      .from('maternelle_competencies')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', ctx.schoolId)
    if (countError) throw countError
    if (count && count > 0) return { error: 'invalid' }

    const rows = DEFAULT_MATERNELLE_COMPETENCIES.map((competency, index) => ({
      school_id: ctx.schoolId,
      domain: competency.domain,
      label: competency.label,
      position: index + 1,
      is_active: true,
    }))
    const { error } = await ctx.supabase
      .from('maternelle_competencies')
      .insert(rows)
    if (error) throw error
    revalidateSection(ctx, 'maternelle')
    return { ok: 'competenciesInitialized' }
  } catch (error) {
    return errorState(error)
  }
}

export async function addMaternelleCompetencyAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const domain = formValue(formData, 'domain').trim()
    const label = formValue(formData, 'label').trim()
    if (!domain || !label) return { error: 'invalid' }

    const { data: existing, error: existingError } = await ctx.supabase
      .from('maternelle_competencies')
      .select('position')
      .eq('school_id', ctx.schoolId)
      .eq('domain', domain)
    if (existingError) throw existingError
    const position =
      ((existing ?? []) as { position: number }[]).reduce(
        (max, row) => Math.max(max, row.position),
        0,
      ) + 1

    const { error } = await ctx.supabase
      .from('maternelle_competencies')
      .insert({
        school_id: ctx.schoolId,
        domain,
        label,
        position,
        is_active: true,
      })
    if (error) throw error
    revalidateSection(ctx, 'maternelle')
    return { ok: 'competencyAdded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function toggleMaternelleCompetencyAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const id = formValue(formData, 'competencyId')
    const currentlyActive = formValue(formData, 'isActive') === 'true'
    const { error } = await ctx.supabase
      .from('maternelle_competencies')
      .update({ is_active: !currentlyActive })
      .eq('id', id)
      .eq('school_id', ctx.schoolId)
    if (error) throw error
    revalidateSection(ctx, 'maternelle')
    return { ok: 'competencyUpdated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function deleteMaternelleCompetencyAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const id = formValue(formData, 'competencyId')
    const { error } = await ctx.supabase
      .from('maternelle_competencies')
      .delete()
      .eq('id', id)
      .eq('school_id', ctx.schoolId)
    if (error) throw error
    revalidateSection(ctx, 'maternelle')
    return { ok: 'competencyDeleted' }
  } catch (error) {
    return errorState(error)
  }
}

export async function createLeadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const level = formValue(formData, 'level')
    const catalog = await listSchoolLevels(ctx.schoolId, ctx.supabase)
    const desiredCycle = cycleForLevelIn(catalog, level)
    if (!desiredCycle) return { error: 'invalid' }

    const { error } = await ctx.supabase.from('leads').insert({
      school_id: ctx.schoolId,
      first_name: formValue(formData, 'firstName'),
      last_name: formValue(formData, 'lastName'),
      email: formValue(formData, 'email'),
      phone: formValue(formData, 'phone').trim() || null,
      desired_cycle: desiredCycle,
      desired_level: level,
      notes: formValue(formData, 'notes').trim() || null,
    })
    if (error) throw error
    revalidateSection(ctx, 'admissions')
    return { ok: 'leadCreated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function convertLeadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    const leadId = formValue(formData, 'leadId')
    const { data: lead, error: leadError } = await ctx.supabase
      .from('leads')
      .select('id')
      .eq('id', leadId)
      .eq('school_id', ctx.schoolId)
      .maybeSingle()
    if (leadError) throw leadError
    if (!lead) return { error: 'lead_not_found' }

    await convertLead(ctx.userId, leadId)
    revalidateSection(ctx, 'admissions')
    return { ok: 'leadConverted' }
  } catch (error) {
    return errorState(error)
  }
}

export async function recordAttendanceAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const classId = formValue(formData, 'classId')
    const date = formValue(formData, 'date')
    if (!classId) return { error: 'invalid' }

    const academicYearId = await classYearId(ctx, classId)
    if (!academicYearId) return { error: 'invalid' }

    const { data: enrollmentRows, error: enrollmentError } = await ctx.supabase
      .from('enrollments')
      .select('student_id')
      .eq('school_id', ctx.schoolId)
      .eq('class_id', classId)
      .eq('academic_year_id', academicYearId)
    if (enrollmentError) throw enrollmentError

    const entries: { studentId: string; status: AttendanceStatus }[] = []
    for (const row of (enrollmentRows ?? []) as { student_id: string }[]) {
      if (formData.has(`justified_${row.student_id}`)) {
        entries.push({ studentId: row.student_id, status: 'justified' })
      } else if (formData.has(`absent_${row.student_id}`)) {
        entries.push({ studentId: row.student_id, status: 'absent' })
      }
    }
    if (entries.length === 0) return { error: 'no_entries' }

    await recordAttendance(ctx.userId, ctx.schoolId, {
      classId,
      academicYearId,
      date,
      entries,
    })
    revalidateSection(ctx, 'attendance')
    return { ok: 'attendanceRecorded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function recordDisciplineIncidentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const studentId = formValue(formData, 'studentId')
    if (!studentId) return { error: 'invalid' }

    await recordDisciplineIncident(ctx.userId, ctx.schoolId, {
      studentId,
      academicDate: formValue(formData, 'academicDate'),
      category: formValue(formData, 'category'),
      severity: formValue(formData, 'severity'),
      description: formValue(formData, 'description'),
    })
    revalidateSection(ctx, 'discipline')
    return { ok: 'incidentRecorded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function recordSanctionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const studentId = formValue(formData, 'studentId')
    if (!studentId) return { error: 'invalid' }

    await recordSanction(ctx.userId, ctx.schoolId, {
      studentId,
      academicDate: formValue(formData, 'academicDate'),
      kind: formValue(formData, 'kind'),
      description: formValue(formData, 'description'),
    })
    revalidateSection(ctx, 'discipline')
    return { ok: 'sanctionRecorded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function recordPointsAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const studentId = formValue(formData, 'studentId')
    if (!studentId) return { error: 'invalid' }

    await recordPoints(ctx.userId, ctx.schoolId, {
      studentId,
      academicDate: formValue(formData, 'academicDate'),
      delta: formValue(formData, 'delta'),
      reason: formValue(formData, 'reason'),
    })
    revalidateSection(ctx, 'discipline')
    return { ok: 'pointsRecorded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function recordGradeAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const classId = formValue(formData, 'classId')
    const studentId = formValue(formData, 'studentId')
    const subject = formValue(formData, 'subject')
    const rawValue = formValue(formData, 'value')
    if (!classId || !studentId || !rawValue) return { error: 'invalid' }

    const value = Number(rawValue)
    if (!Number.isFinite(value)) return { error: 'invalid' }

    const academicYearId = await classYearId(ctx, classId)
    if (!academicYearId) return { error: 'invalid' }

    const rawCoefficient = formValue(formData, 'coefficient')
    const rawTerm = formValue(formData, 'term')

    await recordGrade(ctx.userId, ctx.schoolId, {
      classId,
      academicYearId,
      studentId,
      subject,
      value,
      coefficient: rawCoefficient ? Number(rawCoefficient) : undefined,
      term: rawTerm ? Number(rawTerm) : undefined,
    })
    revalidateSection(ctx, 'grades')
    return { ok: 'gradeRecorded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function createHomeworkAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const classId = formValue(formData, 'classId')
    const title = formValue(formData, 'title')

    const academicYearId = await classYearId(ctx, classId)
    if (!academicYearId) return { error: 'invalid' }

    await createHomework(ctx.userId, ctx.schoolId, {
      classId,
      academicYearId,
      title,
      description: formValue(formData, 'description'),
      dueDate: formValue(formData, 'dueDate') || null,
    })
    revalidateSection(ctx, 'homework')
    return { ok: 'homeworkCreated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function generateBulletinAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const studentId = formValue(formData, 'studentId')
    const academicYearId = formValue(formData, 'academicYearId')
    const rawTerm = formValue(formData, 'term')
    if (!studentId || !academicYearId || !rawTerm) {
      return { error: 'invalid' }
    }

    await generateBulletin(ctx.userId, ctx.schoolId, {
      studentId,
      academicYearId,
      term: Number(rawTerm),
    })
    revalidateSection(ctx, 'bulletins')
    return { ok: 'bulletinGenerated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function validateBulletinAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const bulletinId = formValue(formData, 'bulletinId')
    if (!bulletinId) return { error: 'invalid' }

    await validateBulletin(ctx.userId, ctx.schoolId, bulletinId)
    revalidateSection(ctx, 'bulletins')
    return { ok: 'bulletinValidated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function createInvoiceAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const studentId = formValue(formData, 'studentId')
    const label = formValue(formData, 'label')
    const amount = formValue(formData, 'amount')
    if (!studentId || !label || !amount) return { error: 'invalid' }

    await createInvoice(ctx.userId, ctx.schoolId, {
      studentId,
      label,
      amount,
      dueDate: formValue(formData, 'dueDate') || null,
    })
    revalidateSection(ctx, 'invoices')
    return { ok: 'invoiceCreated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function recordPaymentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const invoiceId = formValue(formData, 'invoiceId')
    const amount = formValue(formData, 'amount')
    const method = formValue(formData, 'method')
    if (!invoiceId || !amount || !method) return { error: 'invalid' }

    await recordPayment(ctx.userId, ctx.schoolId, {
      invoiceId,
      amount,
      method: method as PaymentMethod,
      reference: formValue(formData, 'reference'),
      paidOn: formValue(formData, 'paidOn') || null,
    })
    revalidateSection(ctx, 'payments')
    revalidateSection(ctx, 'invoices')
    return { ok: 'paymentRecorded' }
  } catch (error) {
    return errorState(error)
  }
}

const IMPORT_MAX_FILE_SIZE = 1_000_000

type ImportContext = {
  locale: 'fr' | 'ar'
  schoolId: string
  userId: string
}

async function getImportContext(
  formData: FormData,
): Promise<
  | { ok: true; context: ImportContext }
  | { ok: false; state: ImportState }
> {
  const locale = formData.get('locale') === 'ar' ? 'ar' : 'fr'
  const schoolId = formValue(formData, 'schoolId')
  if (!schoolId) {
    return { ok: false, state: { phase: 'error', error: 'invalid' } }
  }

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  return {
    ok: true,
    context: { locale, schoolId, userId: user.id },
  }
}

export async function parseImportAction(
  _prevState: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const result = await getImportContext(formData)
  if (!result.ok) return result.state

  const file = formData.get('file')
  if (!(file instanceof File)) return { phase: 'error', error: 'invalid' }
  if (file.size === 0) return { phase: 'error', error: 'empty_file' }
  if (file.size > IMPORT_MAX_FILE_SIZE) {
    return { phase: 'error', error: 'file_too_large' }
  }

  const content = await file.text()
  const parsed = parseStudentsCsv(content)
  if (!parsed.ok) return { phase: 'error', error: parsed.error }

  const validCount = parsed.rows.filter((row) => row.ok).length
  return {
    phase: 'preview',
    rows: parsed.rows,
    validCount,
    invalidCount: parsed.rows.length - validCount,
  }
}

export async function confirmImportAction(
  _prevState: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const result = await getImportContext(formData)
  if (!result.ok) return result.state
  const { context } = result

  const raw = formValue(formData, 'rows')
  if (!raw) return { phase: 'error', error: 'invalid' }

  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return { phase: 'error', error: 'invalid' }
  }
  if (!Array.isArray(payload)) return { phase: 'error', error: 'invalid' }

  const { valid, invalid } = validateImportRows(payload)

  let importResults: ImportRowResult[]
  try {
    importResults = await importStudents(
      context.userId,
      context.schoolId,
      valid,
    )
  } catch (error) {
    return { phase: 'error', error: errorState(error)?.error ?? 'error' }
  }

  const results: ImportRowResult[] = [
    ...invalid.map((item) => ({
      index: item.index,
      ok: false,
      error: item.error,
    })),
    ...importResults,
  ].sort((a, b) => a.index - b.index)

  const importedCount = results.filter((entry) => entry.ok).length

  revalidatePath(
    `/${context.locale}/schools/${context.schoolId}/import`,
  )

  return {
    phase: 'results',
    results,
    importedCount,
    failedCount: results.length - importedCount,
  }
}

export async function voidPaymentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const paymentId = formValue(formData, 'paymentId')
    if (!paymentId) return { error: 'invalid' }

    await voidPayment(
      ctx.userId,
      ctx.schoolId,
      paymentId,
      formValue(formData, 'reason'),
    )
    revalidateSection(ctx, 'payments')
    revalidateSection(ctx, 'invoices')
    return { ok: 'paymentVoided' }
  } catch (error) {
    return errorState(error)
  }
}

export async function updateInvoiceAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const invoiceId = formValue(formData, 'invoiceId')
    const label = formValue(formData, 'label')
    const amount = formValue(formData, 'amount')
    if (!invoiceId || !label || !amount) return { error: 'invalid' }

    await updateInvoice(ctx.userId, ctx.schoolId, invoiceId, {
      label,
      amount,
      dueDate: formValue(formData, 'dueDate') || null,
    })
    revalidateSection(ctx, 'invoices')
    return { ok: 'invoiceUpdated' }
  } catch (error) {
    return errorState(error)
  }
}

export async function addTimetableEntryAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const classId = formValue(formData, 'classId')
    const academicYearId = formValue(formData, 'academicYearId')
    const dayOfWeek = Number(formValue(formData, 'dayOfWeek'))
    const period = Number(formValue(formData, 'period'))
    const subject = formValue(formData, 'subject')
    if (!classId || !academicYearId || !subject) {
      return { error: 'invalid' }
    }

    await addTimetableEntry(ctx.userId, ctx.schoolId, {
      classId,
      academicYearId,
      dayOfWeek,
      period,
      subject,
      room: formValue(formData, 'room'),
    })
    revalidateSection(ctx, 'timetable')
    return { ok: 'timetableAdded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function removeTimetableEntryAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const entryId = formValue(formData, 'entryId')
    if (!entryId) return { error: 'invalid' }

    await removeTimetableEntry(ctx.userId, ctx.schoolId, entryId)
    revalidateSection(ctx, 'timetable')
    return { ok: 'timetableDeleted' }
  } catch (error) {
    return errorState(error)
  }
}

export async function updateSchoolProfileAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    await updateSchoolProfile(ctx.userId, ctx.schoolId, {
      name: formValue(formData, 'name'),
      primaryColor: formValue(formData, 'primaryColor'),
    })
    revalidateSection(ctx, 'settings')
    return { ok: 'settingsSaved' }
  } catch (error) {
    return errorState(error)
  }
}

export async function uploadSchoolLogoAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const file = formData.get('file')
    if (!(file instanceof File)) return { error: 'invalid_file' }
    if (file.size === 0) return { error: 'invalid_file' }
    if (file.size > MAX_LOGO_SIZE) return { error: 'file_too_large' }

    const bytes = new Uint8Array(await file.arrayBuffer())
    await uploadSchoolLogo(ctx.userId, ctx.schoolId, {
      bytes,
      contentType: file.type,
    })
    revalidateSection(ctx, 'settings')
    return { ok: 'logoUploaded' }
  } catch (error) {
    return errorState(error)
  }
}

export async function broadcastNotificationAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  // Broadcasting is direction + secretariat only.
  const denied = await ensureStaff(ctx)
  if (denied) return denied

  try {
    await broadcastNotification(ctx.userId, ctx.schoolId, {
      title: formValue(formData, 'title'),
      body: formValue(formData, 'body'),
      target: formValue(formData, 'target') || 'all',
    })
    revalidateSection(ctx, 'notifications')
    return { ok: 'notificationSent' }
  } catch (error) {
    return errorState(error)
  }
}

export async function markNotificationReadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const notificationId = formValue(formData, 'notificationId')
    if (!notificationId) return { error: 'invalid' }

    await markNotificationRead(ctx.userId, ctx.schoolId, notificationId)
    revalidateSection(ctx, 'notifications')
    return { ok: 'notificationRead' }
  } catch (error) {
    return errorState(error)
  }
}

export async function markAllNotificationsReadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    await markAllNotificationsRead(ctx.userId, ctx.schoolId)
    revalidateSection(ctx, 'notifications')
    return { ok: 'allNotificationsRead' }
  } catch (error) {
    return errorState(error)
  }
}

/**
 * Opens the conversation behind a `message_received` notification (lot 25):
 * marks the notification read (best-effort) and redirects to the messages
 * page with the thread selected (`?view=`). The thread must be readable by
 * the caller through RLS (participant only); otherwise — unknown, malformed
 * or no longer accessible thread — the user is sent back to the notification
 * list, notification left as is.
 */
export async function openNotificationThreadAction(
  formData: FormData,
): Promise<void> {
  const result = await getContext(formData)
  if (!result.ok) return
  const { ctx } = result
  const notificationId = formValue(formData, 'notificationId')
  const threadId = formValue(formData, 'threadId').trim()

  let readable = false
  try {
    readable = await canReadThread(ctx.supabase, ctx.schoolId, threadId)
  } catch {
    readable = false
  }

  if (readable) {
    if (notificationId) {
      try {
        await markNotificationRead(ctx.userId, ctx.schoolId, notificationId)
      } catch {
        // Best-effort receipt: a stale notification never blocks the link.
      }
    }
    revalidateSection(ctx, 'notifications')
    redirect(`/${ctx.locale}/schools/${ctx.schoolId}/messages?view=${threadId}`)
  }

  redirect(`/${ctx.locale}/schools/${ctx.schoolId}/notifications`)
}

export async function startThreadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const studentId = formValue(formData, 'studentId')
    if (!studentId) return { error: 'invalid' }

    await startThread(ctx.userId, ctx.schoolId, {
      studentId,
      subject: formValue(formData, 'subject'),
      body: formValue(formData, 'body'),
      attachments: await formAttachments(formData),
    })
    revalidateSection(ctx, 'messages')
    return { ok: 'threadStarted' }
  } catch (error) {
    return errorState(error)
  }
}

export async function sendMessageAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const threadId = formValue(formData, 'threadId')
    if (!threadId) return { error: 'invalid' }

    await sendMessage(ctx.userId, ctx.schoolId, {
      threadId,
      body: formValue(formData, 'body'),
      attachments: await formAttachments(formData),
    })
    revalidateSection(ctx, 'messages')
    return { ok: 'messageSent' }
  } catch (error) {
    return errorState(error)
  }
}

export async function markThreadReadAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const threadId = formValue(formData, 'threadId')
    if (!threadId) return { error: 'invalid' }

    // RPC security definer : horodatage serveur et contrôle participant
    // (thread_not_found pour un fil inconnu ou étranger à l'appelant).
    const { error } = await ctx.supabase.rpc('mark_thread_read', {
      p_thread: threadId,
    })
    if (error) throw error
    revalidateSection(ctx, 'messages')
    return { ok: 'threadRead' }
  } catch (error) {
    return errorState(error)
  }
}
