'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { ActionState } from '@/lib/forms'
import { parseAmount } from '@/lib/server/invoices'
import { assignSchoolRole, revokeSchoolRole } from '@/lib/server/platform'
import { createSupabaseServerClient } from '@/lib/server/ssr'

const KNOWN_ERRORS = new Set([
  'invalid',
  'forbidden',
  'invalid_name',
  'invalid_status',
  'invalid_subscription',
  'school_not_found',
  'member_not_found',
  'last_direction',
])

type PlatformContext = {
  locale: 'fr' | 'ar'
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>
}

async function getContext(formData: FormData): Promise<PlatformContext> {
  const locale = formData.get('locale') === 'ar' ? 'ar' : 'fr'
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)
  return { locale, supabase }
}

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
  if (message.includes('invalid_subscription')) {
    return { error: 'invalid_subscription' }
  }
  if (message.includes('school_not_found')) {
    return { error: 'school_not_found' }
  }
  if (message.includes('invalid_name')) return { error: 'invalid_name' }
  if (message.includes('invalid_status')) return { error: 'invalid_status' }
  if (message.includes('forbidden')) return { error: 'forbidden' }
  return { error: 'error' }
}

export async function createSchoolAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { locale, supabase } = await getContext(formData)

  const name = formValue(formData, 'name').trim()
  if (!name) return { error: 'invalid' }

  const { error } = await supabase.rpc('create_school', { p_name: name })
  if (error) return errorState(error)

  revalidatePath(`/${locale}/platform`)
  return { ok: 'schoolCreated' }
}

export async function setSchoolStatusAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { locale, supabase } = await getContext(formData)

  const schoolId = formValue(formData, 'schoolId')
  const status = formValue(formData, 'status')
  if (!schoolId) return { error: 'invalid' }
  if (status !== 'active' && status !== 'suspended') {
    return { error: 'invalid' }
  }

  const { error } = await supabase.rpc('set_school_status', {
    p_school: schoolId,
    p_status: status,
  })
  if (error) return errorState(error)

  revalidatePath(`/${locale}/platform`)
  return { ok: 'statusChanged' }
}

export async function setSubscriptionAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { locale, supabase } = await getContext(formData)

  const schoolId = formValue(formData, 'schoolId')
  const plan = formValue(formData, 'plan').trim()
  if (!schoolId || !plan) return { error: 'invalid' }

  const startsOn = formValue(formData, 'startsOn')
  const endsOn = formValue(formData, 'endsOn')
  if (startsOn && !/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) {
    return { error: 'invalid' }
  }
  if (endsOn && !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) {
    return { error: 'invalid' }
  }

  const rawAmount = formValue(formData, 'amount').trim()
  let amount: string | null = null
  if (rawAmount) {
    try {
      amount = parseAmount(rawAmount)
    } catch {
      return { error: 'invalid' }
    }
  }

  const { error } = await supabase.rpc('set_subscription', {
    p_school: schoolId,
    p_plan: plan,
    p_starts_on: startsOn || null,
    p_ends_on: endsOn || null,
    p_amount: amount,
    p_notes: formValue(formData, 'notes').trim() || null,
  })
  if (error) return errorState(error)

  revalidatePath(`/${locale}/platform`)
  return { ok: 'subscriptionSaved' }
}

export async function assignSchoolRoleAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { locale, supabase } = await getContext(formData)

  const schoolId = formValue(formData, 'schoolId')
  const email = formValue(formData, 'email')
  const role = formValue(formData, 'role')
  if (!schoolId || !email || !role) return { error: 'invalid' }

  try {
    await assignSchoolRole(supabase, schoolId, email, role)
    revalidatePath(`/${locale}/platform`)
    return { ok: 'adminAssigned' }
  } catch (error) {
    return errorState(error)
  }
}

export async function revokeSchoolRoleAction(
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { locale, supabase } = await getContext(formData)

  const schoolId = formValue(formData, 'schoolId')
  const membershipId = formValue(formData, 'membershipId')
  if (!schoolId || !membershipId) return { error: 'invalid' }

  try {
    await revokeSchoolRole(supabase, schoolId, membershipId)
    revalidatePath(`/${locale}/platform`)
    return { ok: 'memberRemoved' }
  } catch (error) {
    return errorState(error)
  }
}