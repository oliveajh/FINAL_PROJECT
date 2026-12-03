import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type {
  DistanceUnit,
  SavedActivity,
  SavedList,
  SavedSearch,
  SearchLocation,
  WeatherForecast,
} from '../domain/models'
import {
  filterAndSortPlaces,
  isValidRadius,
  isValidTimeRange,
  metersToKilometers,
  metersToMiles,
  radiusToMeters,
  type ExploreResult,
  type SearchFilters,
} from '../domain/explore'
import { DEMO_LOCATIONS, DEMO_PLACES, DEMO_WEATHER, searchDemoLocations, toSavedActivity } from '../demo/demo-data'
import { ActivityMap } from '../components/ActivityMap'
import { WeatherPanel } from '../components/WeatherPanel'
import { geocodeLocation, isGoogleMapsConfigured, searchGooglePlaces } from '../services/google-maps'
import { loadWeatherForecast } from '../services/open-meteo'
import type { PlaceSearchResult } from '../services/contracts'

interface ExplorePageProps {
  demoMode: boolean
  measurementSystem: 'us' | 'metric'
  savedSearches: SavedSearch[]
  savedActivities: SavedActivity[]
  lists: SavedList[]
  initialSearch?: SavedSearch | null
  onRestoreComplete?: () => void
  onUpdate: (patch: {
    savedSearches?: SavedSearch[]
    savedActivities?: SavedActivity[]
    lists?: SavedList[]
    measurementSystem?: 'us' | 'metric'
  }) => void
  onNavigateToSaved: () => void
  onEnableDemo: () => void
}

const categories = [
  { id: 'park', label: 'Parks and trails' },
  { id: 'museum', label: 'Museums' },
  { id: 'tourist_attraction', label: 'Attractions' },
  { id: 'amusement_center', label: 'Indoor activities' },
  { id: 'botanical_garden', label: 'Gardens' },
  { id: 'other', label: 'Other' },
]

const defaultFilters: SearchFilters = {
  radius: 10,
  distanceUnit: 'miles',
  categoryIds: [],
  otherCategoryText: '',
  minimumRating: null,
  maximumPriceLevel: null,
  maximumExactPriceUsdPerPerson: null,
  providerIds: [],
  includeUnknownPriceInformation: true,
  openOnDate: null,
  openFromTime: '',
  openUntilTime: '',
  sortBy: 'closest',
}

export function ExplorePage({
  demoMode,
  measurementSystem,
  savedSearches,
  savedActivities,
  lists,
  initialSearch,
  onRestoreComplete,
  onUpdate,
  onNavigateToSaved,
  onEnableDemo,
}: ExplorePageProps) {
  const [locationQuery, setLocationQuery] = useState(initialSearch?.locationText ?? '')
  const [location, setLocation] = useState<SearchLocation | null>(
    initialSearch
      ? {
          ...initialSearch.coordinates,
          label: initialSearch.locationText,
        }
      : null,
  )
  const [activityQuery, setActivityQuery] = useState(initialSearch?.activitySearchText ?? '')
  const [filters, setFilters] = useState<SearchFilters>(() => initialSearch ? filtersFromSavedSearch(initialSearch) : defaultFilters)
  const [radiusDraft, setRadiusDraft] = useState(String(filters.radius))
  const [radiusError, setRadiusError] = useState<string | null>(null)
  const [locationMatches, setLocationMatches] = useState<SearchLocation[]>([])
  const [locationError, setLocationError] = useState<string | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [places, setPlaces] = useState<PlaceSearchResult[]>([])
  const [coveragePartial, setCoveragePartial] = useState(false)
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [weather, setWeather] = useState<WeatherForecast | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [weatherMessage, setWeatherMessage] = useState<string | null>(null)
  const [weatherCacheMessage, setWeatherCacheMessage] = useState<string | null>(null)
  const [expandedWeatherDate, setExpandedWeatherDate] = useState<string | null>(null)
  const [searchName, setSearchName] = useState('')
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [placeToSave, setPlaceToSave] = useState<ExploreResult | null>(null)
  const [chosenListIds, setChosenListIds] = useState<string[]>([])
  const [newListName, setNewListName] = useState('')
  const restoredSearchId = useRef<string | null>(null)

  useEffect(() => {
    if (!filtersOpen) {
      return
    }

    const bodyOverflow = document.body.style.overflow
    const rootOverflow = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'

    return () => {
      document.body.style.overflow = bodyOverflow
      document.documentElement.style.overflow = rootOverflow
    }
  }, [filtersOpen])

  const filteredPlaces = useMemo(
    () => location ? filterAndSortPlaces(places, location, filters) : [],
    [filters, location, places],
  )
  const selectedPlace = filteredPlaces.find((place) => place.providerPlaceId === selectedPlaceId) ?? null
  const providerNames = [...new Set(places.flatMap((place) => place.providerOffers.map((offer) => offer.providerName)))]
  const radiusMeters = radiusToMeters(filters.radius, filters.distanceUnit)
  const otherCategoryError =
    filters.categoryIds.includes('other') && !filters.otherCategoryText.trim()
      ? 'Enter an activity type for Other.'
      : null
  const openingTimeError =
    filters.openOnDate && !isValidTimeRange(filters.openFromTime, filters.openUntilTime)
      ? 'Enter both times and choose an end time after the start time.'
      : null

  const fetchWeather = useCallback(async (target: SearchLocation) => {
    setWeatherLoading(true)
    setWeatherMessage(null)
    setWeatherCacheMessage(null)

    if (demoMode) {
      setWeather(DEMO_WEATHER)
      setWeatherLoading(false)
      return
    }

    try {
      const startDate = localDateKey(new Date())
      const endDate = localDateKey(addDays(new Date(), 6))
      const result = await loadWeatherForecast(target, startDate, endDate)
      setWeather(result.forecast)
      setWeatherCacheMessage(result.cacheMessage ?? null)
    } catch {
      setWeatherMessage('Weather unknown. The forecast could not be loaded.')
    } finally {
      setWeatherLoading(false)
    }
  }, [demoMode])

  const runSearch = useCallback(async (savedSearch?: SavedSearch) => {
    const activeLocation = savedSearch
      ? { ...savedSearch.coordinates, label: savedSearch.locationText }
      : location
    const activeFilters = savedSearch ? filtersFromSavedSearch(savedSearch) : filters
    const activeActivityQuery = savedSearch
      ? savedSearch.activitySearchText ?? ''
      : activityQuery

    if (!activeLocation) {
      setSearchError('Choose a location before searching for activities.')
      return
    }
    if (activeFilters.categoryIds.includes('other') && !activeFilters.otherCategoryText.trim()) {
      setSearchError('Enter an activity type for Other before searching.')
      return
    }
    if (activeFilters.openOnDate && !isValidTimeRange(activeFilters.openFromTime, activeFilters.openUntilTime)) {
      setSearchError('Enter both opening-hours filter times and choose an end time after the start time.')
      return
    }
    if (!isValidRadius(activeFilters.radius, activeFilters.distanceUnit)) {
      setRadiusError(`Enter a radius from 0.1 to ${activeFilters.distanceUnit === 'miles' ? '3,000 miles' : '4,828.032 kilometers'}.`)
      return
    }
    if (radiusError && !savedSearch) {
      setSearchError('Fix the search radius before searching.')
      return
    }

    setLocation(activeLocation)
    setLocationQuery(activeLocation.label)
    setFilters(activeFilters)
    setRadiusDraft(String(activeFilters.radius))
    setActivityQuery(activeActivityQuery)
    setSearchError(null)
    setIsSearching(true)

    try {
      if (demoMode) {
        setPlaces(DEMO_PLACES[activeLocation.label] ?? [])
        setCoveragePartial(false)
      } else {
        if (!isGoogleMapsConfigured) {
          throw new Error('Google Maps needs a restricted API key. Turn on Demo mode to explore without credentials.')
        }
        const searchText = [
          activeActivityQuery,
          activeFilters.categoryIds.includes('other')
            ? activeFilters.otherCategoryText.trim()
            : '',
        ].filter(Boolean).join(' ')
        const response = await searchGooglePlaces({
          center: activeLocation,
          radiusMeters: radiusToMeters(activeFilters.radius, activeFilters.distanceUnit),
          activityQuery: searchText || undefined,
          categoryIds: activeFilters.categoryIds,
          openOnDate: activeFilters.openOnDate ?? undefined,
        })
        setPlaces(response.places)
        setCoveragePartial(response.coveragePartial)
      }

      setSelectedPlaceId(null)
      await fetchWeather(activeLocation)
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : 'Nearby activities could not be loaded.')
    } finally {
      setIsSearching(false)
    }
  }, [activityQuery, demoMode, fetchWeather, filters, location, radiusError])

  useEffect(() => {
    if (!initialSearch || restoredSearchId.current === initialSearch.id) {
      return
    }
    restoredSearchId.current = initialSearch.id
    void Promise.resolve().then(() => runSearch(initialSearch)).finally(() => onRestoreComplete?.())
  }, [initialSearch, onRestoreComplete, runSearch])

  async function resolveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLocationError(null)
    setLocationMatches([])
    const query = locationQuery.trim()
    if (!query) {
      setLocationError('Enter a place name, address, or postal code.')
      return
    }

    setIsGeocoding(true)
    try {
      const matches = demoMode
        ? searchDemoLocations(query)
        : isGoogleMapsConfigured
          ? await geocodeLocation(query)
          : []

      if (matches.length === 0) {
        setLocationError(demoMode || isGoogleMapsConfigured
          ? 'Location not found. Your previous location has not changed.'
          : 'Live location search needs a restricted Google Maps API key. Try offline Demo mode.')
        return
      }
      if (matches.length > 1) {
        setLocationMatches(matches)
        return
      }
      chooseLocation(matches[0])
    } catch {
      setLocationError('Location could not be found. Your previous location has not changed.')
    } finally {
      setIsGeocoding(false)
    }
  }

  function chooseLocation(match: SearchLocation) {
    setLocation(match)
    setLocationQuery(match.label)
    setLocationMatches([])
    setLocationError(null)
  }

  function updateRadiusDraft(value: string) {
    setRadiusDraft(value)
    const parsed = Number(value)
    if (!value || !isValidRadius(parsed, filters.distanceUnit)) {
      setRadiusError(`Enter a radius from 0.1 to ${filters.distanceUnit === 'miles' ? '3,000 miles' : '4,828.032 kilometers'}.`)
      return
    }
    setRadiusError(null)
    setFilters((current) => ({ ...current, radius: parsed }))
  }

  function changeDistanceUnit(unit: DistanceUnit) {
    if (unit === filters.distanceUnit) {
      return
    }
    const converted = unit === 'miles'
      ? metersToMiles(radiusToMeters(filters.radius, filters.distanceUnit))
      : metersToKilometers(radiusToMeters(filters.radius, filters.distanceUnit))
    const rounded = Number(converted.toFixed(3))
    setFilters((current) => ({ ...current, distanceUnit: unit, radius: rounded }))
    setRadiusDraft(String(rounded))
    setRadiusError(null)
  }

  function saveCurrentSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!location) {
      setSaveMessage('Choose and confirm a location before saving this search.')
      return
    }
    const name = searchName.trim()
    if (!name) {
      setSaveMessage('Add a name for this saved search.')
      return
    }
    if (filters.categoryIds.includes('other') && !filters.otherCategoryText.trim()) {
      setSaveMessage('Enter an activity type for Other before saving this search.')
      return
    }
    if (filters.openOnDate && !isValidTimeRange(filters.openFromTime, filters.openUntilTime)) {
      setSaveMessage('Enter both opening-hours filter times and choose an end time after the start time.')
      return
    }
    const saved: SavedSearch = {
      id: crypto.randomUUID(),
      name,
      locationText: location.label,
      coordinates: { latitude: location.latitude, longitude: location.longitude },
      activitySearchText: activityQuery.trim() || undefined,
      otherCategoryText:
        filters.categoryIds.includes('other') && filters.otherCategoryText.trim()
          ? filters.otherCategoryText.trim()
          : undefined,
      radius: filters.radius,
      distanceUnit: filters.distanceUnit,
      categoryIds: filters.categoryIds,
      minimumRating: filters.minimumRating ?? undefined,
      maximumPriceLevel: filters.maximumPriceLevel ?? undefined,
      maximumExactPriceUsdPerPerson: filters.maximumExactPriceUsdPerPerson ?? undefined,
      providerIds: filters.providerIds,
      includeUnknownPriceInformation: filters.includeUnknownPriceInformation,
      openOnDate: filters.openOnDate ?? undefined,
      openFromTime:
        filters.openOnDate && filters.openFromTime ? filters.openFromTime : undefined,
      openUntilTime:
        filters.openOnDate && filters.openUntilTime ? filters.openUntilTime : undefined,
      sortBy: filters.sortBy,
    }
    onUpdate({ savedSearches: [...savedSearches, saved] })
    setSearchName('')
    setSaveMessage('Search saved.')
  }

  function restoreSearch(search: SavedSearch) {
    setLocation({ ...search.coordinates, label: search.locationText })
    setLocationQuery(search.locationText)
    setActivityQuery(search.activitySearchText ?? '')
    setFilters(filtersFromSavedSearch(search))
    setRadiusDraft(String(search.radius))
    setRadiusError(null)
    void runSearch(search)
  }

  function savePlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!placeToSave) {
      return
    }

    const existing = savedActivities.find(
      (activity) => activity.placesProviderId === placeToSave.providerPlaceId,
    )
    const listName = newListName.trim()
    const newListId = listName ? crypto.randomUUID() : null
    const listIds = [...new Set([
      ...(existing?.listIds ?? []),
      ...chosenListIds,
      ...(newListId ? [newListId] : []),
    ])]
    const activity: SavedActivity = {
      ...(existing ?? toSavedActivity(placeToSave)),
      listIds,
      providerOfferIds: placeToSave.providerOffers.map((offer) => offer.id),
      providerOffers: placeToSave.providerOffers,
      openingHoursByDate: placeToSave.openingHoursByDate,
      openingHoursStatusByDate: placeToSave.openingHoursStatusByDate,
      reservationRequirement: placeToSave.reservationRequirement,
      reservationUrl: placeToSave.reservationUrl,
      setting: placeToSave.setting,
    }
    const nextActivities = existing
      ? savedActivities.map((item) => item.id === existing.id ? activity : item)
      : [...savedActivities, activity]
    const nextLists = lists.map((list) =>
      listIds.includes(list.id) && !list.activityIds.includes(activity.id)
        ? { ...list, activityIds: [...list.activityIds, activity.id] }
        : list,
    )
    if (newListId && listName) {
      nextLists.push({ id: newListId, name: listName, activityIds: [activity.id] })
    }

    onUpdate({ savedActivities: nextActivities, lists: nextLists })
    setPlaceToSave(null)
    setNewListName('')
    setChosenListIds([])
    setSaveMessage(`${activity.name} saved.`)
  }

  const toggleCategory = (categoryId: string) => {
    setFilters((current) => ({
      ...current,
      categoryIds: current.categoryIds.includes(categoryId)
        ? current.categoryIds.filter((id) => id !== categoryId)
        : [...current.categoryIds, categoryId],
    }))
  }

  return (
    <div className="explore-page">
      {demoMode && (
        <p className="demo-banner" role="status">
          <strong>Demo data</strong>
          <span>Offline sample places and weather only. Your live saved data stays separate.</span>
        </p>
      )}

      <div className="explore-toolbar">
        <h2>Explore nearby</h2>
        <button
          aria-expanded={filtersOpen}
          aria-controls="explore-filters"
          className="secondary-button"
          onClick={() => setFiltersOpen((open) => !open)}
          type="button"
        >
          {filtersOpen ? 'Close filters' : 'Filter and Sort'}
        </button>
      </div>

      <div className="explore-layout">
        <aside className="explore-sidebar" aria-label="Location, forecast, and activity results">
          <section
            aria-label="Location, forecast, activity search, and results"
            className="location-search-panel explore-search-card"
          >
            <p className="eyebrow">START WITH A PLACE</p>
            <form className="location-search-form" onSubmit={resolveLocation}>
              <label htmlFor="location-query">Location</label>
              <div className="location-input-row">
                <input
                  autoComplete="address-level2"
                  id="location-query"
                  list={demoMode ? 'demo-location-options' : undefined}
                  onChange={(event) => setLocationQuery(event.target.value)}
                  placeholder="City, address, or postal code"
                  value={locationQuery}
                />
                <button className="primary-button" disabled={isGeocoding} type="submit">
                  {isGeocoding ? 'Finding…' : 'Find'}
                </button>
              </div>
              {demoMode && (
                <datalist id="demo-location-options">
                  {DEMO_LOCATIONS.map((item) => <option key={item.label} value={item.label} />)}
                </datalist>
              )}
            </form>

            {locationError && <p className="inline-error" role="alert">{locationError}</p>}
            {locationMatches.length > 0 && (
              <div className="location-matches" role="group" aria-label="Choose a matching location">
                <p>Choose the location you meant:</p>
                {locationMatches.map((match) => (
                  <button key={`${match.label}-${match.latitude}`} onClick={() => chooseLocation(match)} type="button">
                    {match.label}
                  </button>
                ))}
              </div>
            )}
            {location && (
              <p className="selected-location">
                Current search location: <strong>{location.label}</strong>
              </p>
            )}

            <WeatherPanel
              demoMode={demoMode}
              expandedDate={expandedWeatherDate}
              forecast={weather}
              loading={weatherLoading}
              measurementSystem={measurementSystem}
              message={weatherMessage}
              onExpandDate={(date) => setExpandedWeatherDate(date)}
              onRetry={() => location && void fetchWeather(location)}
              onToggleMeasurementSystem={() => onUpdate({
                measurementSystem: measurementSystem === 'us' ? 'metric' : 'us',
              })}
            />
            {weatherCacheMessage && <p className="cache-notice" role="status">{weatherCacheMessage}</p>}

            <label className="activity-query-label" htmlFor="activity-query">
              What would you like to do?
            </label>
            <input
              id="activity-query"
              onChange={(event) => setActivityQuery(event.target.value)}
              placeholder="Museums, hiking, live music…"
              value={activityQuery}
            />
            <button
              className="primary-button search-activities-button"
              disabled={
                isSearching ||
                !location ||
                Boolean(radiusError) ||
                Boolean(otherCategoryError) ||
                Boolean(openingTimeError)
              }
              onClick={() => void runSearch()}
              type="button"
            >
              {isSearching ? 'Searching nearby…' : 'Search activities'}
            </button>
            {searchError && <p className="inline-error" role="alert">{searchError}</p>}
            {coveragePartial && (
              <p className="partial-coverage" role="status">
                Some areas could not be searched or a provider result limit was reached. Results show partial coverage.
              </p>
            )}

            <form className="save-search-form" onSubmit={saveCurrentSearch}>
              <label htmlFor="saved-search-name">Save these search settings</label>
              <div className="location-input-row">
                <input
                  id="saved-search-name"
                  maxLength={60}
                  onChange={(event) => setSearchName(event.target.value)}
                  placeholder="Name this search"
                  value={searchName}
                />
                <button
                  className="secondary-button"
                  disabled={
                    !location ||
                    Boolean(otherCategoryError) ||
                    Boolean(openingTimeError)
                  }
                  type="submit"
                >
                  Save search
                </button>
              </div>
              {saveMessage && <p className="inline-status" role="status">{saveMessage}</p>}
            </form>

            <section className="activity-results" aria-labelledby="activity-results-heading">
              <div className="section-heading-row">
                <div>
                  <p className="eyebrow">PLACES TO CONSIDER</p>
                  <h2 id="activity-results-heading">Activity results</h2>
                </div>
                <span className="section-count">{filteredPlaces.length} places</span>
              </div>
              {isSearching && <p className="inline-status" role="status">Loading activities…</p>}
              {!location && (
                <div className="empty-panel">
                  <p>Search a location to see nearby places and a local forecast.</p>
                  <button className="text-button" onClick={onEnableDemo} type="button">Try offline Demo data</button>
                </div>
              )}
              {location && places.length === 0 && !isSearching && !searchError && (
                <div className="empty-panel">
                  <p>No activities found within {filters.radius} {filters.distanceUnit}.</p>
                  <p>Active filters: {filterSummary(filters)}</p>
                </div>
              )}
              {places.length > 0 && filteredPlaces.length === 0 && (
                <div className="empty-panel">
                  <p>No activities found within {filters.radius} {filters.distanceUnit}.</p>
                  <p>Try changing the active filters or search radius.</p>
                </div>
              )}
              <ul className="activity-result-list">
                {filteredPlaces.map((place) => (
                  <li key={place.providerPlaceId}>
                    <article className={`activity-result-card${selectedPlaceId === place.providerPlaceId ? ' is-selected' : ''}`}>
                      <button
                        aria-pressed={selectedPlaceId === place.providerPlaceId}
                        className="activity-result-main"
                        onClick={() => setSelectedPlaceId(place.providerPlaceId)}
                        type="button"
                      >
                        <span className="result-category">{place.category}</span>
                        <strong>{place.name}</strong>
                        <span>{formatDistance(place.distanceMeters, filters.distanceUnit)} · {place.address}</span>
                        {place.rating && (
                          <span>{place.rating.value.toFixed(1)} out of 5 stars · {place.rating.source}</span>
                        )}
                      </button>
                      <button
                        className="save-place-button"
                        onClick={() => {
                          setPlaceToSave(place)
                          setChosenListIds([])
                        }}
                        type="button"
                      >
                        Save
                      </button>
                    </article>
                  </li>
                ))}
              </ul>

              {selectedPlace && (
                <section className="activity-detail-panel" aria-labelledby="activity-detail-heading">
                  <div className="section-heading-row">
                    <div>
                      <p className="eyebrow">PLACE DETAILS</p>
                      <h3 id="activity-detail-heading">{selectedPlace.name}</h3>
                    </div>
                    <button className="text-button" onClick={() => setSelectedPlaceId(null)} type="button">Close</button>
                  </div>
                  <p>{selectedPlace.category} · {selectedPlace.address}</p>
                  <p>Distance: {formatDistance(selectedPlace.distanceMeters, filters.distanceUnit)}</p>
                  <p>Rating: {selectedPlace.rating
                    ? `${selectedPlace.rating.value.toFixed(1)} out of 5 stars from ${selectedPlace.rating.source}`
                    : 'Rating unknown'}</p>
                  <p>Price level: {priceLevelLabel(selectedPlace.priceLevel)}</p>
                  <p>Opening hours: {openingStatus(selectedPlace, filters.openOnDate)}</p>
                  <p>{selectedPlace.reservationRequirement ?? 'Reservation information unavailable'}</p>
                  <h4>Activity offers</h4>
                  {selectedPlace.providerOffers.length === 0 ? (
                    <p>No authorized activity-price provider is connected for live searches. Provider coverage is not exhaustive.</p>
                  ) : (
                    <ul className="offer-list">
                      {selectedPlace.providerOffers.map((offer) => (
                        <li key={offer.id}>
                          <strong>{offer.priceStatus === 'starting' ? 'From ' : ''}{formatOfferPrice(offer.originalAmount, offer.originalCurrency)}</strong>
                          <span>{offer.providerName} · {offer.ticketType} · {offer.applicability === 'confirmed' ? 'Date and party confirmed' : 'Date and party unknown'}</span>
                          <span>Taxes and fees: {offer.taxesAndFees} · Quote time: {formatQuoteTime(offer.quotedAt)}</span>
                          {offer.providerUrl && <a href={offer.providerUrl} rel="noreferrer" target="_blank">View provider offer</a>}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="disclosure-copy">Offers shown are not exhaustive. Quotes may change and are not a checkout guarantee.</p>
                  <button className="secondary-button" disabled type="button">Add to a plan in the next build step</button>
                </section>
              )}
            </section>
          </section>
        </aside>

        <section className="map-column" aria-label="Activity map">
          <ActivityMap
            center={location}
            demoMode={demoMode}
            distanceUnit={filters.distanceUnit}
            onEnableDemo={onEnableDemo}
            onSelectPlace={setSelectedPlaceId}
            places={filteredPlaces}
            radiusMeters={radiusMeters}
            selectedPlaceId={selectedPlaceId}
          />
          <p className="map-caption">
            {location
              ? `Search area: ${filters.radius} ${filters.distanceUnit} around ${location.label}`
              : 'Your map will appear after you choose a location.'}
          </p>
          {places.length > 0 && (
            <p className="provider-disclosure">
              Google ratings are shown with their source. Results and provider offers may not include every activity or marketplace.
            </p>
          )}
        </section>

        {filtersOpen && (
          <aside className="filter-panel" id="explore-filters" aria-labelledby="filter-panel-heading">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">REFINE YOUR SEARCH</p>
                <h2 id="filter-panel-heading">Filter and Sort</h2>
              </div>
              <button className="text-button" onClick={() => setFiltersOpen(false)} type="button">Close</button>
            </div>
            <fieldset>
              <legend>Search radius</legend>
              <div className="radius-preset-row">
                {[5, 10, 15, 20, 25].map((miles) => {
                  const preset = filters.distanceUnit === 'miles'
                    ? miles
                    : metersToKilometers(miles * 1609.344)
                  const value = Number(preset.toFixed(2))
                  return (
                    <button
                      aria-pressed={Math.abs(filters.radius - value) < 0.01}
                      className="radius-preset"
                      key={miles}
                      onClick={() => {
                        setFilters((current) => ({ ...current, radius: value }))
                        setRadiusDraft(String(value))
                        setRadiusError(null)
                      }}
                      type="button"
                    >
                      {value} {filters.distanceUnit === 'miles' ? 'mi' : 'km'}
                    </button>
                  )
                })}
              </div>
              <label htmlFor="radius-input">Custom radius ({filters.distanceUnit})</label>
              <div className="radius-input-row">
                <input
                  aria-describedby={radiusError ? 'radius-error' : undefined}
                  id="radius-input"
                  inputMode="decimal"
                  onChange={(event) => updateRadiusDraft(event.target.value)}
                  type="number"
                  value={radiusDraft}
                />
                <select
                  aria-label="Distance unit"
                  onChange={(event) => changeDistanceUnit(event.target.value as DistanceUnit)}
                  value={filters.distanceUnit}
                >
                  <option value="miles">Miles</option>
                  <option value="kilometers">Kilometers</option>
                </select>
              </div>
              {radiusError && <p className="inline-error" id="radius-error" role="alert">{radiusError}</p>}
            </fieldset>

            <fieldset>
              <legend>Activity categories</legend>
              {categories.map((category) => (
                <label className="filter-checkbox" key={category.id}>
                  <input
                    checked={filters.categoryIds.includes(category.id)}
                    onChange={() => toggleCategory(category.id)}
                    type="checkbox"
                  />
                  {category.label}
                </label>
              ))}
            </fieldset>
            {filters.categoryIds.includes('other') && (
              <label htmlFor="other-category">
                Describe another activity
                <input
                  id="other-category"
                  onChange={(event) => {
                    setFilters((current) => ({
                      ...current,
                      otherCategoryText: event.target.value,
                    }))
                    setPlaces((current) =>
                      current.map((place) => ({ ...place, matchesCustomCategory: false })),
                    )
                  }}
                  placeholder="e.g. bird watching"
                  value={filters.otherCategoryText}
                />
              </label>
            )}
            {otherCategoryError && <p className="inline-error" role="alert">{otherCategoryError}</p>}

            <label htmlFor="minimum-rating">Minimum rating</label>
            <select
              id="minimum-rating"
              onChange={(event) => setFilters((current) => ({
                ...current,
                minimumRating: event.target.value ? Number(event.target.value) : null,
              }))}
              value={filters.minimumRating ?? ''}
            >
              <option value="">Any rating</option>
              {[3, 3.5, 4, 4.5].map((rating) => (
                <option key={rating} value={rating}>{rating} out of 5 stars</option>
              ))}
            </select>

            <label htmlFor="maximum-price-level">Maximum price level</label>
            <select
              id="maximum-price-level"
              onChange={(event) => setFilters((current) => ({
                ...current,
                maximumPriceLevel: event.target.value ? Number(event.target.value) as 0 | 1 | 2 | 3 | 4 : null,
              }))}
              value={filters.maximumPriceLevel ?? ''}
            >
              <option value="">Any price level</option>
              {[0, 1, 2, 3, 4].map((level) => <option key={level} value={level}>{priceLevelLabel(level as 0 | 1 | 2 | 3 | 4)}</option>)}
            </select>

            <label htmlFor="maximum-exact-price">Maximum exact ticket price per person (USD)</label>
            <input
              id="maximum-exact-price"
              max="1000"
              min="0"
              onChange={(event) => setFilters((current) => ({
                ...current,
                maximumExactPriceUsdPerPerson: event.target.value === '' ? null : Number(event.target.value),
              }))}
              placeholder="No limit"
              type="number"
              value={filters.maximumExactPriceUsdPerPerson ?? ''}
            />
            <p className="field-note">Starting prices and unknown offers follow the unknown-price setting.</p>

            {providerNames.length > 0 ? (
              <fieldset>
                <legend>Activity-price providers</legend>
                {providerNames.map((provider) => (
                  <label className="filter-checkbox" key={provider}>
                    <input
                      checked={filters.providerIds.length === 0 || filters.providerIds.includes(provider)}
                      onChange={() => setFilters((current) => {
                        const selected = current.providerIds.length === 0
                          ? providerNames
                          : current.providerIds
                        const next = selected.includes(provider)
                          ? selected.filter((id) => id !== provider)
                          : [...selected, provider]
                        if (next.length === 0) {
                          return current
                        }
                        return {
                          ...current,
                          providerIds: providerNames.every((name) => next.includes(name)) ? [] : next,
                        }
                      })}
                      type="checkbox"
                    />
                    {provider}
                  </label>
                ))}
              </fieldset>
            ) : (
              <p className="field-note">No activity-price providers are currently connected.</p>
            )}

            <label className="filter-checkbox">
              <input
                checked={filters.includeUnknownPriceInformation}
                onChange={(event) => setFilters((current) => ({
                  ...current,
                  includeUnknownPriceInformation: event.target.checked,
                }))}
                type="checkbox"
              />
              Include activities with unknown price information
            </label>

            <label className="filter-checkbox">
              <input
                checked={filters.openOnDate !== null}
                onChange={(event) => setFilters((current) => ({
                  ...current,
                  openOnDate: event.target.checked ? localDateKey(new Date()) : null,
                }))}
                type="checkbox"
              />
              Open on selected date
            </label>
            {filters.openOnDate && (
              <>
                <label htmlFor="open-on-date">
                  Selected date
                  <input
                    id="open-on-date"
                    onChange={(event) => setFilters((current) => ({ ...current, openOnDate: event.target.value }))}
                    type="date"
                    value={filters.openOnDate}
                  />
                </label>
                <div className="opening-time-range">
                  <label htmlFor="open-from-time">
                    Open from (optional)
                    <input
                      id="open-from-time"
                      onChange={(event) => setFilters((current) => ({ ...current, openFromTime: event.target.value }))}
                      type="time"
                      value={filters.openFromTime}
                    />
                  </label>
                  <label htmlFor="open-until-time">
                    Open until (optional)
                    <input
                      id="open-until-time"
                      onChange={(event) => setFilters((current) => ({ ...current, openUntilTime: event.target.value }))}
                      type="time"
                      value={filters.openUntilTime}
                    />
                  </label>
                </div>
                <p className="field-note">Times use the activity's local time. If both are set, the place must be open for the entire range.</p>
                {openingTimeError && <p className="inline-error" role="alert">{openingTimeError}</p>}
              </>
            )}

            <label htmlFor="sort-results">Sort by</label>
            <select
              id="sort-results"
              onChange={(event) => setFilters((current) => ({
                ...current,
                sortBy: event.target.value as SearchFilters['sortBy'],
              }))}
              value={filters.sortBy}
            >
              <option value="closest">Closest</option>
              <option value="highest-rated">Highest rated</option>
              <option value="lowest-price-level">Lowest price level</option>
              <option value="lowest-exact-price">Lowest exact ticket price</option>
            </select>
            <button
              className="secondary-button"
              onClick={() => {
                setFilters(defaultFilters)
                setRadiusDraft(String(defaultFilters.radius))
                setRadiusError(null)
              }}
              type="button"
            >
              Reset filters
            </button>
          </aside>
        )}
      </div>

      {placeToSave && (
        <div className="dialog-backdrop">
          <section aria-labelledby="save-place-heading" aria-modal="true" className="save-place-dialog" role="dialog">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">KEEP THIS IDEA</p>
                <h2 id="save-place-heading">Save {placeToSave.name}</h2>
              </div>
              <button className="text-button" onClick={() => setPlaceToSave(null)} type="button">Close</button>
            </div>
            {lists.length === 0 ? (
              <p>No lists yet. Save the place now, then create a list on the Saved tab.</p>
            ) : (
              <fieldset>
                <legend>Choose one or more lists</legend>
                {lists.map((list) => (
                  <label className="filter-checkbox" key={list.id}>
                    <input
                      checked={chosenListIds.includes(list.id)}
                      onChange={() => setChosenListIds((current) =>
                        current.includes(list.id)
                          ? current.filter((id) => id !== list.id)
                          : [...current, list.id],
                      )}
                      type="checkbox"
                    />
                    {list.name}
                  </label>
                ))}
              </fieldset>
            )}
            <form onSubmit={savePlace}>
              <label htmlFor="new-list-while-saving">Or create a list</label>
              <input
                id="new-list-while-saving"
                maxLength={40}
                onChange={(event) => setNewListName(event.target.value)}
                placeholder="New list name"
                value={newListName}
              />
              <div className="dialog-actions">
                <button className="secondary-button" onClick={() => setPlaceToSave(null)} type="button">Cancel</button>
                <button className="primary-button" type="submit">Save place</button>
              </div>
            </form>
          </section>
        </div>
      )}

      <aside className="explore-saved-searches" aria-label="Saved searches">
        <div className="section-heading-row">
          <h2>Saved searches</h2>
          <button className="text-button" onClick={onNavigateToSaved} type="button">All saved items</button>
        </div>
        {savedSearches.length === 0 ? (
          <p>No saved searches yet.</p>
        ) : (
          <ul>
            {savedSearches.map((search) => (
              <li key={search.id}>
                <button onClick={() => restoreSearch(search)} type="button">
                  {search.name} <span>{search.locationText}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  )
}

function filtersFromSavedSearch(search: SavedSearch): SearchFilters {
  return {
    radius: search.radius,
    distanceUnit: search.distanceUnit,
    categoryIds: search.categoryIds,
    otherCategoryText: search.otherCategoryText ?? '',
    minimumRating: search.minimumRating ?? null,
    maximumPriceLevel: search.maximumPriceLevel ?? null,
    maximumExactPriceUsdPerPerson: search.maximumExactPriceUsdPerPerson ?? null,
    providerIds: search.providerIds,
    includeUnknownPriceInformation: search.includeUnknownPriceInformation,
    openOnDate: search.openOnDate ?? null,
    openFromTime: search.openFromTime ?? '',
    openUntilTime: search.openUntilTime ?? '',
    sortBy: search.sortBy,
  }
}

function formatDistance(distanceMeters: number, unit: DistanceUnit): string {
  return unit === 'miles'
    ? `${metersToMiles(distanceMeters).toFixed(1)} miles`
    : `${metersToKilometers(distanceMeters).toFixed(1)} kilometers`
}

function formatOfferPrice(amount: number | null, currency: string | null): string {
  if (amount === null || currency === null) {
    return 'Price unavailable'
  }
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount) +
    (currency === 'USD' ? ' USD per person' : ` ${currency} per person`)
}

function priceLevelLabel(level: 0 | 1 | 2 | 3 | 4 | undefined): string {
  const labels = ['Free', 'Inexpensive', 'Moderate', 'Expensive', 'Very expensive']
  return level === undefined ? 'Price level unknown' : labels[level]
}

function filterSummary(filters: SearchFilters): string {
  const active = [
    filters.categoryIds.length > 0 ? 'selected categories' : null,
    filters.categoryIds.includes('other') && filters.otherCategoryText.trim()
      ? `other activity: ${filters.otherCategoryText.trim()}`
      : null,
    filters.minimumRating === null ? null : `rating of at least ${filters.minimumRating} out of 5 stars`,
    filters.maximumPriceLevel === null ? null : `price level at or below ${filters.maximumPriceLevel}`,
    filters.maximumExactPriceUsdPerPerson === null ? null : `exact price at or below $${filters.maximumExactPriceUsdPerPerson} USD per person`,
    filters.openOnDate
      ? `open on ${filters.openOnDate}${
          filters.openFromTime && filters.openUntilTime
            ? ` from ${filters.openFromTime} to ${filters.openUntilTime}`
            : ''
        }`
      : null,
  ].filter((item): item is string => item !== null)
  return active.length > 0 ? active.join(', ') : 'no extra filters'
}

function openingStatus(place: PlaceSearchResult, date: string | null): string {
  if (!date) {
    return 'Choose a date to check'
  }
  if (place.openingHoursStatusByDate?.[date] === 'variable') {
    return 'Hours vary'
  }
  const hours = place.openingHoursByDate?.[date]
  if (place.openingHoursStatusByDate?.[date] === 'unknown' || hours === undefined) {
    return 'Hours unknown'
  }
  return hours.length === 0 ? 'Closed' : 'Open'
}

function formatQuoteTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'time unavailable' : date.toLocaleString()
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addDays(date: Date, count: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}
