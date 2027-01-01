/*
 * Jeu de données de démonstration pour le Supabase LOCAL uniquement.
 *
 * Crée (ou complète de façon idempotente) une école synthétique avec :
 * - 4 comptes : direction, enseignant, 2 parents ;
 * - une année scolaire 2026-2027 courante, 2 classes (GS A et CE1 A) ;
 * - 2 élèves (un en maternelle, un en primaire), leurs responsables ;
 * - 2 factures impayées.
 *
 * Aucune donnée réelle. Le script refuse toute URL Supabase non locale.
 * Usage : npm run seed:demo (après `npm run db:start`).
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import { createClient } from '@supabase/supabase-js'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
config({ path: path.join(root, '.env.local'), quiet: true })

export const DEMO_SCHOOL_NAME = 'École Démo Les Palmiers'
export const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo-Local-2027!'
export const DEMO_ACCOUNTS = [
  {
    key: 'direction',
    email: 'direction@demo.example.test',
    role: 'direction',
    label: 'Direction',
  },
  {
    key: 'teacher',
    email: 'enseignant@demo.example.test',
    role: 'enseignant',
    label: 'Enseignant',
  },
  {
    key: 'parent1',
    email: 'parent@demo.example.test',
    role: 'parent',
    label: 'Parent (CE1)',
  },
  {
    key: 'parent2',
    email: 'parent2@demo.example.test',
    role: 'parent',
    label: 'Parent (GS)',
  },
]

export function isLocalSupabaseUrl(raw) {
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsed.hostname)
  } catch {
    return false
  }
}

function fail(message) {
  console.error(`Erreur : ${message}`)
  process.exit(1)
}

function check(result, what) {
  if (result.error) {
    throw new Error(`${what} : ${result.error.message}`)
  }
  return result.data
}

async function listAllUsers(admin) {
  const users = []
  for (let page = 1; ; page += 1) {
    const data = check(
      await admin.auth.admin.listUsers({ page, perPage: 200 }),
      'lecture des utilisateurs',
    )
    users.push(...data.users)
    if (data.users.length < 200) return users
  }
}

async function ensureUser(admin, usersByEmail, email) {
  const existing = usersByEmail.get(email)
  if (existing) {
    check(
      await admin.auth.admin.updateUserById(existing.id, {
        password: DEMO_PASSWORD,
        email_confirm: true,
      }),
      `mise à jour de ${email}`,
    )
    return existing.id
  }
  const created = check(
    await admin.auth.admin.createUser({
      email,
      password: DEMO_PASSWORD,
      email_confirm: true,
    }),
    `création de ${email}`,
  )
  if (!created.user) throw new Error(`Utilisateur non créé : ${email}`)
  usersByEmail.set(email, created.user)
  return created.user.id
}

async function ensureSchool(admin) {
  const existing = check(
    await admin
      .from('schools')
      .select('id')
      .eq('name', DEMO_SCHOOL_NAME)
      .limit(1)
      .maybeSingle(),
    'lecture de l’école de démo',
  )
  if (existing) return existing.id
  const created = check(
    await admin
      .from('schools')
      .insert({ name: DEMO_SCHOOL_NAME })
      .select('id')
      .single(),
    'création de l’école de démo',
  )
  return created.id
}

async function ensureMembership(admin, schoolId, userId, role) {
  const existing = check(
    await admin
      .from('memberships')
      .select('id')
      .eq('school_id', schoolId)
      .eq('user_id', userId)
      .eq('role', role)
      .maybeSingle(),
    'lecture de l’appartenance',
  )
  if (existing) return
  check(
    await admin
      .from('memberships')
      .insert({ school_id: schoolId, user_id: userId, role }),
    `ajout du rôle ${role}`,
  )
}

async function ensureYear(admin, schoolId) {
  const label = '2026-2027'
  const existing = check(
    await admin
      .from('academic_years')
      .select('id')
      .eq('school_id', schoolId)
      .eq('label', label)
      .maybeSingle(),
    'lecture de l’année scolaire',
  )
  if (existing) return existing.id
  const created = check(
    await admin
      .from('academic_years')
      .insert({
        school_id: schoolId,
        label,
        starts_on: '2026-09-01',
        ends_on: '2027-06-30',
        is_current: true,
      })
      .select('id')
      .single(),
    'création de l’année scolaire',
  )
  return created.id
}

async function ensureClass(admin, schoolId, yearId, name, cycle, level) {
  const existing = check(
    await admin
      .from('classes')
      .select('id')
      .eq('school_id', schoolId)
      .eq('academic_year_id', yearId)
      .eq('name', name)
      .maybeSingle(),
    `lecture de la classe ${name}`,
  )
  if (existing) return existing.id
  const created = check(
    await admin
      .from('classes')
      .insert({
        school_id: schoolId,
        academic_year_id: yearId,
        name,
        cycle,
        level,
      })
      .select('id')
      .single(),
    `création de la classe ${name}`,
  )
  return created.id
}

async function ensureStudent(admin, schoolId, firstName, lastName, cycle, level) {
  const existing = check(
    await admin
      .from('students')
      .select('id')
      .eq('school_id', schoolId)
      .eq('first_name', firstName)
      .eq('last_name', lastName)
      .eq('cycle', cycle)
      .eq('level', level)
      .limit(1)
      .maybeSingle(),
    `lecture de l’élève ${firstName} ${lastName}`,
  )
  if (existing) return existing.id
  const created = check(
    await admin
      .from('students')
      .insert({
        school_id: schoolId,
        first_name: firstName,
        last_name: lastName,
        cycle,
        level,
      })
      .select('id')
      .single(),
    `création de l’élève ${firstName} ${lastName}`,
  )
  return created.id
}

async function ensureEnrollment(admin, schoolId, studentId, classId, yearId) {
  const existing = check(
    await admin
      .from('enrollments')
      .select('id')
      .eq('student_id', studentId)
      .eq('academic_year_id', yearId)
      .maybeSingle(),
    'lecture de l’inscription',
  )
  if (existing) return
  check(
    await admin.from('enrollments').insert({
      school_id: schoolId,
      student_id: studentId,
      class_id: classId,
      academic_year_id: yearId,
    }),
    'inscription de l’élève',
  )
}

async function ensureClassTeacher(
  admin,
  schoolId,
  classId,
  yearId,
  teacherId,
  subject,
) {
  const existing = check(
    await admin
      .from('class_teachers')
      .select('id')
      .eq('class_id', classId)
      .eq('academic_year_id', yearId)
      .eq('teacher_user_id', teacherId)
      .maybeSingle(),
    'lecture de l’affectation enseignant',
  )
  if (existing) return
  check(
    await admin.from('class_teachers').insert({
      school_id: schoolId,
      class_id: classId,
      academic_year_id: yearId,
      teacher_user_id: teacherId,
      subject,
    }),
    'affectation de l’enseignant',
  )
}

async function ensureGuardian(
  admin,
  schoolId,
  userId,
  firstName,
  lastName,
  email,
  phone,
) {
  const existing = check(
    await admin
      .from('guardians')
      .select('id, user_id')
      .eq('school_id', schoolId)
      .eq('email', email)
      .maybeSingle(),
    `lecture du responsable ${email}`,
  )
  if (existing) {
    if (!existing.user_id) {
      check(
        await admin
          .from('guardians')
          .update({ user_id: userId })
          .eq('id', existing.id),
        'rattachement du compte responsable',
      )
    }
    return existing.id
  }
  const created = check(
    await admin
      .from('guardians')
      .insert({
        school_id: schoolId,
        user_id: userId,
        first_name: firstName,
        last_name: lastName,
        email,
        phone,
      })
      .select('id')
      .single(),
    `création du responsable ${email}`,
  )
  return created.id
}

async function ensureStudentGuardian(
  admin,
  schoolId,
  studentId,
  guardianId,
  relationship,
) {
  const existing = check(
    await admin
      .from('student_guardians')
      .select('student_id')
      .eq('student_id', studentId)
      .eq('guardian_id', guardianId)
      .maybeSingle(),
    'lecture du lien élève-responsable',
  )
  if (existing) return
  check(
    await admin.from('student_guardians').insert({
      school_id: schoolId,
      student_id: studentId,
      guardian_id: guardianId,
      relationship,
    }),
    'lien élève-responsable',
  )
}

async function ensureInvoice(
  admin,
  schoolId,
  studentId,
  label,
  amount,
  dueDate,
  createdBy,
) {
  const existing = check(
    await admin
      .from('invoices')
      .select('id')
      .eq('school_id', schoolId)
      .eq('student_id', studentId)
      .eq('label', label)
      .limit(1)
      .maybeSingle(),
    'lecture de la facture',
  )
  if (existing) return
  check(
    await admin.from('invoices').insert({
      school_id: schoolId,
      student_id: studentId,
      label,
      amount,
      due_date: dueDate,
      created_by: createdBy,
    }),
    'création de la facture',
  )
}

async function main() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    fail('SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY requis dans .env.local')
  }
  if (!isLocalSupabaseUrl(url)) {
    fail(
      `refus de semer une base non locale (${url}). Ce script est réservé à Supabase local (127.0.0.1/localhost).`,
    )
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Échoue tôt avec un message clair si la stack locale n'est pas démarrée.
  try {
    check(await admin.from('schools').select('id').limit(1), 'connexion Supabase')
  } catch (error) {
    fail(
      `${error instanceof Error ? error.message : String(error)} — démarrer la stack avec « npm run db:start ».`,
    )
  }

  const users = await listAllUsers(admin)
  const usersByEmail = new Map(
    users.map((user) => [String(user.email ?? '').toLowerCase(), user]),
  )

  const schoolId = await ensureSchool(admin)
  const userIds = {}
  for (const account of DEMO_ACCOUNTS) {
    const email = account.email.toLowerCase()
    userIds[account.key] = await ensureUser(admin, usersByEmail, email)
    await ensureMembership(admin, schoolId, userIds[account.key], account.role)
  }

  const yearId = await ensureYear(admin, schoolId)
  const gsClassId = await ensureClass(admin, schoolId, yearId, 'GS A', 'maternelle', 'GS')
  const ce1ClassId = await ensureClass(admin, schoolId, yearId, 'CE1 A', 'primaire', 'CE1')

  const linaId = await ensureStudent(admin, schoolId, 'Lina', 'El Amrani', 'primaire', 'CE1')
  const youssefId = await ensureStudent(admin, schoolId, 'Youssef', 'Benali', 'maternelle', 'GS')

  await ensureEnrollment(admin, schoolId, linaId, ce1ClassId, yearId)
  await ensureEnrollment(admin, schoolId, youssefId, gsClassId, yearId)
  await ensureClassTeacher(
    admin,
    schoolId,
    ce1ClassId,
    yearId,
    userIds.teacher,
    'Français',
  )

  const parent1 = await ensureGuardian(
    admin,
    schoolId,
    userIds.parent1,
    'Nadia',
    'El Amrani',
    'parent@demo.example.test',
    '+212600000001',
  )
  const parent2 = await ensureGuardian(
    admin,
    schoolId,
    userIds.parent2,
    'Karim',
    'Benali',
    'parent2@demo.example.test',
    '+212600000002',
  )
  await ensureStudentGuardian(admin, schoolId, linaId, parent1, 'mother')
  await ensureStudentGuardian(admin, schoolId, youssefId, parent2, 'father')

  await ensureInvoice(
    admin,
    schoolId,
    linaId,
    'Scolarité T1 2026-2027',
    '1500.00',
    '2026-10-15',
    userIds.direction,
  )
  await ensureInvoice(
    admin,
    schoolId,
    youssefId,
    'Scolarité T1 2026-2027',
    '1200.00',
    '2026-10-15',
    userIds.direction,
  )

  console.log('Jeu de démonstration local prêt (idempotent).')
  console.log(`École : ${DEMO_SCHOOL_NAME}`)
  console.log(`API   : ${url}`)
  console.log('')
  console.log('Comptes (mot de passe commun : ' + DEMO_PASSWORD + ')')
  for (const account of DEMO_ACCOUNTS) {
    console.log(`- ${account.label.padEnd(13)} ${account.email}`)
  }
  console.log('')
  console.log('Données : 2 classes (GS A, CE1 A), 2 élèves, 2 responsables, 2 factures impayées.')
  console.log('Connexion web : http://127.0.0.1:3000 (npm run dev)')
  console.log('Pour tout effacer : npm run db:reset (local uniquement).')
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  await main()
}
