import { APP_TABS, type AppState, type AppTab } from '../domain/models.ts'

import { isDateKey, isIanaTimeZone } from '../domain/planning.ts'
import { clock, coordinates, dateTime, inRange, isRecord, nonempty, oneOf, optional, textValue,
  validAges, validCounts, validOffer, whole } from '../domain/validation.ts'

export const APP_STATE_STORAGE_KEY = 'near-me.app-state'
export const APP_STATE_SCHEMA_VERSION = 3

export type AppStateLoadResult =
  | { status: 'ready'; state: AppState }
  | {
      status: 'error'
      kind: 'unavailable' | 'corrupt' | 'unsupported' | 'migration'
      message: string
    }

export type AppStateSaveResult =
  | { success: true }
  | { success: false; message: string }

export type AppStateValidationResult =
  | { status: 'ready'; state: AppState; migrated: boolean }
  | Extract<AppStateLoadResult, { status: 'error' }>

export function createInitialAppState(): AppState {
  return {
    schemaVersion: APP_STATE_SCHEMA_VERSION,
    selectedTab: 'Explore',
    selectedPlanId: null,
    selectedCalendarDate: null,
    displayCurrency: 'USD',
    timeFormat: 'device',
    calendarAuthorizationState: 'unauthorized',
    calendarTombstones: [],
    demoMode: false,
    measurementSystem: 'us',
    savedSearches: [],
    savedActivities: [],
    lists: [],
    plans: [],
  }
}

export function loadAppState(): AppStateLoadResult {
  let serialized: string | null

  try {
    serialized = window.localStorage.getItem(APP_STATE_STORAGE_KEY)
  } catch (error) {
    if (error instanceof DOMException) {
      return {
        status: 'error',
        kind: 'unavailable',
        message: 'Browser storage is unavailable. Changes will stay in memory for now.',
      }
    }
    throw error
  }

  if (serialized === null) {
    return { status: 'ready', state: createInitialAppState() }
  }

  let value: unknown
  try {
    value = JSON.parse(serialized)
  } catch (error) {
    if (error instanceof SyntaxError) {
      return {
        status: 'error',
        kind: 'corrupt',
        message: 'Saved data could not be read. Existing browser data has not been overwritten.',
      }
    }
    throw error
  }

  const validation = validateAppStateValue(value)
  if (validation.status === 'error') {
    return validation
  }

  if (validation.migrated) {
    try {
      window.localStorage.setItem(APP_STATE_STORAGE_KEY, JSON.stringify(validation.state))
    } catch (error) {
      if (error instanceof DOMException) {
        return {
          status: 'error',
          kind: 'migration',
          message: 'Saved data could not be migrated. The original data remains unchanged; export or reset it to continue.',
        }
      }
      throw error
    }
  }

  return { status: 'ready', state: validation.state }
}

export function saveAppState(state: AppState): AppStateSaveResult {
  if (!isAppState(state)) {
    return {
      success: false,
      message: 'App data did not pass validation and was not saved.',
    }
  }

  try {
    window.localStorage.setItem(APP_STATE_STORAGE_KEY, JSON.stringify(state))
    return { success: true }
  } catch (error) {
    if (error instanceof DOMException) {
      return {
        success: false,
        message: 'Browser storage could not save this change. The app remains usable for this session.',
      }
    }
    throw error
  }
}

export function validateAppStateValue(value: unknown): AppStateValidationResult {
  if (!isRecord(value) || typeof value.schemaVersion !== 'number') {
    return {
      status: 'error',
      kind: 'corrupt',
      message: 'Saved data has an invalid format. Existing browser data has not been overwritten.',
    }
  }

  if (value.schemaVersion > APP_STATE_SCHEMA_VERSION || value.schemaVersion < 1) {
    return {
      status: 'error',
      kind: 'unsupported',
      message: 'This saved-data version is not supported yet. Existing browser data has not been overwritten.',
    }
  }

  let migrated: Record<string, unknown> = value
  if (migrated.schemaVersion === 1) {
    migrated = {
      ...migrated,
      schemaVersion: 2,
      measurementSystem: migrated.measurementSystem === undefined ? 'us' : migrated.measurementSystem,
    }
  }
  if (migrated.schemaVersion === 2) {
    const legacySelectedDays = isStringArray(migrated.selectedTripDays) ? migrated.selectedTripDays : []
    const legacyTravelMode = oneOf(migrated.selectedTravelMode, ['driving', 'walking', 'bicycling', 'transit'])
      ? migrated.selectedTravelMode
      : 'driving'
    const migratePlanning = (planning: unknown, applyLegacyPreferences: boolean) => {
      if (!isRecord(planning) || !Array.isArray(planning.plans)) return planning
      return {
        ...planning,
        plans: planning.plans.map((plan, index) => {
          if (!isRecord(plan) || 'tripPreferences' in plan) return plan
          const isSelected = plan.id === planning.selectedPlanId ||
            (planning.selectedPlanId === null && index === 0)
          return {
            ...plan,
            tripPreferences: applyLegacyPreferences && isSelected
              ? { selectedDays: legacySelectedDays, travelMode: legacyTravelMode }
              : { selectedDays: [], travelMode: 'driving' },
          }
        }),
      }
    }
    const migratedPlanning = migratePlanning(migrated, migrated.demoMode !== true)
    const migratedDemoPlanning = migrated.demoPlanning === undefined
      ? undefined
      : migratePlanning(migrated.demoPlanning, migrated.demoMode === true)
    migrated = {
      ...migrated,
      schemaVersion: APP_STATE_SCHEMA_VERSION,
      plans: isRecord(migratedPlanning) ? migratedPlanning.plans : migrated.plans,
      demoPlanning: migratedDemoPlanning,
      calendarTombstones: [],
    }
    delete migrated.selectedTripDays
    delete migrated.selectedTravelMode
  }

  if (migrated.schemaVersion !== APP_STATE_SCHEMA_VERSION) {
    return {
      status: 'error',
      kind: 'unsupported',
      message: 'This saved-data version is not supported yet. Existing browser data has not been overwritten.',
    }
  }

  if (!isAppState(migrated)) {
    return {
      status: 'error',
      kind: 'corrupt',
      message: 'Saved data does not match the app format. Existing browser data has not been overwritten.',
    }
  }

  return {
    status: 'ready',
    state: migrated,
    migrated: value.schemaVersion !== APP_STATE_SCHEMA_VERSION,
  }
}

function isAppState(value: unknown): value is AppState {
  return (
    isRecord(value) &&
    value.schemaVersion === APP_STATE_SCHEMA_VERSION &&
    isAppTab(value.selectedTab) &&
    isNullableString(value.selectedPlanId) &&
    (value.selectedCalendarDate === null || isDateKey(value.selectedCalendarDate)) &&
    isCurrencyCode(value.displayCurrency) &&
    ['device', '12-hour', '24-hour'].includes(String(value.timeFormat)) &&
    ['unauthorized', 'authorized'].includes(String(value.calendarAuthorizationState)) &&
    Array.isArray(value.calendarTombstones) && value.calendarTombstones.every(validCalendarTombstone) &&
    typeof value.demoMode === 'boolean' &&
    (value.measurementSystem === 'us' || value.measurementSystem === 'metric') &&
    isRecordArray(value.savedSearches) &&
    isRecordArray(value.savedActivities) &&
    isRecordArray(value.lists) &&
    optional(value.calendarView, (view) => oneOf(view, ['seven', 'week', 'month'])) &&
    validPlanning(value) &&
    optional(value.demoPlanning, (demo) => isRecord(demo) && validPlanning(demo))
  )
}

function isAppTab(value: unknown): value is AppTab {
  return typeof value === 'string' && APP_TABS.some((tab) => tab === value)
}

function isRecordArray(value: unknown): boolean {
  return Array.isArray(value) && value.every(isRecord)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

function isCurrencyCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value)
}

function validPlanning(value: Record<string, unknown>) {
  return isNullableString(value.selectedPlanId) &&
    (value.selectedCalendarDate === null || isDateKey(value.selectedCalendarDate)) &&
    Array.isArray(value.plans) && value.plans.every(validPlan)
}

function validPlan(value: unknown) {
  return isRecord(value) && nonempty(value.id) && nonempty(value.name) && value.name.length <= 40 &&
    isRecord(value.dateRange) && isDateKey(value.dateRange.startDate) && whole(value.dateRange.lengthDays, 1, 30) &&
    isRecord(value.tripPreferences) && isStringArray(value.tripPreferences.selectedDays) &&
    value.tripPreferences.selectedDays.every(isDateKey) &&
    oneOf(value.tripPreferences.travelMode, ['driving', 'walking', 'bicycling', 'transit']) &&
    oneOf(value.weatherProfile, ['any', 'sunny-outdoor', 'rainy-indoor']) && validCounts(value.travelerCounts) &&
    optional(value.tripBudgetUsd, (budget) => inRange(budget, 0, 100_000)) &&
    oneOf(value.budgetWarningState, ['none', 'over-budget', 'incomplete', 'over-budget-incomplete']) &&
    isRecord(value.routeOrderByDate) && Object.entries(value.routeOrderByDate)
      .every(([date, ids]) => isDateKey(date) && isStringArray(ids)) &&
    isRecord(value.calendarEvents) && Object.values(value.calendarEvents).every((event) =>
      isRecord(event) && nonempty(event.eventId) &&
      oneOf(event.syncStatus, ['current', 'decision-required', 'kept-outside-plan', 'deletion-failed'])) &&
    Array.isArray(value.scheduledActivities) && value.scheduledActivities.every(validActivity)
}

function validCalendarTombstone(value: unknown) {
  return isRecord(value) && nonempty(value.id) && nonempty(value.planName) &&
    nonempty(value.activityName) && nonempty(value.eventId) &&
    oneOf(value.syncStatus, ['decision-required', 'deletion-failed'])
}

function validHours(value: unknown) {
  return isRecord(value) && Object.values(value).every((intervals) => Array.isArray(intervals) &&
    intervals.every((interval) => isRecord(interval) && clock(interval.opensAt) &&
      (clock(interval.closesAt) || interval.closesAt === '24:00')))
}

function validActivity(value: unknown) {
  return isRecord(value) && nonempty(value.id) && nonempty(value.name) && value.name.length <= 80 &&
    nonempty(value.location) && optional(value.coordinates, coordinates) &&
    isDateKey(value.date) && clock(value.startTime) && textValue(value.timeZone) && isIanaTimeZone(value.timeZone) &&
    optional(value.timeOccurrence, (occurrence) => whole(occurrence, 0, 1)) &&
    whole(value.durationMinutes, 15, 1440) && value.durationMinutes % 15 === 0 &&
    oneOf(value.setting, ['indoor', 'outdoor', 'flexible']) &&
    validCounts(value.ticketCounts) && optional(value.ticketAges, validAges) &&
    optional(value.userCostEstimateUsd, (cost) => inRange(cost, 0, Number.MAX_SAFE_INTEGER)) &&
    optional(value.savedActivityId, nonempty) && optional(value.providerPlaceId, nonempty) &&
    optional(value.availableOffers, (offers) => Array.isArray(offers) && offers.every(validOffer)) &&
    optional(value.unmatchedQuoteIds, isStringArray) &&
    Array.isArray(value.selectedOfferSnapshots) && value.selectedOfferSnapshots.every((offer) =>
      validOffer(offer) && 'snapshotTakenAt' in offer && dateTime(offer.snapshotTakenAt)) &&
    optional(value.openingHoursByDate, validHours) && optional(value.regularOpeningHours, validHours) &&
    optional(value.openingHoursStatusByDate, (statuses) => isRecord(statuses) &&
      Object.values(statuses).every((status) => oneOf(status, ['variable', 'unknown']))) &&
    optional(value.reservationUrl, textValue) && optional(value.reservationRequirement, textValue)
}
