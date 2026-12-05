import type { CalendarProvider } from './contracts'
import type { Plan } from '../domain/models'
import { activityInstants } from '../domain/planning.ts'

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string
            scope: string
            callback: (response: { access_token?: string; error?: string }) => void
          }) => { requestAccessToken: (options?: { prompt?: string }) => void }
        }
      }
    }
  }
}

export class GoogleCalendarProvider implements CalendarProvider {
  private readonly clientId: string

  constructor(clientId: string) {
    this.clientId = clientId
  }

  async syncPlan(plan: Plan) {
    if (!this.clientId) throw new Error('Google Calendar authorization is not configured.')
    await loadGoogleIdentityServices()
    const token = await requestAccessToken(this.clientId)
    let createdEventCount = 0
    let updatedEventCount = 0
    const eventIds: Record<string, string> = {}

    for (const activity of plan.scheduledActivities) {
      const instants = activityInstants(activity)
      if (!instants) continue
      const eventId = plan.calendarEvents[activity.id]?.eventId
      const requestEventId = eventId ?? deterministicEventId(plan.id, activity.id)
      const body = {
        id: requestEventId,
        summary: activity.name,
        location: activity.location,
        description: `Created from Near Me for ${plan.name}. Near Me activity details.`,
        start: { dateTime: new Date(instants.start).toISOString(), timeZone: activity.timeZone },
        end: { dateTime: new Date(instants.end).toISOString(), timeZone: activity.timeZone },
        extendedProperties: {
          private: { nearMePlanId: plan.id, nearMeActivityId: activity.id },
        },
      }
      let response = await fetch(
        eventId
          ? calendarEventUrl(eventId)
          : 'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        {
          method: eventId ? 'PUT' : 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        },
      )
      if (!eventId && response.status === 409) {
        const existingResponse = await fetch(calendarEventUrl(requestEventId), {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!existingResponse.ok) {
          throw new Error(`Google Calendar could not reconcile ${activity.name}'s existing event.`)
        }
        const existing = await existingResponse.json() as {
          id?: string
          extendedProperties?: { private?: Record<string, string> }
        }
        if (existing.id !== requestEventId ||
          existing.extendedProperties?.private?.nearMePlanId !== plan.id ||
          existing.extendedProperties.private.nearMeActivityId !== activity.id) {
          throw new Error(`Google Calendar found an event ID conflict for ${activity.name}.`)
        }
        response = await fetch(calendarEventUrl(requestEventId), {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        })
      }
      if (!response.ok) {
        throw new Error(`Google Calendar could not save ${activity.name}.`)
      }
      const saved = await response.json() as { id?: string }
      if (!saved.id) throw new Error(`Google Calendar did not return an event ID for ${activity.name}.`)
      eventIds[activity.id] = saved.id
      if (eventId) updatedEventCount += 1
      else createdEventCount += 1
    }

    return { createdEventCount, updatedEventCount, eventIds }
  }

  async deleteEvent(eventId: string) {
    if (!this.clientId) throw new Error('Google Calendar authorization is not configured.')
    await loadGoogleIdentityServices()
    const token = await requestAccessToken(this.clientId)
    const response = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      },
    )
    if (!response.ok && response.status !== 404) throw new Error('Google Calendar could not confirm deletion.')
  }
}

export class DemoCalendarProvider implements CalendarProvider {
  async syncPlan(): Promise<{ createdEventCount: number; updatedEventCount: number; eventIds: Record<string, string> }> {
    return { createdEventCount: 0, updatedEventCount: 0, eventIds: {} }
  }
}

function deterministicEventId(planId: string, activityId: string) {
  const bytes = new TextEncoder().encode(`${planId}:${activityId}`)
  return `nearme${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

function calendarEventUrl(eventId: string) {
  return `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`
}

async function loadGoogleIdentityServices() {
  if (window.google?.accounts?.oauth2) return
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-identity-services]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Google authorization could not be loaded.')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.dataset.googleIdentityServices = 'true'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Google authorization could not be loaded.'))
    document.head.appendChild(script)
  })
}

async function requestAccessToken(clientId: string) {
  const oauth = window.google?.accounts?.oauth2
  if (!oauth) throw new Error('Google authorization is unavailable.')
  return await new Promise<string>((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/calendar.events',
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error('Google Calendar authorization was not completed.'))
          return
        }
        resolve(response.access_token)
      },
    })
    client.requestAccessToken({ prompt: '' })
  })
}
