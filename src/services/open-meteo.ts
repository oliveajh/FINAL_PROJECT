import type { Coordinates, WeatherForecast } from '../domain/models'

const weatherCacheKey = 'near-me.weather-cache'
const weatherCacheVersion = 1
const cacheDurationMs = 6 * 60 * 60 * 1000

interface WeatherCache {
  schemaVersion: number
  key: string
  savedAt: number
  forecast: WeatherForecast
}

interface WeatherLoadResult {
  forecast: WeatherForecast
  fromCache: boolean
  cacheMessage?: string
}

interface OpenMeteoResponse {
  current?: {
    time?: string
    temperature_2m?: number
    precipitation?: number
    weather_code?: number
    wind_speed_10m?: number
  }
  daily?: {
    time?: string[]
    precipitation_probability_max?: number[]
    temperature_2m_max?: number[]
    wind_speed_10m_max?: number[]
    precipitation_sum?: number[]
  }
  hourly?: {
    time?: string[]
    precipitation_probability?: number[]
    temperature_2m?: number[]
    wind_speed_10m?: number[]
    precipitation?: number[]
  }
}

export async function loadWeatherForecast(
  coordinates: Coordinates,
  startDate: string,
  endDate: string,
): Promise<WeatherLoadResult> {
  const key = `${coordinates.latitude.toFixed(5)},${coordinates.longitude.toFixed(5)}:${startDate}:${endDate}:us`
  const cached = readCache()

  if (
    cached.value?.key === key &&
    Date.now() - cached.value.savedAt < cacheDurationMs
  ) {
    return {
      forecast: cached.value.forecast,
      fromCache: true,
      cacheMessage: cached.message,
    }
  }

  const parameters = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    start_date: startDate,
    end_date: endDate,
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timezone: 'auto',
    current: 'temperature_2m,precipitation,weather_code,wind_speed_10m',
    daily: 'precipitation_probability_max,temperature_2m_max,wind_speed_10m_max,precipitation_sum',
    hourly: 'precipitation_probability,temperature_2m,wind_speed_10m,precipitation',
  })
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${parameters}`)
  if (!response.ok) {
    throw new Error('The weather service could not load a forecast.')
  }

  const data: unknown = await response.json()
  if (!isOpenMeteoResponse(data)) {
    throw new Error('The weather service returned an unexpected forecast.')
  }

  const forecast = toWeatherForecast(data)
  let cacheMessage = cached.message
  if (cached.mayWrite) {
    try {
      const record: WeatherCache = {
        schemaVersion: weatherCacheVersion,
        key,
        savedAt: Date.now(),
        forecast,
      }
      window.localStorage.setItem(weatherCacheKey, JSON.stringify(record))
    } catch (error) {
      if (!(error instanceof DOMException)) {
        throw error
      }
      cacheMessage = 'Forecast loaded, but browser storage could not cache it.'
    }
  }

  return { forecast, fromCache: false, cacheMessage }
}

function readCache(): { value: WeatherCache | null; message?: string; mayWrite: boolean } {
  let serialized: string | null
  try {
    serialized = window.localStorage.getItem(weatherCacheKey)
  } catch (error) {
    if (!(error instanceof DOMException)) {
      throw error
    }
    return {
      value: null,
      message: 'Forecast caching is unavailable in this browser.',
      mayWrite: false,
    }
  }

  if (serialized === null) {
    return { value: null, mayWrite: true }
  }

  let decoded: unknown
  try {
    decoded = JSON.parse(serialized)
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error
    }
    return {
      value: null,
      message: 'The saved forecast cache could not be read and was left unchanged.',
      mayWrite: false,
    }
  }

  if (!isWeatherCache(decoded)) {
    return {
      value: null,
      message: 'The saved forecast cache is unsupported and was left unchanged.',
      mayWrite: false,
    }
  }

  return { value: decoded, mayWrite: true }
}

function toWeatherForecast(data: OpenMeteoResponse): WeatherForecast {
  const dailyTimes = data.daily?.time ?? []
  const hourlyTimes = data.hourly?.time ?? []
  const daily = dailyTimes.map((date, index) => ({
    date,
    precipitationProbabilityPct: at(data.daily?.precipitation_probability_max, index),
    highTemperatureF: at(data.daily?.temperature_2m_max, index),
    windSpeedMph: at(data.daily?.wind_speed_10m_max, index),
    precipitationInches: at(data.daily?.precipitation_sum, index),
  }))
  const hourly = hourlyTimes.map((time, index) => ({
    time,
    precipitationProbabilityPct: at(data.hourly?.precipitation_probability, index),
    temperatureF: at(data.hourly?.temperature_2m, index),
    windSpeedMph: at(data.hourly?.wind_speed_10m, index),
    precipitationInches: at(data.hourly?.precipitation, index),
  }))

  return {
    availableStartDate: daily[0]?.date ?? '',
    availableEndDate: daily[daily.length - 1]?.date ?? '',
    current: data.current
      ? {
          time: data.current.time ?? '',
          temperatureF: data.current.temperature_2m,
          precipitationInches: data.current.precipitation,
          windSpeedMph: data.current.wind_speed_10m,
          weatherCode: data.current.weather_code,
        }
      : undefined,
    daily,
    hourly,
  }
}

function isWeatherCache(value: unknown): value is WeatherCache {
  if (!isRecord(value)) {
    return false
  }

  return (
    value.schemaVersion === weatherCacheVersion &&
    typeof value.key === 'string' &&
    typeof value.savedAt === 'number' &&
    isWeatherForecast(value.forecast)
  )
}

function isWeatherForecast(value: unknown): value is WeatherForecast {
  if (!isRecord(value)) {
    return false
  }

  return (
    typeof value.availableStartDate === 'string' &&
    typeof value.availableEndDate === 'string' &&
    Array.isArray(value.daily) &&
    Array.isArray(value.hourly)
  )
}

function isOpenMeteoResponse(value: unknown): value is OpenMeteoResponse {
  return isRecord(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function at(values: number[] | undefined, index: number): number | undefined {
  const value = values?.[index]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}
