import type { WeatherForecast } from '../domain/models'

interface WeatherPanelProps {
  forecast: WeatherForecast | null
  loading: boolean
  message: string | null
  measurementSystem: 'us' | 'metric'
  expandedDate: string | null
  onExpandDate: (date: string | null) => void
  onToggleMeasurementSystem: () => void
  onRetry: () => void
  demoMode: boolean
}

export function WeatherPanel({
  forecast,
  loading,
  message,
  measurementSystem,
  expandedDate,
  onExpandDate,
  onToggleMeasurementSystem,
  onRetry,
  demoMode,
}: WeatherPanelProps) {
  const temperatureUnit = measurementSystem === 'us' ? '°F' : '°C'
  const windUnit = measurementSystem === 'us' ? 'mph' : 'km/h'
  const precipitationUnit = measurementSystem === 'us' ? 'in' : 'mm'

  return (
    <section className="weather-panel" aria-labelledby="weather-heading">
      <div className="section-heading-row">
        <div>
          <p className="eyebrow">LOCAL FORECAST</p>
          <h2 id="weather-heading">The week ahead</h2>
        </div>
        <button
          aria-label={`Switch weather measurements to ${measurementSystem === 'us' ? 'metric' : 'US customary'}`}
          className="text-button"
          onClick={onToggleMeasurementSystem}
          type="button"
        >
          {measurementSystem === 'us' ? '°F · mph · in' : '°C · km/h · mm'}
        </button>
      </div>

      {demoMode && <span className="demo-label">Demo data</span>}
      {loading && <p className="inline-status" role="status">Loading the local forecast…</p>}
      {message && (
        <div className="inline-error" role="status">
          <span>{message}</span>
          <button className="text-button" onClick={onRetry} type="button">Retry</button>
        </div>
      )}

      {forecast && (
        <>
          <div className="current-weather">
            <strong>
              {forecast.current?.temperatureF === undefined
                ? 'Conditions unavailable'
                : `${formatTemperature(forecast.current.temperatureF, measurementSystem)} ${temperatureUnit}`}
            </strong>
            <span>
              {forecast.current?.windSpeedMph === undefined
                ? 'Wind unavailable'
                : `Wind ${formatWind(forecast.current.windSpeedMph, measurementSystem)} ${windUnit}`}
            </span>
            <span>
              Forecast coverage: {formatDate(forecast.availableStartDate)}–{formatDate(forecast.availableEndDate)}
            </span>
          </div>

          <div className="weather-week">
            {forecast.daily.map((day) => {
              const isExpanded = expandedDate === day.date
              return (
                <button
                  aria-expanded={isExpanded}
                  aria-label={`${formatDate(day.date)}, high ${
                    day.highTemperatureF === undefined
                      ? 'unavailable'
                      : `${formatTemperature(day.highTemperatureF, measurementSystem)} ${temperatureUnit}`
                  }, precipitation ${
                    day.precipitationProbabilityPct === undefined
                      ? 'unknown'
                      : `${day.precipitationProbabilityPct}% chance`
                  }`}
                  className={`weather-day${isExpanded ? ' is-selected' : ''}`}
                  key={day.date}
                  onClick={() => onExpandDate(isExpanded ? null : day.date)}
                  type="button"
                >
                  <span className="weather-day-name">{formatWeekday(day.date)}</span>
                  <strong>
                    {day.highTemperatureF === undefined
                      ? 'Unknown'
                      : `${formatTemperature(day.highTemperatureF, measurementSystem)} ${temperatureUnit}`}
                  </strong>
                  <span>
                    {day.precipitationProbabilityPct === undefined
                      ? 'Rain chance unknown'
                      : `${day.precipitationProbabilityPct}% rain chance`}
                  </span>
                  {day.windSpeedMph !== undefined && (
                    <span>Wind {formatWind(day.windSpeedMph, measurementSystem)} {windUnit}</span>
                  )}
                  {day.precipitationInches !== undefined && (
                    <span>
                      Precipitation {formatPrecipitation(day.precipitationInches, measurementSystem)} {precipitationUnit}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {expandedDate && (
            <div className="hourly-forecast" aria-live="polite">
              <h3>Hourly forecast for {formatDate(expandedDate)}</h3>
              {forecast.hourly.filter((hour) => hour.time.slice(0, 10) === expandedDate).length === 0 ? (
                <p>Hourly forecast unavailable.</p>
              ) : (
                <ul>
                  {forecast.hourly
                    .filter((hour) => hour.time.slice(0, 10) === expandedDate)
                    .map((hour) => (
                      <li key={hour.time}>
                        <strong>{formatHour(hour.time)}</strong>
                        <span>
                          {hour.temperatureF === undefined
                            ? 'Temperature unknown'
                            : `${formatTemperature(hour.temperatureF, measurementSystem)} ${temperatureUnit}`}
                        </span>
                        <span>
                          {hour.precipitationProbabilityPct === undefined
                            ? 'Rain chance unknown'
                            : `${hour.precipitationProbabilityPct}% rain chance`}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
}

function formatTemperature(valueF: number, system: 'us' | 'metric'): string {
  return String(Math.round(system === 'us' ? valueF : ((valueF - 32) * 5) / 9))
}

function formatWind(valueMph: number, system: 'us' | 'metric'): string {
  return String(Math.round(system === 'us' ? valueMph : valueMph * 1.609344))
}

function formatPrecipitation(valueInches: number, system: 'us' | 'metric'): string {
  return (system === 'us' ? valueInches : valueInches * 25.4).toFixed(1)
}

function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00`)
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

function formatWeekday(value: string): string {
  const date = new Date(`${value}T12:00:00`)
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'numeric', day: 'numeric' }).format(date)
}

function formatHour(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}
