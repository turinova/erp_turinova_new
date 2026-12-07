import { z } from 'zod'

import { ABSENCE_TYPES } from '@/lib/jelenlet/types'
import { normalizeTime } from '@/lib/jelenlet/hours'

const timeField = z
  .string()
  .optional()
  .nullable()
  .transform((v) => normalizeTime(v ?? null))

const pinCodeField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => {
    const t = (v ?? '').trim()
    return t === '' ? null : t
  })
  .refine((v) => v === null || /^\d{4}$/.test(v), {
    message: 'A PIN pontosan 4 számjegy legyen.'
  })

const rfidCardField = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => {
    const t = (v ?? '').trim().toUpperCase()
    return t === '' ? null : t
  })
  .refine((v) => v === null || (v.length >= 4 && v.length <= 64), {
    message: 'Az RFID azonosító 4–64 karakter legyen.'
  })

export const employeeFormSchema = z.object({
  name: z.string().trim().min(1, 'Add meg a nevet.').max(120),
  code: z.string().trim().max(40).optional().default(''),
  employeeTypeId: z.string().uuid('Válassz dolgozó típust.'),
  active: z.boolean(),
  shiftStart: timeField,
  shiftEnd: timeField,
  lunchStart: timeField,
  lunchEnd: timeField,
  worksOnSaturday: z.boolean(),
  overtimeEnabled: z.boolean(),
  overtimeGraceMinutes: z.coerce.number().int().min(0).max(240),
  overtimeDailyCapMinutes: z.coerce.number().int().min(0).max(720),
  overtimeRoundingMinutes: z.coerce.number().int().min(1).max(120).default(15),
  overtimeRoundingMode: z.enum(['floor', 'nearest', 'ceil']).default('floor'),
  earlyOvertimeEnabled: z.boolean().default(false),
  earlyOvertimeTriggerTime: timeField,
  earlyOvertimePayUntilTime: timeField,
  earlyOvertimeMaxMinutes: z.coerce.number().int().min(0).max(480).default(30),
  earlyOvertimeGraceMinutes: z.coerce.number().int().min(0).max(240).default(0),
  pinCode: pinCodeField,
  rfidCardId: rfidCardField,
  notes: z.string().trim().max(2000).optional().nullable()
})

export type EmployeeFormInput = z.input<typeof employeeFormSchema>
export type EmployeeFormValues = z.output<typeof employeeFormSchema>

export const absenceFormSchema = z
  .object({
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Érvénytelen dátum.'),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Érvénytelen dátum.'),
    absenceType: z.enum(ABSENCE_TYPES),
    note: z.string().trim().max(500).optional().nullable()
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'A vége nem lehet korábbi, mint a kezdet.',
    path: ['endDate']
  })

export type AbsenceFormInput = z.input<typeof absenceFormSchema>
export type AbsenceFormValues = z.output<typeof absenceFormSchema>

export const dayModeSchema = z.enum([
  'work',
  'vacation',
  'sick',
  'clear'
])

export const attendanceDayFormSchema = z
  .object({
    employeeId: z.string().uuid(),
    workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    mode: dayModeSchema,
    /** Szabadság/beteg mellett aznap rögzített érkezés–távozás is marad. */
    alsoWorked: z.boolean().optional(),
    arrivalTime: timeField,
    departureTime: timeField,
    lunchStart: timeField,
    lunchEnd: timeField,
    note: z.string().trim().max(500).optional().nullable()
  })
  .superRefine((d, ctx) => {
    const needsTimes =
      d.mode === 'work' ||
      ((d.mode === 'vacation' || d.mode === 'sick') && d.alsoWorked)
    if (!needsTimes) return
    if (!d.arrivalTime && !d.departureTime) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Add meg legalább az érkezést vagy a távozást.',
        path: ['arrivalTime']
      })
    }
    if (
      d.arrivalTime &&
      d.departureTime &&
      d.departureTime <= d.arrivalTime
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A távozás legyen későbbi, mint az érkezés.',
        path: ['departureTime']
      })
    }
  })

export type AttendanceDayFormInput = z.input<typeof attendanceDayFormSchema>
export type AttendanceDayFormValues = z.output<typeof attendanceDayFormSchema>
