import { useState } from 'react'
import './App.css'
import { APP_TABS, type AppState, type AppTab, type SavedSearch } from './domain/models'
import { createDemoWorkspace } from './demo/demo-data'
import { ExplorePage } from './pages/ExplorePage'
import { SavedPage } from './pages/SavedPage'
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
  const [loadResult] = useState(loadAppState)
  const [appState, setAppState] = useState<AppState>(() =>
    loadResult.status === 'ready' ? loadResult.state : createInitialAppState(),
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
  const currentPage = pageContent[appState.selectedTab]
  const workspace = appState.demoMode ? demoWorkspace : appState

  function updateAppState(nextState: AppState) {
    setAppState(nextState)
    if (loadResult.status !== 'ready') {
      return
    }

    const result = saveAppState(nextState)
    setStorageMessage(result.success ? null : result.message)
  }

  function updateWorkspace(patch: Partial<Pick<
    AppState,
    'savedSearches' | 'savedActivities' | 'lists' | 'measurementSystem'
  >>) {
    if (appState.demoMode) {
      setDemoWorkspace((current) => ({ ...current, ...patch }))
      return
    }

    updateAppState({ ...appState, ...patch })
  }

  function selectTab(tab: AppTab) {
    if (appState.selectedTab !== tab) {
      updateAppState({ ...appState, selectedTab: tab })
    }
  }

  function restoreSavedSearch(search: SavedSearch) {
    setPendingSavedSearch(search)
    selectTab('Explore')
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
          onEnableDemo={() => updateAppState({ ...appState, demoMode: true })}
          onNavigateToSaved={() => selectTab('Saved')}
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
          onRestoreSearch={restoreSavedSearch}
          onUpdate={updateWorkspace}
          searches={workspace.savedSearches}
        />
      )
    }

    return (
      <section className="foundation-card" aria-labelledby="foundation-title">
        <div className="foundation-card-topline">
          <span className="foundation-stamp" aria-hidden="true">NM</span>
          <span className="foundation-label">Coming in the next build step</span>
        </div>
        <h2 id="foundation-title">One trip, all the pieces in reach.</h2>
        <p className="foundation-description">
          {appState.selectedTab === 'Plan'
            ? 'Calendar scheduling, trip comparison, and provider-price planning are the next part of the build.'
            : 'Trip maps, day-by-day routes, and applied route suggestions are planned for a later build step.'}
        </p>
        <div className="foundation-details">
          <div>
            <span className="detail-label">Workspace</span>
            <span className="detail-value">Explore · Saved · Plan · Trip</span>
          </div>
          <div>
            <span className="detail-label">Data approach</span>
            <span className="detail-value">Browser storage when available</span>
          </div>
          <div>
            <span className="detail-label">Live services</span>
            <span className="detail-value">Connected in later steps</span>
          </div>
        </div>
      </section>
    )
  }

  return (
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
          <span className="local-first-badge">
            <span aria-hidden="true" className="status-dot" />
            Local-first planning
          </span>
          <button
            aria-pressed={appState.demoMode}
            className={appState.demoMode ? 'demo-toggle is-active' : 'demo-toggle'}
            onClick={() => updateAppState({ ...appState, demoMode: !appState.demoMode })}
            type="button"
          >
            {appState.demoMode ? 'Exit Demo' : 'Try Demo'}
          </button>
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
        {appState.demoMode && (appState.selectedTab === 'Explore' || appState.selectedTab === 'Saved') && (
          <p className="demo-mode-indicator">Demo data is active for this tab.</p>
        )}
        <section
          aria-labelledby="page-title"
          className={appState.selectedTab === 'Explore' ? 'page-introduction explore-page-introduction' : 'page-introduction'}
        >
          <p className="eyebrow">{currentPage.eyebrow}</p>
          <h1 id="page-title">{currentPage.title}</h1>
          <p className="page-description">{currentPage.description}</p>
        </section>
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
  )
}

export default App
