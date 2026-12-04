import type { Plan } from './models'
import { activityInstants } from './planning.ts'

export function escapeIcsText(value: string) {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

export function formatIcsUtc(instant: number) {
  return new Date(instant).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
}

export function createIcs(plan: Plan) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Near Me//Trip Planner//EN',
    'CALSCALE:GREGORIAN',
  ]
  const unresolved: string[] = []

  for (const activity of plan.scheduledActivities) {
    const instants = activityInstants(activity)
    if (!instants) {
      unresolved.push(activity.name)
      continue
    }
    const uid = `near-me-${plan.id}-${activity.id}@near-me.local`
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(uid)}`,
      `DTSTAMP:${formatIcsUtc(Date.now())}`,
      `DTSTART;TZID=${escapeIcsText(activity.timeZone)}:${formatIcsLocal(activityInstants(activity)!.start, activity.timeZone)}`,
      `DTEND;TZID=${escapeIcsText(activity.timeZone)}:${formatIcsLocal(activityInstants(activity)!.end, activity.timeZone)}`,
      `SUMMARY:${escapeIcsText(activity.name)}`,
      `LOCATION:${escapeIcsText(activity.location)}`,
      `DESCRIPTION:${escapeIcsText(`Created from Near Me for ${plan.name}. ${activity.location}`)}`,
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  return { content: lines.join('\r\n') + '\r\n', unresolved }
}

function formatIcsLocal(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}${value('month')}${value('day')}T${value('hour')}${value('minute')}${value('second')} `
    .trim()
}
