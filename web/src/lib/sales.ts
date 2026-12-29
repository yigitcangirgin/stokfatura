import { t } from '../language'
import { shortDate } from './format'

export type Step = 'day' | 'week' | 'month'

export interface SalesDay {
  key: string
  net: number
  invoiceCount: number
}

export interface Period {
  /** First day of the period, yyyy-MM-dd. */
  start: string
  net: number
  invoiceCount: number
}

/** Dates are plain days here, so they are counted in UTC, where every day has 24 hours. */
const parse = (day: string) => new Date(`${day}T00:00:00Z`)
const format = (day: Date) => day.toISOString().slice(0, 10)

export function addDays(day: string, count: number) {
  const date = parse(day)
  date.setUTCDate(date.getUTCDate() + count)
  return format(date)
}

export const daysBetween = (from: string, to: string) => Math.round((parse(to).getTime() - parse(from).getTime()) / 86_400_000)

const turkishDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' })

/** Everything is dated in Turkish time, wherever the browser is. */
export const dayOf = (time: number | Date) => turkishDay.format(time)
export const today = () => dayOf(new Date())

/** "5 Eki", "5 Eki haftası" or "Eki 2026"; in English "5 Oct", "Week of 5 Oct" or "Oct 2026". */
export function periodName(start: string, step: Step) {
  if (step === 'month') return `${shortDate(start, true)} ${start.slice(0, 4)}`
  const day = shortDate(start)
  return step === 'week' ? t(`${day} haftası`, `Week of ${day}`) : day
}

/** The first day of the week (Monday) or month that `day` is in. */
export function periodStart(day: string, step: Step) {
  if (step === 'day') return day
  if (step === 'month') return `${day.slice(0, 7)}-01`
  return addDays(day, -((parse(day).getUTCDay() + 6) % 7))
}

function next(start: string, step: Step) {
  if (step === 'day') return addDays(start, 1)
  if (step === 'week') return addDays(start, 7)
  return periodStart(addDays(start, 31), 'month')
}

/** Adds days up into periods from `from` to `to`. Periods without a sale are kept, because a gap says something. */
export function salesByPeriod(days: SalesDay[], from: string, to: string, step: Step): Period[] {
  const periods = new Map<string, Period>()
  for (let start = periodStart(from, step); start <= to; start = next(start, step)) {
    periods.set(start, { start, net: 0, invoiceCount: 0 })
  }
  for (const day of days) {
    const period = periods.get(periodStart(day.key, step))
    if (!period) continue
    period.net = Math.round((period.net + day.net) * 100) / 100
    period.invoiceCount += day.invoiceCount
  }
  return [...periods.values()]
}
