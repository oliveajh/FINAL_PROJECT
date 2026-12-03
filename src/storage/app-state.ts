import { APP_TABS, type AppState, type AppTab } from '../domain/models'

export const APP_STATE_STORAGE_KEY = 'near-me.app-state'
export const APP_STATE_SCHEMA_VERSION = 1

export type AppStateLoadResult =
  | { status: 'ready'; state: AppState }
  | {
      status: 'error'
      kind: 'unavailable' | 'corrupt' | 'unsupported'
      message: string
    }

export type AppStateSaveResult =
  | { success: true }
  | { success: false; message: string }

export function createInitialAppState(): AppState {
  return {
    schemaVersion: APP_STATE_SCHEMA_VERSION,
    selectedTab: 'Explore',
    selectedPlanId: null,
    selectedCalendarDate: null,
    selectedTripDays: [],
    selectedTravelMode: 'driving',
    displayCurrency: 'USD',
    timeFormat: 'device',
    calendarAuthorizationState: 'unauthorized',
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

  if (!isRecord(value) || typeof value.schemaVersion !== 'number') {
    return {
      status: 'error',
      kind: 'corrupt',
      message: 'Saved data has an invalid format. Existing browser data has not been overwritten.',
    }
  }

  if (value.schemaVersion !== APP_STATE_SCHEMA_VERSION) {
    return {
      status: 'error',
      kind: 'unsupported',
      message: 'This saved-data version is not supported yet. Existing browser data has not been overwritten.',
    }
  }

  if (!isAppState(value)) {
    return {
      status: 'error',
      kind: 'corrupt',
      message: 'Saved data does not match the app format. Existing browser data has not been overwritten.',
    }
  }

  return { status: 'ready', state: value }
}

export function saveAppState(state: AppState): AppStateSaveResult {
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

function isAppState(
  value: Record<string, unknown>,
): value is Record<string, unknown> & AppState {
  return (
    value.schemaVersion === APP_STATE_SCHEMA_VERSION &&
    isAppTab(value.selectedTab) &&
    isNullableString(value.selectedPlanId) &&
    isNullableString(value.selectedCalendarDate) &&
    isStringArray(value.selectedTripDays) &&
    ['driving', 'walking', 'bicycling', 'transit'].includes(String(value.selectedTravelMode)) &&
    isCurrencyCode(value.displayCurrency) &&
    ['device', '12-hour', '24-hour'].includes(String(value.timeFormat)) &&
    ['unauthorized', 'authorized'].includes(String(value.calendarAuthorizationState)) &&
    typeof value.demoMode === 'boolean' &&
    (value.measurementSystem === undefined ||
      value.measurementSystem === 'us' ||
      value.measurementSystem === 'metric') &&
    isRecordArray(value.savedSearches) &&
    isRecordArray(value.savedActivities) &&
    isRecordArray(value.lists) &&
    isRecordArray(value.plans)
  )
}

function isAppTab(value: unknown): value is AppTab {
  return typeof value === 'string' && APP_TABS.some((tab) => tab === value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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
