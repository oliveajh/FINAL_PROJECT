import { useEffect, useState } from 'react'
import './App.css'
import { APP_TABS, type AppState, type AppTab, type SavedActivity, type SavedSearch } from './domain/models'
import { createDemoPlans, createDemoWorkspace } from './demo/demo-data'
import { ExplorePage } from './pages/ExplorePage'
import { PlanPage, type PlanningState } from './pages/PlanPage'
import { CurrencyContext } from './components/currency-context'
import { BackupRestorePanel } from './components/BackupRestorePanel'
import { demoCurrencies, displayRate, loadCurrencies, usdCurrency } from './services/pricing'
import { SavedPage } from './pages/SavedPage'
import { TripPage, type TripState } from './pages/TripPage'
import {
  createInitialAppState,
  loadAppState,
  saveAppState,
} from './storage/app-state'

type DemoWorkspace = ReturnType<typeof createDemoWorkspace> & {
  measurementSystem: 'us' | 'metric'
}

type LayoutMode = 'computer' | 'phone'

const pageContent: Record<AppTab, { eyebrow: string; title: string; description: string }> = {
  Explore: {
    eyebrow: 'DISCOVER',
    title: 'Find somewhere worth going.',
    description: 'Search nearby places, compare activity options, and see the weather before you decide.',
  },
  Saved: {
    eyebrow: 'COLLECT',
    title: 'Keep good ideas close.',
    description: 'Save places, searches, and lists to return to when you are ready to plan.',
  },
  Plan: {
    eyebrow: 'ARRANGE',
    title: 'Make the days fit.',
    description: 'Bring saved activities into a calendar and compare possible versions of your trip.',
  },
  Trip: {
    eyebrow: 'GO',
    title: 'See the day take shape.',
    description: 'View your selected plan on a map and consider route options between stops.',
  },
}

function App() {
  const [loadResult, setLoadResult] = useState(loadAppState)
  const [appState, setAppState] = useState<AppState>(() =>
    loadResult.status === 'ready' ? { ...loadResult.state, demoMode: false } : createInitialAppState(),
  )
  const [storageMessage, setStorageMessage] = useState(
    loadResult.status === 'error' ? loadResult.message : null,
  )
  const [demoWorkspace, setDemoWorkspace] = useState<DemoWorkspace>(() => ({
    ...createDemoWorkspace(),
    measurementSystem: 'us',
  }))
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() =>
    window.matchMedia('(max-width: 640px)').matches ? 'phone' : 'computer',
  )
  const [pendingSavedSearch, setPendingSavedSearch] = useState<SavedSearch | null>(null)
  const [pendingActivity, setPendingActivity] = useState<SavedActivity | null>(null)
  const [demoPlans] = useState(createDemoPlans)
  const [liveCurrencies, setLiveCurrencies] = useState(usdCurrency)
  const [currencyMessage, setCurrencyMessage] = useState<string | null>(null)
  const [currencyQuery, setCurrencyQuery] = useState('')
  const planning = appState.demoMode
    ? { ...appState, ...(appState.demoPlanning ?? { plans: demoPlans, selectedPlanId: null, selectedCalendarDate: null }) }
    : appState
  const currencies = appState.demoMode ? demoCurrencies : liveCurrencies
  const currencyNames = new Intl.DisplayNames(undefined, { type: 'currency' })
  const currencyOptions = [...new Set([...currencies.currencies, appState.displayCurrency])]
  const currencySearchMatches = currencyQuery.trim()
    ? currencyOptions.filter((code) =>
      `${code} ${currencyNames.of(code) ?? code}`.toLowerCase().includes(currencyQuery.trim().toLowerCase()),
    ).slice(0, 6)
    : []
  useEffect(() => {
    if (appState.demoMode) return
    let active = true
    void loadCurrencies().then((result) => {
      if (active) {
        setLiveCurrencies(result)
        setCurrencyMessage(null)
      }
    }).catch((error: unknown) => {
      if (active) {
        setCurrencyMessage(error instanceof Error
          ? `Display currency rates could not be loaded: ${error.message}`
          : 'Display currency rates could not be loaded.')
      }
    })
    return () => { active = false }
  }, [appState.demoMode])
  const currentPage = pageContent[appState.selectedTab]
  const workspace = appState.demoMode ? demoWorkspace : appState

  function updateAppState(nextState: AppState, action = 'app data') {
    setAppState(nextState)
    if (loadResult.status !== 'ready') {
      return
    }

    const result = saveAppState(nextState.demoMode ? { ...nextState, demoMode: false } : nextState)
    setStorageMessage(result.success ? null : `Could not save ${action}. ${result.message}`)
  }

  function restoreAppState(nextState: AppState) {
    const result = saveAppState(nextState)
    if (!result.success) {
      setStorageMessage(`Could not restore the backup. ${result.message}`)
      return result
    }

    setAppState(nextState)
    setLoadResult({ status: 'ready', state: nextState })
    setStorageMessage(null)
    return result
  }

  function resetAppData() {
    const initialState = createInitialAppState()
    const result = saveAppState(initialState)
    if (!result.success) {
      setStorageMessage(`Could not reset app data. ${result.message}`)
      return result
    }

    setAppState(initialState)
    setLoadResult({ status: 'ready', state: initialState })
    setDemoWorkspace({ ...createDemoWorkspace(), measurementSystem: 'us' })
    setPendingSavedSearch(null)
    setPendingActivity(null)
    setStorageMessage(null)
    return result
  }

  function updateWorkspace(patch: Partial<Pick<
    AppState,
    'savedSearches' | 'savedActivities' | 'lists' | 'measurementSystem'
  >>) {
    if (appState.demoMode) {
      setDemoWorkspace((current) => ({ ...current, ...patch }))
      return
    }

    updateAppState({ ...appState, ...patch }, 'saved data and preferences')
  }

  function selectTab(tab: AppTab) {
    if (appState.selectedTab === tab && (tab !== 'Trip' ||
      planning.plans.some((plan) => plan.id === planning.selectedPlanId))) return

    const next = { ...appState, selectedTab: tab }
    if (tab === 'Trip') {
      const selectedPlan = planning.plans.find((plan) => plan.id === planning.selectedPlanId) ?? planning.plans[0]
      if (selectedPlan) {
        if (appState.demoMode) {
          next.demoPlanning = {
            plans: planning.plans,
            selectedPlanId: selectedPlan.id,
            selectedCalendarDate: planning.selectedCalendarDate,
          }
        } else {
          next.selectedPlanId = selectedPlan.id
        }
      }
    }
    updateAppState(next, 'tab selection')
  }

  function restoreSavedSearch(search: SavedSearch) {
    setPendingSavedSearch(search)
    selectTab('Explore')
  }

  function updatePlanning(patch: Partial<PlanningState>) {
    if (!appState.demoMode) {
      updateAppState({ ...appState, ...patch }, 'plan changes')
      return
    }
    updateAppState({ ...appState, calendarView: patch.calendarView ?? appState.calendarView,
      timeFormat: patch.timeFormat ?? appState.timeFormat,
      calendarTombstones: patch.calendarTombstones ?? appState.calendarTombstones,
      demoPlanning: {
        plans: patch.plans ?? planning.plans,
        selectedPlanId: patch.selectedPlanId ?? planning.selectedPlanId,
        selectedCalendarDate: patch.selectedCalendarDate ?? planning.selectedCalendarDate,
      },
    })
  }

  function updateTrip(patch: Partial<TripState>) {
    if (!appState.demoMode) {
      updateAppState({ ...appState, ...patch })
      return
    }
    updateAppState({
      ...appState,
      calendarTombstones: patch.calendarTombstones ?? appState.calendarTombstones,
      demoPlanning: {
        plans: patch.plans ?? planning.plans,
        selectedPlanId: patch.selectedPlanId ?? planning.selectedPlanId,
        selectedCalendarDate: planning.selectedCalendarDate,
      },
    }, 'trip changes')
  }

  function scheduleActivity(activity: SavedActivity) {
    setPendingActivity(activity)
    selectTab('Plan')
  }

  function renderActivePage() {
    if (appState.selectedTab === 'Explore') {
      return (
        <ExplorePage
          demoMode={appState.demoMode}
          initialSearch={pendingSavedSearch}
          key={appState.demoMode ? 'demo' : 'live'}
          lists={workspace.lists}
          measurementSystem={workspace.measurementSystem ?? 'us'}
          timeFormat={appState.timeFormat}
          onSchedule={scheduleActivity}
          onNavigateToSaved={() => selectTab('Saved')}
          onSelectCurrency={(code) => updateAppState({ ...appState, displayCurrency: code }, 'display currency preference')}
          onRestoreComplete={() => setPendingSavedSearch(null)}
          onUpdate={updateWorkspace}
          savedActivities={workspace.savedActivities}
          savedSearches={workspace.savedSearches}
        />
      )
    }

    if (appState.selectedTab === 'Saved') {
      return (
        <SavedPage
          activities={workspace.savedActivities}
          demoMode={appState.demoMode}
          lists={workspace.lists}
          onSchedule={scheduleActivity}
          onRestoreSearch={restoreSavedSearch}
          onUpdate={updateWorkspace}
          searches={workspace.savedSearches}
        />
      )
    }

    if (appState.selectedTab === 'Plan') {
      return <PlanPage key={appState.demoMode ? 'demo' : 'live'} state={planning} activities={workspace.savedActivities}
        lists={workspace.lists} demo={appState.demoMode} pendingActivity={pendingActivity}
        onPendingHandled={() => setPendingActivity(null)} onChange={updatePlanning} onViewTrip={(plan) => {
          const plans = planning.plans.length ? planning.plans : [plan]
          updateAppState(appState.demoMode
            ? { ...appState, selectedTab: 'Trip', demoPlanning: { plans, selectedPlanId: plan.id, selectedCalendarDate: planning.selectedCalendarDate } }
            : { ...appState, selectedTab: 'Trip', plans, selectedPlanId: plan.id })
        }} />
    }

    const trip = planning.plans.find((plan) => plan.id === planning.selectedPlanId) ?? planning.plans[0]
    if (!trip) {
      return (
        <section className="trip-empty" role="status">
          <h2>No trip plan yet</h2>
          <p>Create a plan in Plan to schedule activities and see it here.</p>
          <button type="button" onClick={() => selectTab('Plan')}>Open Plan</button>
        </section>
      )
    }
    return <TripPage
      state={{
        plans: planning.plans,
        selectedPlanId: planning.selectedPlanId,
        calendarTombstones: appState.calendarTombstones,
        timeFormat: appState.timeFormat,
      }}
      demo={appState.demoMode}
      onChange={updateTrip}
      onViewPlan={() => selectTab('Plan')}
    />
  }

  return (
    <CurrencyContext.Provider value={{ code: appState.displayCurrency, catalog: currencies }}>
    <div className={`app-shell layout-mode-${layoutMode}`}>
      <header className="site-header">
        <button
          aria-label="Near Me home"
          className="brand"
          onClick={() => selectTab('Explore')}
          type="button"
        >
          <span aria-hidden="true" className="brand-mark">NM</span>
          <span className="brand-copy">
            <span className="brand-name">Near Me</span>
            <span className="brand-tagline">A thoughtful way to get there</span>
          </span>
        </button>
        <div className="header-actions">
          <button
            aria-pressed={appState.demoMode}
            className="demo-toggle"
            onClick={() => setAppState((current) => ({ ...current, demoMode: !current.demoMode }))}
            type="button"
          >
            {appState.demoMode ? 'Exit Demo' : 'Try Demo'}
          </button>
          <span className="local-first-badge">
            <span aria-hidden="true" className="status-dot" />
            Local-first planning
          </span>
        </div>
      </header>

      <nav aria-label="Main navigation" className="main-navigation">
        {APP_TABS.map((tab) => (
          <button
            aria-controls="page-content"
            aria-current={appState.selectedTab === tab ? 'page' : undefined}
            className="navigation-button"
            key={tab}
            onClick={() => selectTab(tab)}
            type="button"
          >
            {tab}
          </button>
        ))}
      </nav>

      <main
        className={appState.selectedTab === 'Explore' ? 'page-container explore-page-container' : 'page-container'}
        id="page-content"
      >
        {storageMessage && (
          <p className="storage-message" role="status">{storageMessage}</p>
        )}
        {appState.demoMode && appState.selectedTab === 'Trip' && (
          <p className="demo-mode-indicator">Demo data</p>
        )}
        <section
          aria-labelledby="page-title"
          className={appState.selectedTab === 'Explore' ? 'page-introduction explore-page-introduction' : 'page-introduction'}
        >
          <p className="eyebrow">{currentPage.eyebrow}</p>
          <h1 id="page-title">{currentPage.title}</h1>
          <p className="page-description">{currentPage.description}</p>
        </section>
        <div className="currency-controls">
          <label className="currency-search">
            Find display currency
            <input aria-controls="currency-search-results" aria-expanded={currencySearchMatches.length > 0}
              aria-autocomplete="list" type="search" value={currencyQuery}
              onChange={(event) => setCurrencyQuery(event.target.value)} placeholder="Name or code" />
          </label>
          {currencySearchMatches.length > 0 && (
            <div className="currency-search-results" id="currency-search-results" role="listbox" aria-label="Currency matches">
              {currencySearchMatches.map((code) => (
                <button key={code} role="option" aria-selected={appState.displayCurrency === code}
                  onClick={() => {
                    updateAppState({ ...appState, displayCurrency: code }, 'display currency preference')
                    setCurrencyQuery('')
                  }} type="button">
                  {code} · {currencyNames.of(code) ?? code}
                </button>
              ))}
            </div>
          )}
          <label>Display currency<select value={appState.displayCurrency} onChange={(event) => {
            updateAppState({ ...appState, displayCurrency: event.target.value }, 'display currency preference')
            setCurrencyQuery('')
          }}>{currencyOptions.map((code) => <option value={code} key={code}>{code} · {currencyNames.of(code) ?? code}</option>)}</select></label>
        </div>
        {!appState.demoMode && currencyMessage && <p className="storage-message" role="status">{currencyMessage}</p>}
        {!appState.demoMode && appState.displayCurrency !== 'USD' &&
          !displayRate(currencies, appState.displayCurrency) && (
            <p className="storage-message" role="status">
              Exchange-rate conversion to {appState.displayCurrency} is unavailable. Original currency amounts remain visible.
            </p>
          )}
        <BackupRestorePanel
          canExportCurrent={loadResult.status === 'ready'}
          onReset={resetAppData}
          onRestore={restoreAppState}
          state={appState}
        />
        {renderActivePage()}
      </main>
      <button
        aria-label={`Switch to ${layoutMode === 'computer' ? 'phone' : 'computer'} layout; currently ${layoutMode}`}
        aria-pressed={layoutMode === 'phone'}
        className={`layout-switcher layout-switcher-${layoutMode}`}
        onClick={() => setLayoutMode((current) => current === 'computer' ? 'phone' : 'computer')}
        title={`Switch to ${layoutMode === 'computer' ? 'phone' : 'computer'} layout`}
        type="button"
      >
        <svg aria-hidden="true" viewBox="0 0 42 34">
          {layoutMode === 'computer' ? (
            <>
              <rect className="phone-device-icon" height="28" rx="3" width="15" x="13.5" y="2" />
              <path className="phone-device-icon" d="M18 6h5M19 26h4" />
            </>
          ) : (
            <>
              <rect className="computer-device-icon" height="22" rx="2" width="37" x="2" y="2" />
              <path className="computer-device-icon" d="M13 30h15M20.5 24v6M9 30h23" />
            </>
          )}
        </svg>
        <span>{layoutMode === 'computer' ? 'Phone' : 'Computer'}</span>
      </button>
    </div>
    </CurrencyContext.Provider>
  )
}

export default App
