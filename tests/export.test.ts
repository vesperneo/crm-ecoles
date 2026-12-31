import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, test } from 'vitest'
import { parseStudentsCsv } from '../lib/import'
import { assertActiveSchoolStaff } from '../lib/server/admin'
import {
  buildInvoicesCsv,
  buildPaymentsCsv,
  buildStudentsCsv,
  normalizeInvoiceExportFilter,
  parseAccountingDate,
} from '../lib/server/export'
import { createInvoice } from '../lib/server/invoices'
import { recordPayment, voidPayment } from '../lib/server/payments'
import { createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

let A: string
let dir: { id: string; client: SupabaseClient }

beforeAll(async () => {
  A = await createSchool(`Ecole export ${crypto.randomUUID()}`)
  dir = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dir.id, 'direction')

  await createStudent(dir.id, A, {
    firstName: 'Lina',
    lastName: 'Benali',
    cycle: 'primaire',
    level: 'CM1',
    birthDate: '2015-03-10',
  })
  await createStudent(dir.id, A, {
    firstName: 'Adam',
    lastName: 'Idrissi',
    cycle: 'primaire',
    level: 'CE1',
  })
})

test('buildStudentsCsv : en-tête et lignes au format import', async () => {
  const csv = await buildStudentsCsv(admin, A)
  const lines = csv.trim().split(/\r?\n/)

  expect(lines[0]).toBe('last_name;first_name;birth_date;cycle;level;email')
  expect(lines.length).toBe(3) // en-tête + 2 élèves (tri par nom)
  expect(lines[1]).toBe('Benali;Lina;2015-03-10;primaire;CM1;')
  expect(lines[2]).toBe('Idrissi;Adam;;primaire;CE1;')
})

test('export → import : round-trip compatible', async () => {
  const csv = await buildStudentsCsv(admin, A)
  const result = parseStudentsCsv(csv)

  expect(result.ok).toBe(true)
  if (result.ok) {
    expect(result.rows.length).toBe(2)
    expect(result.rows.every((row) => row.ok)).toBe(true)
  }
})

test('échappement CSV : guillemets et point-virgule', async () => {
  const C = await createSchool(`Ecole esc ${crypto.randomUUID()}`)
  await addMember(C, dir.id, 'direction')
  await createStudent(dir.id, C, {
    firstName: 'Jean-Baptiste "JJ"',
    lastName: 'Mohamed; Ali',
    cycle: 'primaire',
    level: 'CE1',
  })

  const csv = await buildStudentsCsv(admin, C)
  const lines = csv.trim().split(/\r?\n/)
  // Le nom contient `;` et des guillemets → champ entre guillemets, `"` doublé.
  expect(lines[1]).toContain('"Mohamed; Ali"')
  expect(lines[1]).toContain('"Jean-Baptiste ""JJ"""')

  // Le round-trip relit correctement les champs échappés.
  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (result.ok) {
    const row = result.rows[0]
    expect(row.ok && row.data.lastName).toBe('Mohamed; Ali')
    expect(row.ok && row.data.firstName).toBe('Jean-Baptiste "JJ"')
  }
})

describe('export comptable (journal des paiements et factures)', () => {
  const HEADER =
    'receipt_no;paid_on;student_last_name;student_first_name;invoice_label;amount;method;reference;status;voided_on;void_reason'

  let C: string
  let dirC: { id: string; client: SupabaseClient }
  let comptC: { id: string; client: SupabaseClient }
  let secC: { id: string; client: SupabaseClient }
  let dirD: { id: string; client: SupabaseClient }
  let payment4: string
  let invoice1: string
  let invoice2: string
  let invoice3: string

  beforeAll(async () => {
    C = await createSchool(`Ecole compta ${crypto.randomUUID()}`)
    const D = await createSchool(`Ecole compta D ${crypto.randomUUID()}`)
    dirC = await createUser(`dir-c-${crypto.randomUUID()}@test.ma`)
    comptC = await createUser(`comp-c-${crypto.randomUUID()}@test.ma`)
    secC = await createUser(`sec-c-${crypto.randomUUID()}@test.ma`)
    dirD = await createUser(`dir-d-${crypto.randomUUID()}@test.ma`)

    await addMember(C, dirC.id, 'direction')
    await addMember(C, comptC.id, 'comptable')
    await addMember(C, secC.id, 'secretariat')
    await addMember(D, dirD.id, 'direction')

    const student1 = (
      await createStudent(dirC.id, C, {
        firstName: 'Lina',
        lastName: 'Benali; "L"',
        cycle: 'primaire',
        level: 'CE1',
      })
    ).studentId
    const student2 = (
      await createStudent(dirC.id, C, {
        firstName: 'Adam',
        lastName: 'Idrissi',
        cycle: 'primaire',
        level: 'CE1',
      })
    ).studentId
    const studentD = (
      await createStudent(dirD.id, D, {
        firstName: 'Sara',
        lastName: 'AutreEcole',
        cycle: 'primaire',
        level: 'CE1',
      })
    ).studentId

    invoice1 = (
      await createInvoice(comptC.id, C, {
        studentId: student1,
        label: 'Mensualité; octobre "A"',
        amount: '1000.00',
      })
    ).invoiceId
    invoice2 = (
      await createInvoice(comptC.id, C, {
        studentId: student2,
        label: 'Frais de dossier',
        amount: '300.00',
      })
    ).invoiceId
    invoice3 = (
      await createInvoice(comptC.id, C, {
        studentId: student2,
        label: 'Sortie scolaire',
        amount: '150.00',
        dueDate: '2026-11-15',
      })
    ).invoiceId
    const invoiceD = (
      await createInvoice(dirD.id, D, {
        studentId: studentD,
        label: 'Frais école D',
        amount: '100.00',
      })
    ).invoiceId

    await recordPayment(comptC.id, C, {
      invoiceId: invoice1,
      amount: '500.00',
      method: 'cash',
      reference: 'Recette 1',
      paidOn: '2026-10-01',
    })
    await recordPayment(comptC.id, C, {
      invoiceId: invoice1,
      amount: '300.00',
      method: 'check',
      reference: 'CHQ; 123 "banque"',
      paidOn: '2026-10-03',
    })
    await recordPayment(comptC.id, C, {
      invoiceId: invoice2,
      amount: '300.00',
      method: 'transfer',
      paidOn: '2026-10-02',
    })
    payment4 = (
      await recordPayment(dirC.id, C, {
        invoiceId: invoice2,
        amount: '50.00',
        method: 'cash',
        paidOn: '2026-10-05',
      })
    ).paymentId
    await voidPayment(
      dirC.id,
      C,
      payment4,
      'Erreur "de" saisie; doublon',
    )

    await recordPayment(dirD.id, D, {
      invoiceId: invoiceD,
      amount: '100.00',
      method: 'cash',
      paidOn: '2026-10-02',
    })
  })

  test('en-tête, lignes triées par date puis reçu, annulés conservés et échappement CSV', async () => {
    const csv = await buildPaymentsCsv(comptC.client, C)
    const lines = csv.split('\r\n')

    expect(lines[0]).toBe(HEADER)
    expect(lines).toHaveLength(6) // en-tête + 4 paiements + ligne vide finale
    expect(lines[5]).toBe('')

    expect(lines[1]).toBe(
      'RC-2026-00001;2026-10-01;"Benali; ""L""";Lina;"Mensualité; octobre ""A""";500.00;cash;Recette 1;valid;;',
    )
    expect(lines[2]).toBe(
      'RC-2026-00003;2026-10-02;Idrissi;Adam;Frais de dossier;300.00;transfer;;valid;;',
    )
    expect(lines[3]).toBe(
      'RC-2026-00002;2026-10-03;"Benali; ""L""";Lina;"Mensualité; octobre ""A""";300.00;check;"CHQ; 123 ""banque""";valid;;',
    )

    // Le paiement annulé reste au journal, marqué `voided` avec date et motif.
    const { data: voided } = await admin
      .from('payments')
      .select('voided_at')
      .eq('id', payment4)
      .single()
    const voidedOn = ((voided?.voided_at as string) ?? '').slice(0, 10)
    expect(voidedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(lines[4]).toBe(
      `RC-2026-00004;2026-10-05;Idrissi;Adam;Frais de dossier;50.00;cash;;voided;${voidedOn};"Erreur ""de"" saisie; doublon"`,
    )

    // Aucune fuite de l'autre école (paiement du 2026-10-02 inclus dans la
    // période, mais l'école D n'apparaît pas : 4 lignes seulement).
    expect(csv).not.toContain('AutreEcole')
    expect(csv).not.toContain('Frais école D')
    expect(csv).not.toContain('100.00')
  })

  test('la direction lit le même export ; le secrétariat est filtré par RLS', async () => {
    const byDir = await buildPaymentsCsv(dirC.client, C)
    const byCompt = await buildPaymentsCsv(comptC.client, C)
    expect(byDir).toBe(byCompt)

    // Défense en profondeur : même appelé, le client secrétariat ne voit
    // aucun paiement (policies RLS direction/comptable).
    const bySec = await buildPaymentsCsv(secC.client, C)
    expect(bySec).toBe(`${HEADER}\r\n`)
  })

  test('garde d’accès : direction/comptable uniquement, autre école refusée', async () => {
    await expect(
      assertActiveSchoolStaff(comptC.id, C, ['direction', 'comptable']),
    ).resolves.toBeUndefined()
    await expect(
      assertActiveSchoolStaff(dirC.id, C, ['direction', 'comptable']),
    ).resolves.toBeUndefined()
    await expect(
      assertActiveSchoolStaff(secC.id, C, ['direction', 'comptable']),
    ).rejects.toThrow('forbidden')
    await expect(
      assertActiveSchoolStaff(dirD.id, C, ['direction', 'comptable']),
    ).rejects.toThrow('forbidden')
  })

  test('période : bornes inclusives sur paid_on, école sans paiement, dates invalides', async () => {
    const october = await buildPaymentsCsv(dirC.client, C, {
      from: '2026-10-02',
      to: '2026-10-03',
    })
    const octoberLines = october.split('\r\n')
    expect(octoberLines).toHaveLength(4) // en-tête + 2 + ligne vide
    expect(octoberLines[1]).toContain(';2026-10-02;')
    expect(octoberLines[2]).toContain(';2026-10-03;')

    const fromOnly = (
      await buildPaymentsCsv(dirC.client, C, { from: '2026-10-04' })
    )
      .split('\r\n')
      .filter(Boolean)
    expect(fromOnly).toHaveLength(2) // en-tête + annulé du 05
    expect(fromOnly[1]).toContain(';2026-10-05;')

    const toOnly = (
      await buildPaymentsCsv(dirC.client, C, { to: '2026-10-01' })
    )
      .split('\r\n')
      .filter(Boolean)
    expect(toOnly).toHaveLength(2)
    expect(toOnly[1]).toContain(';2026-10-01;')

    const blank = await buildPaymentsCsv(dirC.client, C, {
      from: '  ',
      to: null,
    })
    expect(blank).toBe(await buildPaymentsCsv(dirC.client, C))

    const emptySchool = await createSchool(`Ecole vide ${crypto.randomUUID()}`)
    expect(await buildPaymentsCsv(admin, emptySchool)).toBe(`${HEADER}\r\n`)

    expect(parseAccountingDate(' 2026-10-01 ')).toBe('2026-10-01')
    expect(parseAccountingDate('')).toBeNull()
    expect(parseAccountingDate(null)).toBeNull()
    expect(() => parseAccountingDate('2026-02-30')).toThrow('invalid')
    expect(() => parseAccountingDate('2026-10-1')).toThrow('invalid')
    expect(() => parseAccountingDate('01/10/2026')).toThrow('invalid')

    await expect(
      buildPaymentsCsv(dirC.client, C, {
        from: '2026-10-05',
        to: '2026-10-01',
      }),
    ).rejects.toThrow('invalid')
  })

  test('factures : payé hors annulés, reste dû exact, tri par élève puis échéance, échappement', async () => {
    const csv = await buildInvoicesCsv(comptC.client, C)
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe(
      'student_last_name;student_first_name;label;amount;paid;remaining;due_date;status;invoiced_on',
    )
    expect(lines).toHaveLength(5) // en-tête + 3 factures + ligne vide finale

    const { data: created } = await admin
      .from('invoices')
      .select('id, created_at')
      .in('id', [invoice1, invoice2, invoice3])
    const invoicedOn = new Map(
      (created ?? []).map((row) => [
        row.id as string,
        (row.created_at as string).slice(0, 10),
      ]),
    )

    // Facture 1 : 1000 facturé, 500 + 300 valides payés → reste 200 (partielle).
    expect(lines[1]).toBe(
      `"Benali; ""L""";Lina;"Mensualité; octobre ""A""";1000.00;800.00;200.00;;partial;${invoicedOn.get(invoice1)}`,
    )
    // Facture 3 : 150 facturé, échéance 2026-11-15, aucun paiement → impayée.
    expect(lines[2]).toBe(
      `Idrissi;Adam;Sortie scolaire;150.00;0.00;150.00;2026-11-15;unpaid;${invoicedOn.get(invoice3)}`,
    )
    // Facture 2 : 300 facturé, 300 valide + 50 annulé → payée (annulé exclu).
    expect(lines[3]).toBe(
      `Idrissi;Adam;Frais de dossier;300.00;300.00;0.00;;paid;${invoicedOn.get(invoice2)}`,
    )
    expect(lines[4]).toBe('')

    // Aucune fuite de l'autre école.
    expect(csv).not.toContain('Frais école D')
    expect(csv).not.toContain('AutreEcole')
  })

  test('factures : filtre impayés uniquement, direction = comptable, filtre invalide refusé', async () => {
    const outstanding = await buildInvoicesCsv(comptC.client, C, {
      only: 'outstanding',
    })
    const lines = outstanding.split('\r\n')
    expect(lines).toHaveLength(4) // en-tête + 2 impayées/partielles + vide
    expect(lines[1]).toContain('"Benali; ""L"""')
    expect(lines[1]).toContain(';200.00;;partial;')
    expect(lines[2]).toContain(
      'Idrissi;Adam;Sortie scolaire;150.00;0.00;150.00;2026-11-15;unpaid;',
    )
    expect(outstanding).not.toContain('Frais de dossier')

    // `all`, vide ou blanc = toutes les factures ; direction = comptable.
    for (const only of ['all', '', '  ', null, undefined] as const) {
      expect(await buildInvoicesCsv(comptC.client, C, { only })).toBe(
        await buildInvoicesCsv(dirC.client, C),
      )
    }
    expect(normalizeInvoiceExportFilter('outstanding')).toBe('outstanding')
    expect(normalizeInvoiceExportFilter(' all ')).toBe('all')
    expect(normalizeInvoiceExportFilter('')).toBe('all')
    expect(() => normalizeInvoiceExportFilter('bogus')).toThrow('invalid')
    await expect(
      buildInvoicesCsv(dirC.client, C, { only: 'bogus' }),
    ).rejects.toThrow('invalid')

    const emptySchool = await createSchool(`Ecole vide F ${crypto.randomUUID()}`)
    expect(await buildInvoicesCsv(admin, emptySchool)).toBe(
      'student_last_name;student_first_name;label;amount;paid;remaining;due_date;status;invoiced_on\r\n',
    )
  })
})