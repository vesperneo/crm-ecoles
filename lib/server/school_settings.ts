import { assertActiveSchoolStaff, getAdmin } from './admin'

export type SchoolLogoInput = {
  bytes: Uint8Array
  contentType: string
}

export type UpdateSchoolProfileInput = {
  name?: string
  primaryColor?: string
}

const ALLOWED_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
])

export const MAX_LOGO_SIZE = 1_000_000

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

export async function uploadSchoolLogo(
  callerId: string,
  schoolId: string,
  input: SchoolLogoInput,
): Promise<{ logoUrl: string }> {
  await assertActiveSchoolStaff(callerId, schoolId, ['direction'])

  if (!ALLOWED_CONTENT_TYPES.has(input.contentType)) {
    throw new Error('invalid_file')
  }
  if (input.bytes.byteLength === 0) throw new Error('invalid_file')
  if (input.bytes.byteLength > MAX_LOGO_SIZE) {
    throw new Error('file_too_large')
  }

  const admin = getAdmin()
  const path = `${schoolId}/logo`

  const { error: uploadError } = await admin.storage
    .from('school-assets')
    .upload(path, input.bytes, {
      contentType: input.contentType,
      upsert: true,
    })
  if (uploadError) throw uploadError

  const { data } = admin.storage.from('school-assets').getPublicUrl(path)
  const logoUrl = `${data.publicUrl}?v=${Date.now()}`

  const { error: updateError } = await admin
    .from('schools')
    .update({ logo_url: logoUrl })
    .eq('id', schoolId)
  if (updateError) throw updateError

  return { logoUrl }
}

export async function updateSchoolProfile(
  callerId: string,
  schoolId: string,
  input: UpdateSchoolProfileInput,
): Promise<void> {
  await assertActiveSchoolStaff(callerId, schoolId, ['direction'])

  const patch: { name?: string; primary_color?: string | null } = {}

  if (input.name !== undefined) {
    const name = input.name.trim()
    if (!name) throw new Error('invalid')
    patch.name = name
  }

  if (input.primaryColor !== undefined) {
    const color = input.primaryColor.trim()
    if (color === '') {
      patch.primary_color = null
    } else if (!HEX_COLOR.test(color)) {
      throw new Error('invalid')
    } else {
      patch.primary_color = color.toLowerCase()
    }
  }

  if (Object.keys(patch).length === 0) throw new Error('invalid')

  const admin = getAdmin()
  const { error } = await admin
    .from('schools')
    .update(patch)
    .eq('id', schoolId)
  if (error) throw error
}