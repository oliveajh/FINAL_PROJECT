import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type {
  DistanceUnit,
  TimeFormatPreference,
  SavedActivity,
  SavedList,
  SavedSearch,
  SearchLocation,
  WeatherForecast,
} from '../domain/models'
import {
  filterAndSortPlaces,
  isValidRadius,
  isValidCoordinates,
  isValidTimeRange,
  milesToMeters,
  metersToKilometers,
  metersToMiles,
  radiusToMeters,
  type ExploreResult,
  type SearchFilters,
} from '../domain/explore'
import { DEMO_LOCATIONS, DEMO_PLACES, DEMO_WEATHER, searchDemoLocations, toSavedActivity } from '../demo/demo-data'
import { ActivityMap } from '../components/ActivityMap'
import { DisplayPrice } from '../components/DisplayPrice'
import { CurrencyContext } from '../components/currency-context'
import { QuoteDetails } from '../components/ActivityEditor'
import { PlaceInfo } from '../components/PlaceInfo'
import { WeatherPanel } from '../components/WeatherPanel'
import { maximumOverpassRadius, searchOpenStreetMap } from '../services/openstreetmap'
import { geocodeLocation } from '../services/location-search'
import { geoapifyKey, searchGeoapify } from '../services/geoapify'
import { loadWeatherForecast } from '../services/open-meteo'
import { currencyForCountry, formatCurrencyInput } from '../domain/currency'
import { displayRate, displayToUsd, usdToDisplay } from '../services/pricing'
import type { PlaceSearchResponse, PlaceSearchResult } from '../services/contracts'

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
  timeFormat: TimeFormatPreference
  onSchedule: (activity: SavedActivity) => void
  onNavigateToSaved: () => void
  onSelectCurrency: (code: string) => void
}

const emptyPlaces: PlaceSearchResult[] = []

function locationKey(location: SearchLocation) {
  return `${location.latitude}:${location.longitude}`
}

interface ActivityDataset extends PlaceSearchResponse {
  query: string
  center: string
  requestRadius: number
}

function placeCacheKey(center: string, geoapify: boolean, query: string) {
  return JSON.stringify([center, geoapify, geoapify ? '' : query.trim().toLocaleLowerCase()])
}

function validSearchRadius(radius: number, unit: DistanceUnit, demo: boolean) {
  if (!demo) return isValidRadius(radius, unit)
  const maximum = unit === 'miles' ? 3000 : 4828.032
  return Number.isFinite(radius) && radius >= 0.1 && radius <= maximum
}

function radiusLimitMessage(unit: DistanceUnit, demo: boolean) {
  if (demo) return `Enter a radius from 0.1 to ${unit === 'miles' ? '3,000 miles' : '4,828.032 kilometers'}.`
  return unit === 'miles' ? 'Enter at least 0.1 miles and no more than 50 kilometers (about 31.07 miles).' :
    'Enter a radius from 0.1 to 50 kilometers.'
}

const defaultFilters: SearchFilters = {
  radius: 10,
  distanceUnit: 'miles',
  activitySearchText: '',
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
  timeFormat,
  onSchedule,
  onNavigateToSaved,
  onSelectCurrency,
}: ExplorePageProps) {
  const [preferGeoapify, setPreferGeoapify] = useState(() =>
    Boolean(geoapifyKey) && new URLSearchParams(window.location.search).get('places') !== 'overpass')
  const useGeoapify = preferGeoapify && !demoMode
  const { code: displayCurrency, catalog: currencies } = useContext(CurrencyContext)
  const [locationQuery, setLocationQuery] = useState(initialSearch?.locationText ?? '')
  const [location, setLocation] = useState<SearchLocation | null>(
    initialSearch
      ? {
          ...initialSearch.coordinates,
          label: initialSearch.locationText,
          countryCode: initialSearch.countryCode,
        }
      : null,
  )
  const [filters, setFilters] = useState<SearchFilters>(() => {
    if (!initialSearch) return defaultFilters
    const restored = filtersFromSavedSearch(initialSearch)
    return validSearchRadius(restored.radius, restored.distanceUnit, demoMode) ? restored :
      { ...restored, radius: restored.distanceUnit === 'miles' ? 10 : metersToKilometers(milesToMeters(10)) }
  })
  const [radiusDraft, setRadiusDraft] = useState(String(filters.radius))
  const [radiusError, setRadiusError] = useState<string | null>(null)
  const [locationMatches, setLocationMatches] = useState<SearchLocation[]>(() => demoMode && !initialSearch ? DEMO_LOCATIONS : [])
  const [locationError, setLocationError] = useState<string | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [dataset, setDataset] = useState<ActivityDataset | null>(null)
  const places = dataset?.places ?? emptyPlaces
  const coveragePartial = Boolean(dataset?.coveragePartial)
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null)
  const [mobileResultsView, setMobileResultsView] = useState<'map' | 'list'>('map')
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
  const geocodeRequest = useRef<AbortController | null>(null)
  const pendingLocationQuery = useRef('')
  const pendingPlacesKey = useRef('')
  const activityRequest = useRef<AbortController | null>(null)
  const weatherRequest = useRef<AbortController | null>(null)
  const activityCache = useRef(new Map<string, ActivityDataset>())
  const latestFilters = useRef(filters)
  useEffect(() => { latestFilters.current = filters }, [filters])
  useEffect(() => () => {
    geocodeRequest.current?.abort()
    activityRequest.current?.abort()
    weatherRequest.current?.abort()
  }, [])
  const restoredSearchId = useRef<string | null>(null)
  const radiusMeters = radiusToMeters(filters.radius, filters.distanceUnit)
  const expansionMeters = Math.min(milesToMeters(5), maximumOverpassRadius - radiusMeters)
  const expandedRadiusMeters = radiusMeters + Math.max(0, expansionMeters)
  const expandedRadius = filters.distanceUnit === 'miles'
    ? metersToMiles(expandedRadiusMeters)
    : metersToKilometers(expandedRadiusMeters)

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

  const hasRatings = places.some((place) => place.rating !== undefined)
  const hasPriceLevels = places.some((place) => place.priceLevel !== undefined)
  const hasQuotes = places.some((place) => place.providerOffers.some((offer) =>
    offer.priceStatus === 'exact' && offer.applicability === 'confirmed' && offer.originalAmount !== null &&
    (offer.originalCurrency === 'USD' || Boolean(offer.usdConversion?.rate))))
  const hasConfirmedHours = places.some((place) => Object.keys(place.openingHoursByDate ?? {}).length > 0)
  const applicableFilters = useMemo(() => ({
    ...filters,
    activitySearchText: demoMode || useGeoapify ? filters.activitySearchText : '',
    minimumRating: hasRatings ? filters.minimumRating : null,
    maximumPriceLevel: hasPriceLevels ? filters.maximumPriceLevel : null,
    maximumExactPriceUsdPerPerson: hasQuotes ? filters.maximumExactPriceUsdPerPerson : null,
    openOnDate: hasConfirmedHours ? filters.openOnDate : null,
    sortBy: ((filters.sortBy === 'highest-rated' && !hasRatings) ||
      (filters.sortBy === 'lowest-price-level' && !hasPriceLevels) ||
      (filters.sortBy === 'lowest-exact-price' && !hasQuotes)) ? 'closest' as const : filters.sortBy,
  }), [demoMode, filters, useGeoapify, hasConfirmedHours, hasPriceLevels, hasQuotes, hasRatings])
  const filteredPlaces = useMemo(() => {
    if (!location) {
      return []
    }

    return filterAndSortPlaces(places, location, applicableFilters)
  }, [applicableFilters, location, places])
  const additionalPlaces = useMemo(() => {
    if (!location || demoMode || useGeoapify || expansionMeters < 100 || dataset?.center !== locationKey(location)) return []
    return filterAndSortPlaces(places, location, { ...applicableFilters, radius: expandedRadius })
      .filter((place) => place.distanceMeters > radiusMeters)
  }, [applicableFilters, dataset, demoMode, expansionMeters, useGeoapify, expandedRadius, location, places, radiusMeters])
  const categories = [...new Map(places.map((place) => [place.categoryId, place.category])).entries()]
    .sort((left, right) => left[1].localeCompare(right[1]))
  const providerNames = [...new Set(places.flatMap((place) => place.providerOffers.map((offer) => offer.providerName)))]
  const openingTimeError =
    hasConfirmedHours && filters.openOnDate && !isValidTimeRange(filters.openFromTime, filters.openUntilTime)
      ? 'Enter both times and choose an end time after the start time.'
      : null

  const fetchWeather = useCallback(async (target: SearchLocation) => {
    weatherRequest.current?.abort()
    const request = new AbortController()
    weatherRequest.current = request
    setWeather(null)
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
      const result = await loadWeatherForecast(target, startDate, endDate, request.signal)
      if (request.signal.aborted) return
      setWeather(result.forecast)
      setWeatherCacheMessage(result.cacheMessage ?? (result.freshness === 'stale'
        ? 'Showing a stale forecast because the weather service could not refresh it.'
        : result.freshness === 'cached' ? 'Showing a cached forecast.' : null))
    } catch {
      if (!request.signal.aborted) setWeatherMessage('Weather unknown. The forecast could not be loaded.')
    } finally {
      if (!request.signal.aborted) setWeatherLoading(false)
    }
  }, [demoMode])

  const runSearch = useCallback(async (savedSearch?: SavedSearch, selectedLocation?: SearchLocation, selectedFilters?: SearchFilters, forceRefresh = false, useGeoapifyForSearch = useGeoapify) => {
    const activeLocation = selectedLocation ?? (savedSearch
      ? { ...savedSearch.coordinates, label: savedSearch.locationText, countryCode: savedSearch.countryCode }
      : location)
    const activeFilters = selectedFilters ?? (savedSearch ? filtersFromSavedSearch(savedSearch) : filters)
    if (!activeLocation || !isValidCoordinates(activeLocation)) {
      setSearchError('Choose a location before searching for activities.')
      return
    }
    if (hasConfirmedHours && activeFilters.openOnDate && !isValidTimeRange(activeFilters.openFromTime, activeFilters.openUntilTime)) {
      setSearchError('Enter both opening-hours filter times and choose an end time after the start time.')
      return
    }
    if (!validSearchRadius(activeFilters.radius, activeFilters.distanceUnit, demoMode)) {
      const message = radiusLimitMessage(activeFilters.distanceUnit, demoMode)
      setRadiusError(message)
      if (savedSearch) {
        setFilters((current) => ({ ...activeFilters, radius: current.distanceUnit === activeFilters.distanceUnit
          ? current.radius
          : activeFilters.distanceUnit === 'miles' ? 10 : metersToKilometers(milesToMeters(10)) }))
        setRadiusDraft(String(activeFilters.radius))
        setLocation(activeLocation)
        setLocationQuery(activeLocation.label)
        geocodeRequest.current?.abort()
        activityRequest.current?.abort()
        setIsGeocoding(false)
        setIsSearching(false)
        setLocationError(null)
        setLocationMatches([])
        setDataset(null)
        setSearchError('This saved radius exceeds the live search limit. Choose a smaller radius and search again.')
        setFiltersOpen(true)
      }
      return
    }
    if (radiusError && !savedSearch && !selectedFilters) {
      setSearchError('Fix the search radius before searching.')
      return
    }

    const center = locationKey(activeLocation)
    const newLocation = !location || locationKey(location) !== center
    const query = activeFilters.activitySearchText.trim()
    const cacheKey = placeCacheKey(center, useGeoapifyForSearch, query)
    const buffer = useGeoapifyForSearch ? 0 : milesToMeters(5)
    const requestRadius = radiusToMeters(activeFilters.radius, activeFilters.distanceUnit) + buffer
    const cached = activityCache.current.get(cacheKey)
    const requiredRadius = Math.min(radiusToMeters(activeFilters.radius, activeFilters.distanceUnit), maximumOverpassRadius)
    const placesKey = JSON.stringify([cacheKey, requiredRadius])
    if (pendingPlacesKey.current === placesKey && !activityRequest.current?.signal.aborted) return
    geocodeRequest.current?.abort()
    setIsGeocoding(false)
    activityRequest.current?.abort()
    const request = new AbortController()
    activityRequest.current = request
    pendingPlacesKey.current = ''
    const cacheCoversSearch = cached && cached.effectiveRadiusMeters >= requiredRadius && cached.failedQueryCount === 0

    setLocationError(null)
    setLocationMatches([])
    setLocation(activeLocation)
    setLocationQuery(activeLocation.label)
    setFilters(activeFilters)
    setRadiusDraft(String(activeFilters.radius))
    setRadiusError(null)
    setSearchError(null)
    setSelectedPlaceId(null)
    if (newLocation || useGeoapifyForSearch !== useGeoapify) setDataset(null)
    if (newLocation || !weatherRequest.current) void fetchWeather(activeLocation)

    if (demoMode) {
      setDataset({ query, center, requestRadius, places: DEMO_PLACES[activeLocation.label] ?? [],
        coveragePartial: false, failedQueryCount: 0, effectiveRadiusMeters: requestRadius })
      setIsSearching(false)
      return
    }
    const shrinkingCachedSearch = cached && dataset === cached &&
      requiredRadius < cached.requestRadius - buffer && requiredRadius <= cached.effectiveRadiusMeters
    if (!forceRefresh && (cacheCoversSearch || shrinkingCachedSearch)) {
      setDataset(cached)
      setIsSearching(false)
      return
    }

    pendingPlacesKey.current = placesKey
    setIsSearching(true)
    try {
      const searchPlaces = async (geoapify: boolean) => {
        const providerRadius = geoapify ? requestRadius : radiusToMeters(activeFilters.radius, activeFilters.distanceUnit) + milesToMeters(5)
        const search = geoapify ? searchGeoapify : searchOpenStreetMap
        const response = await search({ center: activeLocation, radiusMeters: Math.min(providerRadius, maximumOverpassRadius),
          distribute: geoapify, activityQuery: geoapify ? undefined : query || undefined }, request.signal)
        return { ...response, center, query, requestRadius: providerRadius }
      }

      let usedGeoapify = useGeoapifyForSearch
      let next
      try {
        next = await searchPlaces(usedGeoapify)
      } catch (primaryError) {
        if (!usedGeoapify || request.signal.aborted) throw primaryError
        try {
          next = await searchPlaces(false)
          usedGeoapify = false
        } catch {
          throw primaryError
        }
      }
      if (request.signal.aborted) return
      if (usedGeoapify !== useGeoapifyForSearch) setPreferGeoapify(false)
      const actualCacheKey = placeCacheKey(center, usedGeoapify, query)
      const cache = activityCache.current
      cache.delete(actualCacheKey)
      cache.set(actualCacheKey, next)
      if (cache.size > 12) cache.delete(cache.keys().next().value!)
      setDataset(next)
    } catch (error) {
      if (!request.signal.aborted) setSearchError(error instanceof Error ? error.message : 'Nearby activities could not be loaded.')
    } finally {
      if (activityRequest.current === request) {
        pendingPlacesKey.current = ''
        if (!request.signal.aborted) setIsSearching(false)
      }
    }
  }, [dataset, demoMode, fetchWeather, filters, useGeoapify, hasConfirmedHours, location, radiusError])

  useEffect(() => {
    if (!initialSearch || restoredSearchId.current === initialSearch.id) {
      return
    }
    const start = setTimeout(() => {
      restoredSearchId.current = initialSearch.id
      const localCurrency = currencyForCountry(initialSearch.countryCode)
      if (localCurrency) onSelectCurrency(localCurrency)
      void runSearch(initialSearch)
      onRestoreComplete?.()
    }, 0)
    return () => clearTimeout(start)
  }, [initialSearch, onRestoreComplete, onSelectCurrency, runSearch])

  async function resolveLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = locationQuery.trim()
    const queryKey = query.toLocaleLowerCase()
    if (queryKey && pendingLocationQuery.current === queryKey && !geocodeRequest.current?.signal.aborted) return
    geocodeRequest.current?.abort()
    setLocationError(null)
    setLocationMatches([])
    if (!query) {
      setIsGeocoding(false)
      setLocationError('Enter a place name, address, or postal code.')
      return
    }

    activityRequest.current?.abort()
    setIsSearching(false)
    const request = new AbortController()
    geocodeRequest.current = request
    pendingLocationQuery.current = queryKey
    setIsGeocoding(true)
    try {
      const matches = demoMode ? searchDemoLocations(query) : await geocodeLocation(query, request.signal)
      if (request.signal.aborted) return
      if (!matches.length) {
        setLocationError(demoMode ? 'No Demo location matches. Choose a bundled location.' :
          'Location not found. Your previous location has not changed.')
        return
      }
      if (matches.length > 1) {
        setLocationMatches(matches)
        return
      }
      chooseLocation(matches[0])
    } catch (error) {
      if (!request.signal.aborted) setLocationError(error instanceof Error ? error.message : 'Location search failed. Please retry.')
    } finally {
      if (geocodeRequest.current === request) {
        pendingLocationQuery.current = ''
        if (!request.signal.aborted) setIsGeocoding(false)
      }
    }
  }

  function chooseLocation(match: SearchLocation) {
    const localCurrency = currencyForCountry(match.countryCode)
    if (localCurrency) onSelectCurrency(localCurrency)
    // Search the newly selected place even if a previous filter draft was invalid.
    const current = latestFilters.current
    const validFilters = isValidTimeRange(current.openFromTime, current.openUntilTime)
      ? current : { ...current, openFromTime: '', openUntilTime: '' }
    void runSearch(undefined, match, validFilters)
  }

  function updateRadiusDraft(value: string) {
    setRadiusDraft(value)
    const parsed = Number(value)
    if (!value || !validSearchRadius(parsed, filters.distanceUnit, demoMode)) {
      setRadiusError(radiusLimitMessage(filters.distanceUnit, demoMode))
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
    const maximum = demoMode ? Infinity : unit === 'miles' ? metersToMiles(maximumOverpassRadius) : metersToKilometers(maximumOverpassRadius)
    const rounded = Math.min(maximum, Math.max(0.1, Number(converted.toFixed(9))))
    setFilters((current) => ({ ...current, distanceUnit: unit, radius: rounded }))
    setRadiusDraft(String(rounded))
    setRadiusError(null)
  }

  function saveCurrentSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (radiusError) {
      setSaveMessage('Enter a supported radius before saving this search.')
      return
    }
    if (!location) {
      setSaveMessage('Choose and confirm a location before saving this search.')
      return
    }
    const name = searchName.trim()
    if (!name) {
      setSaveMessage('Add a name for this saved search.')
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
      countryCode: location.countryCode,
      coordinates: { latitude: location.latitude, longitude: location.longitude },
      activitySearchText: filters.activitySearchText.trim() || undefined,
      radius: filters.radius,
      distanceUnit: filters.distanceUnit,
      categoryIds: filters.categoryIds ?? [],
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
    setLocation({ ...search.coordinates, label: search.locationText, countryCode: search.countryCode })
    setLocationQuery(search.locationText)
    setFilters(filtersFromSavedSearch(search))
    setRadiusDraft(String(search.radius))
    setRadiusError(null)
    const localCurrency = currencyForCountry(search.countryCode)
    if (localCurrency) onSelectCurrency(localCurrency)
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
      description: placeToSave.description,
      regularOpeningHours: placeToSave.regularOpeningHours,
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
        <aside className="explore-sidebar" aria-label="Location, forecast, and saved-search controls">
          <section
            aria-label="Location, forecast, and saved-search controls"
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
                <button className="primary-button" type="submit"
                  disabled={isGeocoding && pendingLocationQuery.current === locationQuery.trim().toLocaleLowerCase()}>
                  Find
                </button>
              </div>
              {demoMode && (
                <datalist id="demo-location-options">
                  {DEMO_LOCATIONS.map((item) => <option key={item.label} value={item.label} />)}
                </datalist>
              )}
            </form>

            {isGeocoding && <p role="status">Finding location…</p>}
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

            <WeatherPanel timeFormat={timeFormat}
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
                    Boolean(openingTimeError)
                  }
                  type="submit"
                >
                  Save search
                </button>
              </div>
              {saveMessage && <p className="inline-status" role="status">{saveMessage}</p>}
            </form>
          </section>

          <section
            aria-labelledby="saved-searches-heading"
            className="explore-saved-searches"
          >
            <div className="section-heading-row">
              <h2 id="saved-searches-heading">Saved searches</h2>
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
          </section>
        </aside>

        <section className={`map-column${mobileResultsView === 'list' ? ' is-list-view' : ''}`} aria-label="Activity map and results">
          <div className="explore-mobile-view-controls" role="group" aria-label="Explore map and list view">
            <button type="button" aria-pressed={mobileResultsView === 'map'}
              onClick={() => setMobileResultsView('map')}>Map</button>
            <button type="button" aria-pressed={mobileResultsView === 'list'}
              onClick={() => setMobileResultsView('list')}>List</button>
          </div>
          <div className="map-display">
            <ActivityMap
              demo={demoMode}
              center={location}
              distanceUnit={filters.distanceUnit}
              onSelectPlace={setSelectedPlaceId}
              places={filteredPlaces}
              radiusMeters={radiusMeters}
              selectedPlaceId={selectedPlaceId}
            />
            <p className="map-caption">
              {location
                ? `Requested search area: ${filters.radius} ${filters.distanceUnit} around ${location.label}`
                : 'Map centered on Provo, Utah. Search a location to move the map and find activities.'}
            </p>
            {places.length > 0 && (
              <p className="provider-disclosure">
                Ratings and prices are shown when a source provides them. Results and provider offers may be incomplete.
              </p>
            )}
          </div>

          <section className="activity-results" aria-labelledby="activity-results-heading">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">PLACES TO CONSIDER</p>
                <h2 id="activity-results-heading">Activity results</h2>
              </div>
              <span className="section-count">{filteredPlaces.length} places</span>
            </div>
            {filteredPlaces.length > 0 && (
              <p className="field-note">Numbered pins match the activity results below.</p>
            )}
            {searchError && <p className="inline-error" role="alert">{searchError}
              {dataset && ' Showing results from the last successful search for this location.'}</p>}
            {(searchError || Boolean(dataset?.failedQueryCount)) && location && (
              <button className="secondary-button"
                onClick={() => void runSearch(undefined, location, filters, true)} type="button">
                Retry activity search
              </button>
            )}
            {!demoMode && <div className="field-note">
              {useGeoapify ? <><a href="https://www.geoapify.com/">Powered by Geoapify</a>
                {' · '}<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></> :
                <>Overpass fallback · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></>}
              {geoapifyKey && <>{' · '}<button className="text-button" type="button" disabled={Boolean(location && radiusError)}
                onClick={() => {
                  setPreferGeoapify(!useGeoapify)
                  if (location) void runSearch(undefined, location, filters, false, !useGeoapify)
                }}>
                {useGeoapify ? 'Use Overpass fallback' : 'Use Geoapify'}
              </button></>}
            </div>}
            {location && dataset && !demoMode && <p className="field-note">
              Requested radius: {filters.radius} {filters.distanceUnit}. Provider query radius:{' '}
              {formatDistance(dataset.effectiveRadiusMeters, filters.distanceUnit)}.
              {useGeoapify ? ' Showing a selection of places.' : ' Coverage may vary within this area.'}
            </p>}
            {useGeoapify && dataset?.resultLimitReached && <p className="field-note">Result limit reached. More places may be available in this area.</p>}
            {coveragePartial && (!useGeoapify || Boolean(dataset?.failedQueryCount)) && (
              <p className="partial-coverage" role="status">
                {dataset?.failedQueryCount
                  ? 'The provider could not complete the full search. Showing partial live results.'
                  : 'Some areas could not be searched or a provider result limit was reached. Results show partial coverage.'}
              </p>
            )}
            {isSearching && <p className="inline-status" role="status">Loading activities…</p>}
            {!location && (
              <div className="empty-panel">
                <p>Choose a location and search for activities in Filter and Sort.</p>
              </div>
            )}
            {location && places.length === 0 && !isSearching && !searchError && (
              <div className="empty-panel">
                {dataset ? (
                  <>
                    <p>{coveragePartial ? 'No activities found in the returned coverage.' : `No activities found within ${filters.radius} ${filters.distanceUnit}.`}</p>
                    <p>Active filters: {filterSummary(applicableFilters)}</p>
                  </>
                ) : (
                  <p>Search for activities in Filter and Sort to see nearby places.</p>
                )}
              </div>
            )}
            {places.length > 0 && filteredPlaces.length === 0 && !isSearching && !searchError && (
              <div className="empty-panel">
                <p>No activities match the filters within {filters.radius} {filters.distanceUnit}.</p>
                <p>Try changing the activity search or other filters.</p>
              </div>
            )}
            <div className="activity-results-layout">
              {additionalPlaces.length > 0 && (
                <aside className="radius-expansion-card" aria-label="More places nearby">
                  <p className="eyebrow">MORE NEARBY</p>
                  <h3>{additionalPlaces.length} more places</h3>
                  <p>Expand your search by {formatDistance(expansionMeters, filters.distanceUnit)} to include them.</p>
                  <button className="secondary-button" disabled={isSearching} onClick={() => {
                    const nextFilters = { ...filters, radius: expandedRadius }
                    setRadiusError(null)
                    void runSearch(undefined, location ?? undefined, nextFilters)
                  }} type="button">Expand radius</button>
                </aside>
              )}
              <ul className="activity-result-list">
              {filteredPlaces.map((place, index) => (
                <li key={place.providerPlaceId}>
                  <article className={`activity-result-card${selectedPlaceId === place.providerPlaceId ? ' is-selected' : ''}`}>
                    <button
                      aria-pressed={selectedPlaceId === place.providerPlaceId}
                      className="activity-result-main"
                      onClick={() => setSelectedPlaceId(place.providerPlaceId)}
                      type="button"
                    >
                      <span className="result-category">{place.category}</span>
                      <span className="activity-result-title">
                        <span aria-hidden="true" className="activity-result-marker">
                          <span>{index + 1}</span>
                        </span>
                        <strong>{place.name}</strong>
                      </span>
                      <span>{formatDistance(place.distanceMeters, filters.distanceUnit)} · {place.address}</span>
                      {place.rating && (
                        <span>{place.rating.value.toFixed(1)} out of 5 stars · {place.rating.source}</span>
                      )}
                      {place.description && <span>{place.description}</span>}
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
                  {selectedPlaceId === place.providerPlaceId && (
                    <section className="activity-detail-panel" aria-labelledby={`activity-detail-${index}`}>
                      <div className="section-heading-row">
                        <div>
                          <p className="eyebrow">PLACE DETAILS</p>
                          <h3 id={`activity-detail-${index}`}>{place.name}</h3>
                        </div>
                        <button className="text-button" onClick={() => setSelectedPlaceId(null)} type="button">Close</button>
                      </div>
                      <p>{place.category} · {place.address}</p>
                      {place.description && <p>{place.description}</p>}
                      {place.website && <p><a href={place.website} target="_blank" rel="noreferrer">Place website</a></p>}
                      {place.openingHoursText && <p>Hours as listed by the source: {place.openingHoursText}</p>}
                      {!demoMode && place.wikidataId && <PlaceInfo key={place.wikidataId} id={place.wikidataId}
                        hasDescription={Boolean(place.description)} hasWebsite={Boolean(place.website)} />}
                      <p>Distance: {formatDistance(place.distanceMeters, filters.distanceUnit)}</p>
                      <p>Rating: {place.rating
                        ? `${place.rating.value.toFixed(1)} out of 5 stars from ${place.rating.source}`
                        : 'Rating unknown'}</p>
                      <p>Price level: {priceLevelLabel(place.priceLevel)}</p>
                      <p>Opening hours: {openingStatus(place, filters.openOnDate)}</p>
                      <p>{place.reservationRequirement ?? 'Reservation information unavailable'}</p>
                      <h4>Activity offers</h4>
                      {place.providerOffers.length === 0 ? (
                        <p>Ticket prices unavailable.</p>
                      ) : (
                        <ul className="offer-list">
                          {place.providerOffers.map((offer) => <li key={offer.id}><QuoteDetails offer={offer} /></li>)}
                        </ul>
                      )}
                      <p className="disclosure-copy">Offers shown are not exhaustive. Quotes may change and are not a checkout guarantee.</p>
                      <button className="secondary-button" onClick={() => onSchedule(savedActivities.find((item) =>
                        item.placesProviderId === place.providerPlaceId) ?? toSavedActivity(place))} type="button">Add to a plan</button>
                    </section>
                  )}
                </li>
              ))}
              </ul>
            </div>
          </section>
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
                        const next = { ...filters, radius: value }
                        setFilters(next)
                        setRadiusDraft(String(value))
                        setRadiusError(null)
                        if (location && !demoMode && radiusToMeters(value, filters.distanceUnit) >
                          (dataset?.effectiveRadiusMeters ?? 0)) void runSearch(undefined, location, next)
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
                  min={0.1}
                  max={demoMode ? (filters.distanceUnit === 'miles' ? 3000 : 4828.032) :
                    (filters.distanceUnit === 'miles' ? metersToMiles(maximumOverpassRadius) : metersToKilometers(maximumOverpassRadius))}
                  step="any"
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
              {useGeoapify && dataset && !isSearching && !radiusError && radiusMeters > dataset.effectiveRadiusMeters && (
                <p className="field-note">Select Search activities to look farther out.</p>
              )}
            </fieldset>

            <fieldset>
              <legend>Activity search</legend>
              <input
                aria-label="Activity search"
                id="activity-search"
                onChange={(event) => setFilters((current) => ({
                  ...current,
                  activitySearchText: event.target.value,
                }))}
                placeholder="Museums, hiking, live music…"
                value={filters.activitySearchText}
              />
              <p className="field-note">{useGeoapify ? 'Filter nearby places by name or type.' :
                'Search activity names and types. Leave blank to show nearby places.'}</p>
            </fieldset>

            {hasRatings && (
              <fieldset className="filter-section">
                <legend>Rating</legend>
                <p id="rating-availability" className="field-note">Unknown ratings are listed separately from known values.</p>
                <label htmlFor="minimum-rating">Minimum rating</label>
                <select
                  id="minimum-rating" aria-describedby="rating-availability"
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
              </fieldset>
            )}

            {(hasPriceLevels || hasQuotes) && (
              <fieldset className="filter-section">
                <legend>Pricing</legend>
                <label htmlFor="maximum-price-level">Maximum price level</label>
                <select
                  id="maximum-price-level" disabled={!hasPriceLevels}
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    maximumPriceLevel: event.target.value ? Number(event.target.value) as 0 | 1 | 2 | 3 | 4 : null,
                  }))}
                  value={filters.maximumPriceLevel ?? ''}
                >
                  <option value="">Any price level</option>
                  {[0, 1, 2, 3, 4].map((level) => <option key={level} value={level}>{priceLevelLabel(level as 0 | 1 | 2 | 3 | 4)}</option>)}
                </select>

                <label htmlFor="maximum-exact-price">Maximum exact ticket price per person ({displayRate(currencies, displayCurrency) ? displayCurrency : 'USD'})</label>
                <input
                  id="maximum-exact-price" disabled={!hasQuotes}
                  max={displayRate(currencies, displayCurrency)
                    ? 1000 * (displayRate(currencies, displayCurrency)?.unitsPerUnit ?? 1)
                    : 1000}
                  min="0"
                  onChange={(event) => setFilters((current) => ({
                    ...current,
                    maximumExactPriceUsdPerPerson: event.target.value === '' ? null :
                      displayToUsd(Number(event.target.value), currencies, displayCurrency) ?? Number(event.target.value),
                  }))}
                  placeholder="No limit"
                  step={10 ** -(new Intl.NumberFormat(undefined, {
                    style: 'currency',
                    currency: displayRate(currencies, displayCurrency) ? displayCurrency : 'USD',
                  }).resolvedOptions().maximumFractionDigits ?? 2)}
                  type="number"
                  value={filters.maximumExactPriceUsdPerPerson === null ? '' :
                    formatCurrencyInput(
                      usdToDisplay(filters.maximumExactPriceUsdPerPerson, currencies, displayCurrency) ??
                        filters.maximumExactPriceUsdPerPerson,
                      displayRate(currencies, displayCurrency) ? displayCurrency : 'USD',
                    )}
                />
                {filters.maximumExactPriceUsdPerPerson !== null && <p className="field-note"><DisplayPrice usd={filters.maximumExactPriceUsdPerPerson} /> per person</p>}
                <p className="field-note">{hasQuotes ? 'Starting prices and unknown offers follow the unknown-price setting.' :
                  'Exact ticket price filtering is unavailable. Unknown prices do not mean free.'}
                  {!hasPriceLevels && ' The source did not provide venue price levels.'}</p>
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
              </fieldset>
            )}

            {providerNames.length > 0 && (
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
            )}

            {hasConfirmedHours && (
              <fieldset className="filter-section">
                <legend>Opening date</legend>
                <label className="filter-checkbox">
                  <input
                    checked={applicableFilters.openOnDate !== null}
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
              </fieldset>
            )}

            {places.length > 0 && (!hasRatings || !hasPriceLevels && !hasQuotes || !hasConfirmedHours) && (
              <p className="field-note">Rating, price and opening-date filters appear when results include matching data.</p>
            )}

            <label htmlFor="activity-category">Activity category</label>
            <select id="activity-category" value={filters.categoryIds?.[0] ?? ''} onChange={(event) => {
              const category = event.target.value
              setFilters((current) => ({ ...current, categoryIds: category ? [category] : [] }))
            }}>
              <option value="">All categories</option>
              {filters.categoryIds?.filter((id) => !categories.some(([category]) => category === id)).map((id) =>
                <option key={id} value={id}>{id.replaceAll('_', ' ')}</option>)}
              {categories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>

            <label htmlFor="sort-results">Sort by</label>
            <select
              id="sort-results"
              onChange={(event) => setFilters((current) => ({
                ...current,
                sortBy: event.target.value as SearchFilters['sortBy'],
              }))}
              value={applicableFilters.sortBy}
            >
              <option value="closest">Closest</option>
              <option value="alphabetical">Name (A–Z)</option>
              <option value="category">Category</option>
              {hasRatings && <option value="highest-rated">Highest rated</option>}
              {hasPriceLevels && <option value="lowest-price-level">Lowest price level</option>}
              {hasQuotes && <option value="lowest-exact-price">Lowest exact ticket price</option>}
            </select>
            {useGeoapify && dataset && <p className="field-note" role="status">
              {filteredPlaces.length} places match these filters
            </p>}
            <button
              className="secondary-button"
              onClick={() => {
                setFilters(defaultFilters)
                setRadiusDraft(String(defaultFilters.radius))
                setRadiusError(null)
                if (location) void runSearch(undefined, location, defaultFilters)
              }}
              type="button"
            >
              Reset filters
            </button>
            <button
              className="primary-button"
              disabled={
                !location ||
                (isSearching && pendingPlacesKey.current === JSON.stringify([
                  placeCacheKey(locationKey(location), useGeoapify, filters.activitySearchText),
                  Math.min(radiusMeters, maximumOverpassRadius),
                ])) ||
                Boolean(radiusError) ||
                Boolean(openingTimeError)
              }
              onClick={() => {
                setFiltersOpen(false)
                void runSearch()
              }}
              type="button"
            >
              Search activities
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

    </div>
  )
}

function filtersFromSavedSearch(search: SavedSearch): SearchFilters {
  return {
    categoryIds: search.categoryIds.filter((id) => id !== 'other'),
    radius: search.radius,
    distanceUnit: search.distanceUnit,
    activitySearchText: search.activitySearchText ??
      (search.categoryIds.includes('other') ? search.otherCategoryText ?? '' : ''),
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


function priceLevelLabel(level: 0 | 1 | 2 | 3 | 4 | undefined): string {
  const labels = ['Free', 'Inexpensive', 'Moderate', 'Expensive', 'Very expensive']
  return level === undefined ? 'Price level unknown' : labels[level]
}

function filterSummary(filters: SearchFilters): string {
  const active = [
    filters.activitySearchText.trim()
      ? `activity search: ${filters.activitySearchText.trim()}`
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


function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function addDays(date: Date, count: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + count)
  return result
}
