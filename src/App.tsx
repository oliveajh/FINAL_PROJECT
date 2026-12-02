import { useState } from 'react'
import './App.css'
import { APP_TABS, type AppState, type AppTab } from './domain/models'
import {
  createInitialAppState,
  loadAppState,
  saveAppState,
} from './storage/app-state'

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
  const currentPage = pageContent[appState.selectedTab]

  function updateAppState(nextState: AppState) {
    setAppState(nextState)
    if (loadResult.status !== 'ready') {
      return
    }

    const result = saveAppState(nextState)
    setStorageMessage(result.success ? null : result.message)
  }

  function selectTab(tab: AppTab) {
    if (appState.selectedTab === tab) {
      return
    }

    updateAppState({ ...appState, selectedTab: tab })
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <button
          className="brand"
          onClick={() => selectTab('Explore')}
          type="button"
          aria-label="Near Me home"
        >
          <span className="brand-mark" aria-hidden="true">NM</span>
          <span className="brand-copy">
            <span className="brand-name">Near Me</span>
            <span className="brand-tagline">A thoughtful way to get there</span>
          </span>
        </button>
        <span className="local-first-badge">
          <span className="status-dot" aria-hidden="true" />
          Local-first planning
        </span>
      </header>

      <nav className="main-navigation" aria-label="Main navigation">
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

      <main className="page-container" id="page-content">
        {storageMessage && (
          <p className="storage-message" role="status">
            {storageMessage}
          </p>
        )}

        <section className="page-introduction" aria-labelledby="page-title">
          <p className="eyebrow">{currentPage.eyebrow}</p>
          <h1 id="page-title">{currentPage.title}</h1>
          <p className="page-description">{currentPage.description}</p>
        </section>

        <section className="foundation-card" aria-labelledby="foundation-title">
          <div className="foundation-card-topline">
            <span className="foundation-stamp" aria-hidden="true">NM</span>
            <span className="foundation-label">The foundation is in place</span>
          </div>
          <h2 id="foundation-title">One trip, all the pieces in reach.</h2>
          <p className="foundation-description">
            This first build establishes the app shell, navigation, local data
            structure, and service boundaries. Maps, provider data, calendars,
            and planning tools will be connected in their upcoming build steps.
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
              <span className="detail-value">Not connected yet</span>
            </div>
          </div>
        </section>

        <p className="build-note">
          You are viewing the foundation build. No external API requests are made.
        </p>
      </main>
    </div>
  )
}

export default App
