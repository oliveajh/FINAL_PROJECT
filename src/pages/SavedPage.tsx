import { useState, type FormEvent } from 'react'
import { DisplayPrice } from '../components/DisplayPrice'
import type { SavedActivity, SavedList, SavedSearch } from '../domain/models'

interface SavedPageProps {
  searches: SavedSearch[]
  activities: SavedActivity[]
  lists: SavedList[]
  demoMode: boolean
  onUpdate: (patch: {
    savedSearches?: SavedSearch[]
    savedActivities?: SavedActivity[]
    lists?: SavedList[]
  }) => void
  onSchedule: (activity: SavedActivity) => void
  onRestoreSearch: (search: SavedSearch) => void
}

export function SavedPage({
  searches,
  activities,
  lists,
  demoMode,
  onUpdate,
  onRestoreSearch,
  onSchedule,
}: SavedPageProps) {
  const [query, setQuery] = useState('')
  const [newListName, setNewListName] = useState('')
  const [editingListId, setEditingListId] = useState<string | null>(null)
  const [listNameDraft, setListNameDraft] = useState('')
  const [editingSearchId, setEditingSearchId] = useState<string | null>(null)
  const [searchNameDraft, setSearchNameDraft] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const visibleSearches = searches.filter((search) =>
    `${search.name} ${search.locationText}`.toLocaleLowerCase().includes(normalizedQuery),
  )
  const visibleActivities = activities.filter((activity) =>
    `${activity.name} ${activity.category} ${activity.address}`.toLocaleLowerCase().includes(normalizedQuery),
  )
  const visibleLists = lists.filter((list) =>
    list.name.toLocaleLowerCase().includes(normalizedQuery) ||
    list.activityIds.some((activityId) =>
      visibleActivities.some((activity) => activity.id === activityId),
    ),
  )

  function createList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newListName.trim()
    if (!name) {
      return
    }

    onUpdate({
      lists: [...lists, { id: crypto.randomUUID(), name, activityIds: [] }],
    })
    setNewListName('')
  }

  function saveListName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = listNameDraft.trim()
    if (!editingListId || !name) {
      return
    }

    onUpdate({
      lists: lists.map((list) =>
        list.id === editingListId ? { ...list, name } : list,
      ),
    })
    setEditingListId(null)
  }

  function deleteList(listId: string) {
    onUpdate({
      lists: lists.filter((list) => list.id !== listId),
      savedActivities: activities.map((activity) => ({
        ...activity,
        listIds: activity.listIds.filter((id) => id !== listId),
      })),
    })
  }

  function removeFromList(activityId: string, listId: string) {
    onUpdate({
      lists: lists.map((list) =>
        list.id === listId
          ? { ...list, activityIds: list.activityIds.filter((id) => id !== activityId) }
          : list,
      ),
      savedActivities: activities.map((activity) =>
        activity.id === activityId
          ? { ...activity, listIds: activity.listIds.filter((id) => id !== listId) }
          : activity,
      ),
    })
  }

  function removeActivity(activityId: string) {
    onUpdate({
      savedActivities: activities.filter((activity) => activity.id !== activityId),
      lists: lists.map((list) => ({
        ...list,
        activityIds: list.activityIds.filter((id) => id !== activityId),
      })),
    })
  }

  function renameSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = searchNameDraft.trim()
    if (!editingSearchId || !name) {
      return
    }

    onUpdate({
      savedSearches: searches.map((search) =>
        search.id === editingSearchId ? { ...search, name } : search,
      ),
    })
    setEditingSearchId(null)
  }

  return (
    <div className="saved-page">
      {demoMode && (
        <p className="demo-banner" role="status">
          <strong>Demo data</strong>
          <span>Changes here are temporary and separate from your saved activities and lists.</span>
        </p>
      )}

      <label className="saved-search-filter">
        <span>Find a saved place, search, or list</span>
        <input
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search saved items"
          type="search"
          value={query}
        />
      </label>

      <section className="saved-section" aria-labelledby="saved-searches-heading">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow">RETURN TO A SEARCH</p>
            <h2 id="saved-searches-heading">Saved searches</h2>
          </div>
          <span className="section-count">{visibleSearches.length} saved searches</span>
        </div>
        {visibleSearches.length === 0 ? (
          <p className="empty-copy">Save a location and its filters from Explore to find it here.</p>
        ) : (
          <ul className="saved-search-list">
            {visibleSearches.map((search) => (
              <li className="saved-search-card" key={search.id}>
                <div>
                  {editingSearchId === search.id ? (
                    <form className="inline-edit-form" onSubmit={renameSearch}>
                      <label>
                        <span className="visually-hidden">Saved search name</span>
                        <input
                          autoFocus
                          maxLength={60}
                          onChange={(event) => setSearchNameDraft(event.target.value)}
                          value={searchNameDraft}
                        />
                      </label>
                      <button className="text-button" type="submit">Save name</button>
                      <button className="text-button" onClick={() => setEditingSearchId(null)} type="button">Cancel</button>
                    </form>
                  ) : (
                    <>
                      <h3>{search.name}</h3>
                      <p>
                        {search.locationText} · {search.radius} {search.distanceUnit}
                        {search.activitySearchText ? ` · ${search.activitySearchText}` : ''}
                      </p>
                    </>
                  )}
                </div>
                <div className="saved-card-actions">
                  <button className="primary-button compact-button" onClick={() => onRestoreSearch(search)} type="button">
                    Run search
                  </button>
                  {editingSearchId !== search.id && (
                    <button
                      className="text-button"
                      onClick={() => {
                        setEditingSearchId(search.id)
                        setSearchNameDraft(search.name)
                      }}
                      type="button"
                    >
                      Rename
                    </button>
                  )}
                  <button
                    aria-label={`Delete saved search ${search.name}`}
                    className="text-button danger-text"
                    onClick={() => onUpdate({ savedSearches: searches.filter((item) => item.id !== search.id) })}
                    type="button"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="saved-section" aria-labelledby="saved-lists-heading">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow">ORGANIZE IDEAS</p>
            <h2 id="saved-lists-heading">Your lists</h2>
          </div>
          <span className="section-count">{visibleLists.length} lists</span>
        </div>
        <form className="create-list-form" onSubmit={createList}>
          <label>
            <span className="visually-hidden">New list name</span>
            <input
              maxLength={40}
              onChange={(event) => setNewListName(event.target.value)}
              placeholder="Name a new list"
              value={newListName}
            />
          </label>
          <button className="secondary-button" disabled={!newListName.trim()} type="submit">
            Create list
          </button>
        </form>
        {lists.length === 0 ? (
          <p className="empty-copy">Create a list, then save places into one or more lists from Explore.</p>
        ) : visibleLists.length === 0 ? (
          <p className="empty-copy">No lists match this search.</p>
        ) : (
          <div className="saved-list-grid">
            {visibleLists.map((list) => {
              const listNameMatches = list.name.toLocaleLowerCase().includes(normalizedQuery)
              const listActivities = activities.filter((activity) =>
                list.activityIds.includes(activity.id) &&
                (listNameMatches || visibleActivities.some((item) => item.id === activity.id)),
              )
              return (
                <article className="saved-list-card" key={list.id}>
                  <div className="saved-list-heading">
                    {editingListId === list.id ? (
                      <form className="inline-edit-form" onSubmit={saveListName}>
                        <label>
                          <span className="visually-hidden">List name</span>
                          <input
                            autoFocus
                            maxLength={40}
                            onChange={(event) => setListNameDraft(event.target.value)}
                            value={listNameDraft}
                          />
                        </label>
                        <button className="text-button" type="submit">Save</button>
                      </form>
                    ) : (
                      <>
                        <h3>{list.name}</h3>
                        <span>{listActivities.length} places</span>
                      </>
                    )}
                  </div>
                  <div className="saved-card-actions">
                    <button
                      className="text-button"
                      onClick={() => {
                        setEditingListId(list.id)
                        setListNameDraft(list.name)
                      }}
                      type="button"
                    >
                      Rename
                    </button>
                    <button
                      className="text-button danger-text"
                      onClick={() => deleteList(list.id)}
                      type="button"
                    >
                      Delete list
                    </button>
                  </div>
                  {listActivities.length === 0 ? (
                    <p className="empty-copy">No matching places in this list.</p>
                  ) : (
                    <ul className="saved-list-activities">
                      {listActivities.map((activity) => (
                        <li key={activity.id}>
                          <span>{activity.name}</span>
                          <button
                            aria-label={`Remove ${activity.name} from ${list.name}`}
                            className="text-button"
                            onClick={() => removeFromList(activity.id, list.id)}
                            type="button"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      <section className="saved-section" aria-labelledby="saved-activities-heading">
        <div className="section-heading-row">
          <div>
            <p className="eyebrow">PLACES TO COME BACK TO</p>
            <h2 id="saved-activities-heading">Saved activities</h2>
          </div>
          <span className="section-count">{visibleActivities.length} saved places</span>
        </div>
        {visibleActivities.length === 0 ? (
          <p className="empty-copy">Save a place from Explore and it will appear here.</p>
        ) : (
          <div className="saved-activity-grid">
            {visibleActivities.map((activity) => (
              <article className="saved-activity-card" key={activity.id}>
                <div className="result-category">{activity.category}</div>
                <h3>{activity.name}</h3>
                <p>{activity.address}</p>
                {activity.rating && (
                  <p>{activity.rating.value.toFixed(1)} out of 5 stars · {activity.rating.source}</p>
                )}
                <p>
                  Lists: {activity.listIds.length === 0
                    ? 'None'
                    : lists.filter((list) => activity.listIds.includes(list.id)).map((list) => list.name).join(', ')}
                </p>
                {activity.userCostEstimateUsd !== undefined && <p>Estimated activity total · <DisplayPrice usd={activity.userCostEstimateUsd} /></p>}
                <button className="text-button" type="button" onClick={() => onSchedule(activity)}>Add to a plan</button>
                <button
                  className="text-button danger-text"
                  onClick={() => removeActivity(activity.id)}
                  type="button"
                >
                  Remove saved place
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
