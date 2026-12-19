'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/forms'
import { cycleForLevel } from '@/lib/levels'
import { assertActiveSchoolStaff } from '@/lib/server/admin'
import { convertLead } from '@/lib/server/leads'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { addGuardian, createStudent } from '@/lib/server/students'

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
])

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

export async function createStudentAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await getContext(formData)
  if (!result.ok) return result.state
  const { ctx } = result

  try {
    const level = formValue(formData, 'level')
    const cycle = cycleForLevel(level)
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
    const cycle = cycleForLevel(level)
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
    const desiredCycle = cycleForLevel(level)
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
