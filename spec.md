# Near Me: Activity Finder and Trip Planner

## Purpose

Help someone find activities near a location, save interesting places, and plan one or more possible trips. The user can compare weather-based plans, view routes by day, and save a selected plan to Google Calendar.

### Implementation assumptions

- Implementation type: a client-side web application with an optional stateless serverless proxy only for approved supplier-price and currency-rate APIs that require protected credentials. User accounts and plan storage remain entirely client-side.
- Primary build target: desktop web, with the responsive mobile behavior defined below.
- Persistence: browser local storage only. There are no user accounts or server-shared plans.
- APIs: OpenStreetMap-based Photon geocoding, Overpass place search, OpenStreetMap map tiles, OSRM public routing, optional Google Calendar OAuth, Open-Meteo, authorized activity-price providers, and a currency-rate source for USD comparisons and international display conversions. When no protected currency proxy is configured, use the public ExchangeRate-API open.er-api.com feed.
- API credentials: Core map, geocoding, nearby search, and driving-route requests do not require API keys. Public service usage limits apply. Supplier and protected currency API secrets must remain in the serverless proxy and must never be exposed in the browser or logs.
- Framework, map rendering library, and route UI may be selected by the implementer, but all required behavior in this document must be preserved.
- Use US customary units by default: miles for distance, Fahrenheit for temperature, miles per hour for wind, inches for precipitation, and US dollars for budgets and price filters. Offer metric display for measurements as an option; keep budgets and price filters in USD.
- Supported browsers: current Chrome, Edge, Firefox, and Safari.
- Local data may be cleared only when the user requests a reset or clears browser storage. It must not expire or be silently discarded after a refresh.

### Data model

The browser stores versioned JSON under local storage. The implementer may use one or several storage keys, but the following entities must retain the stated fields.

### Saved Search

- Unique ID
- Name
- Location text
- Location latitude and longitude, in decimal degrees
- Optional activity-search text
- Radius, in miles or kilometers
- Distance unit
- Category IDs
- Minimum rating
- Maximum price level
- Maximum exact per-person price, as a USD equivalent
- Price-provider selection
- Unknown price information inclusion setting
- Open-on-date setting and date
- Sort setting

### Saved Activity

- Unique ID
- Places provider ID
- Name
- Category
- Address
- Latitude and longitude, in decimal degrees
- Rating value and rating source
- Price level
- Opening hours
- Optional user-entered total activity cost estimate, in US dollars
- Optional duration, in minutes
- Optional setting: indoor, outdoor, or flexible
- List IDs, allowing one saved activity to appear in multiple lists without duplicating its record
- Provider offer IDs

### Provider Offer

- Unique offer ID and provider name
- Provider activity and offer IDs
- Ticket type and per-person price
- Original currency and amount
- Price status: exact, starting price, or unavailable
- Activity-date and traveler-type applicability, recorded as confirmed or unknown with provider details when provided
- Taxes and fees status: included, excluded, or unknown
- Quote timestamp and provider information or booking URL
- Optional USD conversion amount, exchange-rate source, rate, and rate timestamp

### List

- Unique ID
- Name
- Ordered or unordered activity IDs

### Plan

- Unique ID
- Name, maximum 40 characters
- Start date
- Trip length, single day or between any two dates
- Weather profile
- Traveler counts by provider-supported ticket type; default to one adult when supported
- Ordered scheduled activities
- Route order for each day
- Google Calendar event-ID mappings and sync status: current, decision required, kept outside the plan, or deletion failed
- Trip budget, in US dollars
- Budget warning state

### Scheduled Activity

- Unique ID
- Saved-activity ID or manually entered activity
- Name
- Location
- Date
- Start time
- IANA time-zone identifier for the activity location
- Duration, in minutes
- Setting: indoor, outdoor, or flexible
- Selected provider offer IDs and price snapshots, one per ticket type, if available
- Ticket types and counts used for this activity
- Original quoted currency, USD conversion rate and timestamp, and taxes/fees status for each selected offer
- Optional user-entered total activity cost estimate, in US dollars, when no provider offer is available
- Optional reservation requirement
- Optional reservation information URL
- Place opening-hours information for the activity date

### Other State

- Selected tab: Explore, Saved, Plan, or Trip
- Selected plan ID
- Selected calendar date
- Selected trip-day controls
- Selected travel mode
- Display currency preference, default USD
- Time format preference: Device default, 12-hour, or 24-hour
- Google Calendar authorization state

## Inputs

### Explore Page: Search and Location

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Location | Place name, address, or postal code | Blank | Search box with suggestions |
| Search radius | 0.1–3,000 miles or 0.1–4,828.032 km | 10 miles | Number box with the selected unit shown |
| Radius preset | 5, 10, 15, 20, or 25 miles | 10 miles | Buttons in Filter and Sort panel |
| Distance unit | Kilometers or miles | Miles | Dropdown |
| Activity search | Text describing an activity, such as “hiking trails” or “museums” | Blank | Input in an outlined Filter and Sort group; its placeholder prompts for text without a duplicate visible Search label |
| Minimum rating | 0–5 stars | No minimum | Compact dropdown in an outlined Rating group |
| Maximum price level | Free, inexpensive, moderate, expensive, or very expensive | Any | Compact dropdown in an outlined Pricing group |
| Maximum exact ticket price | Per person, in the selected display currency; $0–$1,000 USD equivalent | Off | Number input in the same outlined Pricing group |
| Price providers | Authorized providers with offers for current results | All available | Checkboxes |
| Include activities with unknown price information | On or off | On | Checkbox in the outlined Pricing group |
| Open on selected date | On or off | Off | Checkbox in an outlined Opening date group |
| Selected date | Local calendar date | Today when enabled | Date selector in the outlined Opening date group |
| Opening-hours time range | Optional start and end times in the activity's local time; end must follow start | Blank | Two time controls in the Opening date group, shown when the date filter is enabled |
| Sort by | Closest, highest rated, lowest price level, or lowest exact ticket price | Closest | Compact dropdown |

The user can save the current location, activity search, radius, date, opening-hours time range, and filters as a named **Saved Search**. Selecting a saved search restores those settings and runs the search again, clearing any stale location-lookup error.

The interactive OpenStreetMap view loads when Explore opens, before a location is searched. It starts centered on Provo, Utah; selecting a location recenters the map and shows its search radius and matching activity markers.

After a live search, when additional matching places are found just outside the selected radius, show a suggestion box to the left of the activity list. State the number of additional places and the proposed radius increase. Expanding the radius updates the selected radius and reruns the search. Do not show the suggestion when no additional places are available or the provider coverage limit prevents expansion.

### Activity Details and Saved Lists

Provide a display currency selector searchable by currency name or ISO currency code, with matching currencies directly selectable from the search results. Offer every currency supported by the configured rate source. Default to the selected destination's local currency when known; let the user change it manually. Keep the selected currency across tabs and reloads. When the selected currency differs from USD, show converted estimates alongside original quotes and USD equivalents, and show the selected currency equivalent beside USD costs, totals, budgets, and price limits wherever those amounts appear. Budget and price-filter inputs use the selected display currency and are converted to USD for storage and comparisons. When conversion is unavailable, explain this and keep the original currency and amount visible; use USD for budget/filter entry until a conversion is available.

When saving a map result, the user can choose one or more existing named lists or create a new list. The user can create, rename, and delete lists. Saving a place to additional lists must not create duplicate saved-place records.

Show all offers returned by the authorized provider integrations enabled for the location, date, and activity; do not imply exhaustive marketplace coverage. Group offers by provider and identify the provider, ticket type, quote status, date/party applicability, original currency, USD equivalent when available, quote time, and whether taxes and fees are included. Only group offers when they are confirmed to describe the same activity; otherwise show separate activities.

An exact offer is exact as returned by the provider at its displayed quote time, not a guarantee of checkout price or availability. Show whether its date and traveler-type applicability is confirmed. Treat unknown applicability as unknown for price filtering and trip totals. Let the user refresh an offer. If a refresh changes a selected offer, show the change and require confirmation before replacing the saved price snapshot or changing totals.

Each activity can have an optional user-entered total activity cost estimate, duration, and indoor/outdoor/flexible label. A manual cost is an estimate, not a provider quote.

### Plan Page: Calendar

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Trip start date | Calendar date | Today | Date picker |
| Trip length | 1–30 days | 7 days | Number box |
| Calendar view | 7-day, week, or month | 7-day | Buttons or dropdown |
| Plan name | Text, up to 40 characters | Plan A | Text box |
| Weather profile | Any, sunny/outdoor, or rainy/indoor | Any | Dropdown |
| Traveler party | Provider-supported ticket types and counts; age when required | One adult | Controls |
| Trip budget | US dollars per trip; $0–$100,000 | Off | Number box |
| Activity date | Calendar date | Selected date | Calendar |
| Activity start time | Local time | 10:00 a.m. | Time picker |
| Activity duration | 15 minutes–24 hours, in 15-minute increments | 60 minutes | Number box or dropdown |
| Activity name | Text, up to 80 characters | Place name for saved activities | Text box |
| Activity location | Place name or address | Place address when available | Text box |
| Activity setting | Indoor, outdoor, or flexible | Flexible | Dropdown |

The user can create, rename, duplicate, and delete plans. Each plan has its own scheduled activities, route order, and traveler party. Ticket categories and required ages come from the selected provider; default to one adult when supported.

Each scheduled activity exposes a **Remove from plan** control on its calendar card. Confirming removes that scheduled activity from the plan and its route order while keeping its saved activity available on the Saved page.

The maximum-price slider filters against the USD equivalent of an exact per-person offer for the provider’s standard adult ticket when available. Starting prices and offers without an exact quote are treated as unknown for this filter and follow the unknown-price setting. If a place has multiple exact offers, it remains in results when at least one qualifying offer is at or below the slider value.

The plan start date and trip length define the date range displayed in the Trip tab. Changing that range does not change scheduled activity dates or times. Activities remain unchanged in the Plan calendar; the Trip tab shows only activities within the selected plan date range.

### Trip Page

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Days to display | Day 1 through the final trip day; any combination | All days | Day buttons or checkboxes |
| Travel mode | Driving, walking, bicycling, or transit | Driving | Dropdown |
| Return to starting location | On or off | Off | Checkbox |
| Route order suggestions | Request suggestions or not | Not requested | Button |
| Demo mode | On or off | Off | Toggle |

### Demo Mode

Demo mode includes bundled sample locations, places, opening hours, reservation notes, weather forecasts, route travel times, and at least Plan A and Plan B. It must work with no API key and no internet connection.

## Calculations

### Distance Radius

Convert the user’s radius into meters for the map and places search:

- Kilometers to meters: `radius_meters = radius_km × 1,000`
- Miles to meters: `radius_meters = radius_miles × 1,609.344`

Validate the typed radius before starting a search. Accept the upper limit in either unit, reject values above it with a unit-labeled message, and preserve the last valid radius when an entry is rejected. Switching units preserves the physical distance.

OpenStreetMap place search currently queries a maximum radius of 50,000 meters per request. Larger selected radii return results for that covered area and must be labeled as partial coverage. Deduplicate by OpenStreetMap element ID and apply the selected radius around the original search location. Keep the selected radius visible on the map.

Calculate the straight-line distance between the selected search location and an activity using the Haversine formula:

`d = 2R × asin(√[sin²((φ₂ − φ₁)/2) + cos(φ₁)cos(φ₂)sin²((λ₂ − λ₁)/2)])`

Where:

- `d` = distance between the location and activity, in kilometers
- `R` = Earth’s mean radius, 6,371.0088 km
- `φ₁`, `φ₂` = latitudes of the search location and activity, in radians
- `λ₁`, `λ₂` = longitudes of the search location and activity, in radians

Only show activities whose distance is less than or equal to the selected radius.

### Filters and Ratings

- A minimum-rating filter shows activities with a rating at or above the selected value.
- A price-level filter shows places at or below the selected known price level. Places with an unknown price level follow the unknown-price setting.
- The maximum-price slider filters against exact per-person provider quotes in USD equivalent for the standard adult ticket. Starting-price, unavailable, missing, or date/party applicability-unknown offers are unknown for the slider and follow the unknown-price setting.
- A place remains in results when at least one exact offer is at or below the slider value. If none qualifies but at least one applicable offer is unknown, the place remains only when the unknown-price setting is on; do not imply that the unknown offer meets the limit.
- The unknown-price setting applies only when its corresponding price filter is active.
- Price-provider filters include only offers returned by the selected authorized integrations.
- If an offer is available only as a starting price, label it `From`; do not imply it is within the slider limit.
- Show ratings by source, such as Google, rather than combining different sources into one rating.

### Weather Plans

Each plan stores its own name, weather profile, activities, dates, and route order.

- A sunny/outdoor plan marks a scheduled outdoor activity **Weather fit** when precipitation probability is 30% or lower.
- A rainy/indoor plan marks scheduled indoor or flexible activities **Weather fit** when precipitation probability is above 40%.
- Above 40%, an outdoor activity receives a rain notice and is not weather fit.
- Above 30% through 40%, show the forecast without a fit label.
- For a rainy/indoor plan at 30% or lower, show the forecast without a fit label.
- With the **Any** weather profile, show the forecast without a fit label.
- If the forecast is unavailable for a date, show **Weather unknown**.
- Weather notices never delete or move activities. The user decides which plan to use.
- A plan is **Not weather fit** if any activity is not fit. It is **Weather unknown** if any activity lacks a usable forecast and none is not fit. It is **Weather fit** only when every activity has a usable forecast and all are fit; otherwise it has no fit label.

Switching between plans changes the displayed schedule and route. It does not overwrite the other plans.

### Calendar Events

For each scheduled activity:

- `end time = start time + duration`
- Dragging a saved activity onto a calendar date uses a default start time of 10:00 a.m. and a default duration of 60 minutes. The user can edit both.

### Trip Budget

- Activity cost is the sum of each selected per-person provider offer confirmed applicable to the scheduled date and traveler type, multiplied by the count for its ticket type, using each stored USD exchange-rate snapshot. If no applicable provider quote is available, an optional user-entered total activity cost may be used without multiplying by traveler counts and must be labeled as an estimate.
- `day_total = sum(selected activity costs for that calendar date)`
- `trip_total = sum(selected activity costs for all scheduled dates in the plan)`
- Starting prices, unavailable prices, and offers without confirmed date/party applicability are excluded from exact quoted totals and shown as `From` or `Cost unknown`, as applicable.
- Show original provider currency and amount beside any USD conversion. The conversion is an estimate, with its exchange-rate source and timestamp visible.
- `usd_equivalent = original_amount × USD_per_original_currency_unit`; store the applied rate and timestamp with the quote snapshot.
- If an exchange rate is unavailable, retain the original quote but treat its USD equivalent as unknown; do not compare or add it as though it were USD.
- Show taxes and fees as included, excluded, or unknown as reported by the provider. Do not present a total as final when additional charges are excluded or unknown.
- If the trip budget is set and the known total exceeds it, show `Over budget by at least <currency-code> <amount>` with the selected display-currency difference rounded to that currency's minor unit, even if other activity prices remain unknown. Keep the USD comparison amount available.
- Show `Within budget` only when every scheduled activity has an exact provider price with a usable USD amount, applicable taxes and fees are included, and the total is within budget. Show `Budget total incomplete` when any price or USD conversion is unknown, based only on a user estimate, or excludes or has unknown applicable fees. When the known total already exceeds the budget and the total is incomplete, show both facts.
- When a price uses a currency conversion, label the budget comparison as an estimated USD equivalent and retain the original quoted amount.
- For display, multiply the USD amount by the selected currency units per USD. Show the currency code, rate source, and timestamp, and round the displayed result to the currency's minor unit. Budget and price-filter entry values use the selected currency and convert to canonical USD values for storage and comparisons; changing display currency updates their displayed values without changing saved quotes, canonical USD amounts, or filter results. If a usable display rate is unavailable, show `Conversion unavailable`, use USD for budget/filter entry, and keep the original and any available USD amounts visible.
- The daily and trip totals include activity ticket prices, not lodging, meals, or transportation; the app never adds hidden fees.

### Opening Hours and Reservations

- For a planned date, show `Open`, `Closed`, `Hours vary`, or `Hours unknown`.
- Treat provider-reported variable hours as `Hours vary`; missing or unusable hours are `Hours unknown`.
- Check the entire scheduled activity duration against known opening intervals for the planned local date. If the duration does not fit within an interval, show `May be closed during the scheduled time`; do not automatically remove or move the activity.
- Reservations are shown only when the provider supplies a field or approved booking/reservation link. Supported text values are `Reservation recommended`, `Reservation required`, or `Reservation not indicated`.
- Never claim availability or complete a booking. Users leave the app through the provider link.

### Route Planning

For each selected day:

1. Collect the scheduled activity locations for that day.
2. Use the first scheduled location shown for that day as the fixed route origin.
3. Use the selected travel mode to request route distances and durations.
4. Offer a suggested order for the remaining stops when the route service supports optimization for that request.
5. If suggestions are unavailable, preserve the current order and show **Route order suggestions unavailable**.
6. Let the user apply a suggested order or manually reorder stops.

Show estimated directions, route distance, and travel time for each leg and for the full day. Route estimates may change with the selected travel mode. Requesting a suggestion does not change the saved itinerary.

### Plan Comparison

Plan comparison is calculated independently for each plan:

- `activity_count = number of scheduled activities`
- `known_cost_total = sum of selected per-person provider prices multiplied by ticket-type counts, plus any labeled user-entered total activity estimates`
- `travel_time_total = sum of successfully calculated route legs`
- `weather_fit = Weather fit, Not weather fit, Weather unknown, or no fit label`
- `budget_status = Within budget, Over budget, Budget total incomplete, or No budget set`; when both over budget and incomplete apply, show both.

Plans may be compared in a side-by-side table or cards. The table must show name, weather fit, activity count, known cost, total travel time, and budget status. Label user estimates and converted USD totals so they are not mistaken for exact provider prices.

## Outputs

### Explore Page

- A map showing the searched location, radius circle, and numbered activity markers that correspond to the results below the map.
- A blue-tinted forecast box with all seven daily summaries in one row, a thermometer icon beside each temperature, and an expandable hourly forecast when a day is selected. Show the available forecast date range; dates beyond it are `Weather unknown`.
- A left sidebar with location search and weather. Keep saved-search controls available without a separate activity-search field.
- A **Filter and Sort** button at the top. It opens a right-side panel with radius presets and custom radius, one activity search field, rating, price, open-on-date, and sorting controls. Submitting a search or changing filters updates the map markers and results list below the map.
- Activity details on hover or click, including name, category, address, distance, ratings with their sources, price information, and available opening hours.
- Activity price offers from authorized providers, grouped only when they refer to the same activity. Label provider, ticket type, quote status, date/party applicability, original currency, USD equivalent, quote time, and tax/fee status. Make clear that offers are not exhaustive and quotes may change.
- A save button on each activity, with an option to save it to a named list.
- A way to add an activity directly to a calendar date.

### Saved Page

- Saved searches, saved activity lists, and saved activities are available from one page.
- Selecting a saved search restores its location and filters and runs the search again.
- Users can create, rename, and delete lists, and remove activities from lists.

### Plan Page

- A seven-day calendar by default, with options for week and month views.
- A saved-activities panel remains available beside the calendar while planning on desktop. Group activities by saved list and provide a search field. On phones, a clearly labeled control opens the same panel without leaving the Plan tab.
- The user can select a saved activity to see its details, add it to the plan, or drag it onto a calendar date.
- Calendar entries showing activity name, time, duration, and location.
- For a scheduled activity, let the user select an authorized provider’s offer for each applicable traveler type and review the quote time, date/party applicability, original amount, USD equivalent, and fee status. Show every returned eligible provider offer, without implying exhaustive coverage.
- Controls to edit, move, or remove scheduled activities.
- Each scheduled activity shows opening-hours status for the planned date and reservation guidance when available.
- The plan summary shows the trip budget, daily cost totals, whole-trip known-cost total, and unknown-cost count.
- Unknown costs are displayed as `Cost unknown`, not as $0.
- Directly below the calendar week, show each displayed day’s known activity subtotal, the visible week’s known subtotal, and the trip’s known total across every scheduled date in the plan. Clearly mark totals as incomplete or estimated when applicable.
- Totals use selected provider offers and ticket-type counts. Show unknown-price counts, starting prices, and any excluded or unknown fees separately. Label user-entered estimates and USD currency conversions.
- No separate Prices tab is added; provider offers stay with activities and their selected costs appear in Plan.
- A plan selector for Plan A, Plan B, Plan C, and additional plans. Plan and Trip share the selected plan. Selecting another plan loads its own schedule, date range, and route order without changing either itinerary.
- A weather profile and forecast-fit indicator for each plan.
- A trip start date and trip-length input.
- A **View Trip** button that opens the Trip Map page for the selected plan.
- A **Compare Plans** control opens a side-by-side comparison within the Plan tab.

### Trip Page

- The same plan selector as Plan, so users can switch trips while viewing the map.
- A map with the locations and route for the selected plan.
- An itinerary sidebar grouping activities by day, with each activity’s time, name, location, and details.
- Day controls to show all days, hide selected days, or show only one day.
- A travel-mode selector and a control to request suggested route orders.
- Route suggestions start at the first scheduled location shown for that day, include estimated travel directions and times between locations, and offer an alternative order without changing the saved itinerary unless the user applies it.
- The daily trip-budget summary is visible beside the itinerary.
- A **Save selected plan to Google Calendar** button.

### Google Calendar

When the user selects **Save selected plan to Google Calendar**:

- Ask the user to authorize the app if needed.
- Save only the currently selected plan, not all alternatives.
- Create calendar events with each activity’s name, date, start time, end time, location, and description.
- Store the event IDs so saving the same plan again updates its existing events instead of creating duplicates.
- Show which plan was saved and how many events were created or updated.
- If an activity with a mapped event ID is no longer scheduled, show it as an event needing a decision. Let the user keep it in Google Calendar or explicitly confirm deletion. Do not silently delete it.
- If the user keeps the event, mark it as kept outside the plan and do not prompt again unless the user opens event management.
- Keep the event-ID mapping until a confirmed deletion succeeds. If deletion fails, retain the mapping, show its status, and allow retry.
- Saving a plan updates only events for currently scheduled activities; kept-outside-plan events are not updated. If the activity is later scheduled again, offer to reconnect its existing event before creating a new one.

Offer a **Download .ics file** option if Google sign-in is unavailable. The user can import the file into Google Calendar. The `.ics` import is a one-time copy and does not automatically sync later changes.

## Look and feel

The app has four main tabs:

1. **Explore** — find nearby activities on the map, with search, filters, and weather.
2. **Saved** — manage saved searches, places, and lists.
3. **Plan** — schedule activities in the calendar and compare plans. Keep the saved-activities panel available while planning.
4. **Trip** — view the selected plan and route suggestions on a map.

Show the main navigation bar on every tab, with the current tab identified. Use the same tab names and order throughout. On phones, keep a compact navigation bar visible with all four destinations reachable without horizontal scrolling.

Plan comparison is a view within **Plan**, not an additional main tab. On phones, all main tabs must remain easy to reach without horizontal scrolling; the saved-activities panel opens as a labeled drawer while staying on **Plan**.

Use a warm vintage-travel visual theme:

- Main colors: deep navy for text and navigation, warm cream for backgrounds, terracotta for primary actions, sage green for weather-fit and indoor activities, and ochre yellow for warnings.
- Use a subtle paper texture, rounded cards, and thin luggage-tag style borders without reducing readability.
- Primary navigation and major actions use a tag, stamp, or old-fashioned luggage-label shape.
- Decorative luggage tags may appear beside buttons or in page headers, but text must remain a normal readable label.
- Use a compact, readable map control style and consistent iconography across desktop and phone layouts.
- Keep a fixed phone/computer layout switcher in the bottom-right corner. Show only the icon for the other layout, label the destination, and let users switch independently of the current viewport.
- Use clear success, warning, error, and unknown-state colors that remain understandable without relying on color alone.
- All text must meet readable contrast standards; focus states must have a visible outline.
- Label every displayed measurement and currency amount with its unit or currency, and label counts, ratings, percentages, and times with their context.
- Use plain, friendly wording and avoid excessive vintage decoration around data, forms, and warnings.

The **Explore** tab opens with location and weather controls in the left sidebar and a map beside it. Keep the **Saved searches** panel directly below **Start with a place** in the sidebar. Keep activity search inside the **Filter and Sort** panel; show matching results directly below the map, with numbered pins linking each result to its map marker. Display the seven-day forecast in one row inside a blue-tinted box, titled **Weather**, with a thermometer icon beside each temperature and no introductory “The week ahead” heading. Keep the measurement switch available in the weather box. Use compact dropdown controls throughout Filter and Sort, and group the rating, pricing, and opening-date controls in outlined sections like Search radius and Activity search. Place the **Filter and Sort** button at the top and keep its right-side panel fixed to the viewport while open. Scrolling inside the panel must not move the page behind it. The map scrolls with the page and is not sticky. On phones, scale and wrap the Explore title to fit the screen and tighten the vertical spacing before the search controls. Provide a Map/List toggle so activity results are easy to reach without scrolling past a tall map.

On desktop, hovering over an activity marker or result shows a short preview. Clicking it opens the full details and save controls directly below that result card, including a provider description when available. On a phone, tapping an activity opens its details directly below its card.

Use clear labels for rating sources. Do not combine ratings from different websites into a single score. OpenStreetMap does not provide a comparable rating field, so no place ratings are shown for OSM results. Tripadvisor, Expedia, Priceline, and other suppliers may provide activity offers only through approved APIs and with required attribution; do not imply any provider is included unless integrated. Never scrape review websites.

Store saved searches, lists, plans, and calendar entries in the browser so they remain after a refresh. Store Google Calendar event IDs to prevent duplicate events when a plan is saved again.

On a phone, stack the map, sidebar, filters, and calendar controls so users can reach them without horizontal scrolling. Check Explore, Saved, Plan, and Trip for clipped text and overlapping controls at phone widths.

### Required behavior and edge cases

### Dates and Time

- Each scheduled activity is interpreted in the IANA time zone for its location. If the location time zone cannot be determined, let the user select one before scheduling.
- Display clock times using the device's 12-hour or 24-hour preference when available to the app. If the preference is unavailable, use the browser locale's default format. Offer explicit 12-hour and 24-hour overrides and a Device default setting. Activity times still use the activity location's local date and time, with its time-zone label shown when it differs from the browser's time zone. Changing display format does not modify stored times or calendar events.
- Store the local date as `YYYY-MM-DD`, local time as `HH:mm`, and the activity’s IANA time-zone identifier.
- Changing a plan's start date or trip length changes only the date range shown in the Trip tab; it does not shift, reschedule, or delete existing activities.
- Changing the browser time zone must not change the stored activity date, time, or location time zone.
- When a local time occurs twice during a daylight-saving transition, ask the user to select which occurrence. If a local time does not exist during a transition, ask the user to choose a valid time; never silently shift it.

### Location Search

- Geocode location text before running a place search.
- If geocoding finds no match, show “Location not found” and leave the previous valid location unchanged.
- If geocoding finds multiple matches, show a short list of matches and require the user to choose one.
- Browser geolocation may be offered as an optional control. A denied, timed-out, or unavailable geolocation request must not erase the current location.
- A search may return no activities. Show “No activities found” with the active radius and filters.

### Places Results

- Request only the fields needed for the required display and route inputs.
- Places that lack a valid latitude and longitude are not shown on the map or included in routes.
- Submit nonempty activity search text to the places provider and use its text-search matches as the results; do not require a literal match in the returned place name, type, or address. In Demo mode, filter bundled places by name, type, or address. An empty query searches nearby places without a category restriction.
- Number each result and its matching map pin in the same sorted order. Selecting a result or pin selects the same activity.
- Price levels use this display mapping:
  - `0`: Free
  - `1`: Inexpensive
  - `2`: Moderate
  - `3`: Expensive
  - `4`: Very expensive
- The maximum exact ticket-price filter compares exact provider prices per person for the standard adult ticket in USD equivalent. The unknown-price setting determines whether results with no qualifying exact offer but with unknown price information remain visible.
- Preserve each rating source and do not calculate or display a combined average.
- If a minimum-rating filter is active, omit places with no rating; otherwise keep them.
- Unknown price-level data and starting, unavailable, missing, or date/party applicability-unknown provider offers follow the unknown-price setting. The exact ticket-price limit filters provider offers, not user-entered estimates.
- When sorting by rating, price level, or exact ticket price, place unknown values after known values.
- When “Open on selected date” is enabled, show only places the provider confirms are open on that date; do not infer that a place is open when hours are unknown or variable.
- When both opening-hours times are set, show only places confirmed open for the entire same-day range in the activity's local time. Require both times, and require the end time to follow the start time.
- Opening hours are informational and do not silently remove an activity unless the user enables “Open on selected date.”

### Weather

- For a rainy/indoor plan, mark indoor or flexible activities **Weather fit** when precipitation probability is above 40%. Outdoor activities at that probability receive a weather notice and are not weather fit.
- At 30% or lower, mark scheduled outdoor activities in a sunny/outdoor plan **Weather fit**.
- Above 30% through 40%, show the forecast without a fit label.
- With the **Any** weather profile, show the forecast without a fit label.
- Use the selected location coordinates and trip dates for the Open-Meteo forecast request.
- Request or convert weather values to Fahrenheit, miles per hour, and inches by default. Offer a metric option and label each displayed unit.
- Weather-fit calculations use precipitation probability for the scheduled activity date and local hour when available.
- If hourly precipitation is unavailable, use the closest available daily precipitation probability and show “Hourly forecast unavailable.”
- Show the provider’s available forecast date range. Do not extrapolate or present dates outside that range as a forecast; show `Weather unknown` for those dates.
- Cache a successful forecast with its location and date range for browser-local reuse.
- A forecast request failure or unavailable date shows “Weather unknown” and does not alter plan activities.

### Routes

- Route calculations use saved latitude and longitude values for activities.
- The first scheduled location shown for each day is the fixed route origin.
- Route-order suggestions may reorder the remaining locations, but must not change the saved itinerary unless the user applies a suggestion.
- When route-order suggestions are unavailable, preserve the current order and show “Route order suggestions unavailable.”
- If a route leg cannot be calculated, show “Route unavailable” for that leg instead of inventing a travel time.
- The full-day travel-time total includes only successfully calculated legs.
- Manual stop reordering is always available.
- No route estimate may be displayed as guaranteed or real-time.

### Google Calendar

- Use Google Identity Services and the Google Calendar API.
- Request the minimum calendar scope necessary to create, update, and, after user confirmation, delete events.
- Do not persist OAuth access or refresh tokens in local storage or exported backups. Use the browser authorization session and ask the user to authorize again when required; persist only authorization/sync status and event-ID mappings.
- If authorization fails or is canceled, keep the app plan unchanged and offer `.ics` download.
- Event descriptions must identify that the event was created from Near Me and include the selected activity details.
- Event-ID mappings and sync status must be stored by plan and scheduled activity.
- Retrying a save must update only events for currently scheduled activities in the selected plan. For no-longer-scheduled activities, ask whether to keep or delete the mapped Google Calendar event. Remove its mapping only after confirmed deletion succeeds.
- Kept-outside-plan events are not updated by later plan saves. If the activity is scheduled again, offer to reconnect the existing event before creating another one.
- Create event start and end values using each activity’s stored IANA time zone.

### Drag and Keyboard Behavior

- Dragging an activity onto the calendar is not the only way to schedule it.
- Provide an add or edit action that can schedule the same activity by date and time.
- Meet WCAG AA accessibility requirements.
- Activity details and every app control must be keyboard reachable, with visible focus and sufficient contrast; never rely on color alone.
- Calendar dates must support keyboard navigation and activation, and dynamic status updates must be announced to assistive technology.
- Restore focus after closing dialogs or drawers. Make phone touch targets at least 44 CSS pixels in each dimension where practical.
- Calendar activity changes must provide visible feedback after move, edit, duplicate, or removal.

### Loading and Error States

- Show an inline loading state while searching locations, loading places, requesting weather, calculating routes, or saving calendar events.
- Disable duplicate submission while an API request is in progress.
- Keep the last valid displayed data visible when a refresh request fails.
- Use plain-language errors and include no API keys or access tokens in visible messages or logs.
- API quota or permission failures must say that data could not be loaded and offer retry and local-app fallback actions where relevant.

### Local Storage

- Store an explicit schema version and provide sequential migrations for supported older versions.
- Before migration, preserve the original data. Validate migrated data before replacing the stored version; on failure or insufficient storage for a safe migration, leave the original intact and offer recovery.
- Treat missing or malformed saved JSON as corrupt data. Do not silently overwrite it; show a recoverable error and offer export or “Reset app data.”
- Treat an unknown future schema version as unsupported, not corrupt. Do not overwrite it; explain the issue and offer export or reset.
- Validate loaded values against declared ranges and enums.
- If browser storage is unavailable or full, tell the user which save action failed and keep the in-memory state usable for the current session.
- Let the user export all local app data as a versioned JSON backup. Exclude API secrets and OAuth tokens.
- Importing a backup must validate its schema and data, show a preview, and require explicit confirmation before replacing current local data. Offer to export current data first; a failed validation or restore must leave current data intact.

### Demo Mode

- Demo mode is a built-in, clearly labeled mode and never calls live APIs.
- Bundled sample data includes at least one location, multiple activities, one indoor and one outdoor activity, Plan A and Plan B, opening-hours cases, a reservation-needed case, sunny and rainy forecasts, route estimates, and known and unknown costs.
- Demo mode must include a visible `Demo data` label in Explore, Saved, Plan, Trip, and plan-comparison views when demo content is displayed.
- Exiting demo mode must not delete saved browser plans or lists.
- Starting demo mode must not overwrite the user’s live or locally stored plans.
- Google Calendar actions may be simulated in demo mode and must state that no real calendar event was created.

## Validation plan

After implementation, run every numbered case under [Validation cases](#validation-cases) and the additional checks in this section through the app’s normal controls. Start with a fresh browser profile for default settings and a seeded profile for saved data and recovery. Use fixed locations, dates, time zones, quotes, forecasts, and route responses so expected results can be checked independently. Use controlled provider responses to reproduce errors. Use a dedicated test calendar and approved test credentials for a live integration check, and disconnect the network for the offline Demo check.

Check the main workflows in current Chrome, Edge, Firefox, and Safari. Check phone and desktop layouts, keyboard-only operation, and screen-reader announcements. Verify that the default measurement units are US customary, metric settings update measurement values and labels, and budget/filter inputs show the selected display currency while their stored/comparison amounts use USD. Verify the destination-local currency default, manual selection, rate source and timestamp, and missing-rate fallback. Check device time format, the navigation bar on each tab, and trip switching from both Plan and Trip. Check that counts, ratings, percentages, and local times have readable labels or context.

| What to test | What should happen | How to verify | Actual result |
|---|---|---|---|
| Search for an ambiguous location, an unrecognized location, and a valid location with no activities. If geolocation is offered, deny permission and simulate a timeout. | An ambiguous match requires a choice before querying Places. A failed lookup or geolocation attempt preserves the last valid location. Empty results show the active radius and filters. | Compare the map center and search fields before and after each attempt, and record whether a Places request was made. | PASS — Controlled Chromium verified that an unsuccessful lookup preserved the prior map and activities, a two-match lookup sent no Places request before confirmation, and a confirmed empty location displayed the 10-mile radius and active filters. The app does not offer browser geolocation. |
| Use places just inside, exactly on, and just outside the search radius. Include a result with invalid coordinates. Exercise radius presets and both unit settings. | The boundary result is included, the outside result is excluded, and invalid coordinates produce no map marker or route stop. Radius requests use the correct meter value. | Calculate fixture distances independently and compare result IDs, markers, route stops, and request parameters. | PASS — Controlled Chromium found the inside and exact boundary records with two matching pins, excluded outside and invalid records from Explore and scheduling, sent 16,093.44 meters, and converted the 5-mile preset to 8.04672 km. A controlled provider fixture independently asserts all four outcomes. |
| Combine category, minimum rating, maximum price level, provider selection, exact price, and open-on-date filtering. Include an exact quote equal to the cap, an unconfirmed quote, and distinct activities with the same name. Save the search and reopen it after a refresh. | Each filter applies its own rule. The qualifying quote at the cap is included, unconfirmed quotes follow the unknown-price setting, and unrelated offers remain separate. The saved search restores its settings and reruns. | Compare results and sort order against fixture IDs, check rating source and offer attribution, and compare the restored controls and outgoing request with the saved settings. | NOT TESTED — The controlled filter fixture covers the exact cap, unknown ratings and prices, and date filtering. The combined provider/category and same-name saved-search reload scenario remains incomplete. |
| Try the stated minimum and maximum values, then values outside the supported bounds. Include fractional trip days, invalid duration increments, and names over their character limits. | Supported boundary values are accepted. Invalid entries receive feedback and do not become saved values or invalid API inputs. | Inspect feedback and confirm stored values and outgoing requests after each submission. | NOT TESTED — The recorded radius limit and current calendar arithmetic test cover some bounds. Fractional trip lengths, invalid duration increments and every name limit were not checked through the UI. |
| Create, rename, and delete a list and a plan. Search saved activities from Plan, add activities by drag and by keyboard, then edit, move, and remove them. Duplicate the plan and edit its copy. | Both scheduling paths work. Dragging uses 10:00 a.m. local time and a 60-minute duration. Edits show feedback, duplicated plans can be edited independently, and entities that remain saved survive reload. | Compare activity IDs, schedules, and route order across plans before and after edits and reload. Check that focus and screen-reader feedback work during the same flow. | NOT TESTED — Current Chromium exercised drag defaults, scheduled edits, plan copy and reload, and independent plan deletion. The full list and plan lifecycle with keyboard scheduling and screen-reader output was not performed in one run. |
| Give an activity an hourly precipitation probability different from the daily value, then remove hourly data. Test at 30%, at 40%, above 40%, and beyond forecast coverage. Mix an outdoor rain notice and a missing forecast in one plan. | Hourly data takes precedence. Daily fallback is identified. Thresholds follow the selected profile, uncovered dates show `Weather unknown`, and a rain-related mismatch takes precedence over unknown in the plan summary. | Compare activity and plan labels to the fixture values and confirm the scheduled dates and activities are preserved. | PASS — Controlled Chromium showed the 80% hourly forecast over a 20% daily forecast, displayed the expected fit labels at 30%, 40%, and 41%, and displayed Hourly forecast unavailable with the daily fallback. January 6 remained Weather unknown and the rain event took priority without changing the schedule. |
| Check an activity that ends at closing and another that extends past closing or across a gap between opening intervals. Include a place with no reservation information. | Ending at closing fits the interval. A schedule that extends outside the interval shows the opening-hours warning and stays scheduled. Reservation guidance appears only when supported by provider information. | Compare the displayed status with the full activity interval in the place’s local time and inspect the reservation details. | PASS — Controlled Chromium showed Open for the activity ending at noon, warned when the next activity crossed the midday closure, displayed reservation guidance only for records with that information, and retained all three scheduled entries. |
| Route several days with different travel modes, toggle return to origin, simulate an unavailable leg and unsupported optimization, and reorder manually. | Only selected days appear. Each day starts at its first scheduled location, and returning adds a leg back to that origin. An unavailable leg is labeled and excluded from the travel-time total. Manual ordering remains available. | Inspect route requests and the displayed stop sequence, recompute totals from successful fixture legs, and reload to confirm only applied or manual ordering is saved. | NOT TESTED — Controlled Chromium verified fixed origin, return-to-origin, manual and suggested reorder, persistence after reload, and an unavailable leg excluded from the total. Live walking is unsupported; a combined multiple-day and multiple-mode run remains open. |
| Place activities across different calendar weeks and outside the Trip date range. Include mixed tickets, a missing exchange rate, excluded or unknown fees, a manual estimate, and a quote refresh that changes the price. | Daily and visible-week subtotals cover their displayed dates. The whole-plan total includes all scheduled dates. Unknown or estimated costs are labeled, and incomplete totals never show `Within budget`. A changed quote updates the saved total only after confirmation. | Recalculate expected totals from fixture quantities and stored rates, compare the visible week, whole-plan and comparison totals, and decline then accept the refreshed quote. | NOT TESTED — Automated budget fixtures verified totals, fees and missing exchange rates, and Chromium verified confirm-before-refresh. The full multi-week browser fixture was not run with all inputs combined. |
| Cancel Google authorization, save after authorizing, and simulate a save where one event succeeds and another fails. Retry and reschedule an activity whose event was kept outside the plan. | Cancellation preserves the plan and offers an .ics download. Retrying updates the mapped event and creates the missing one without duplication. Rescheduling offers to reconnect the kept event. | Import the .ics file into the test calendar and compare event details and local times. Clear those test events before checking live sync. Inspect event IDs, sync results, and the selected plan’s events after each attempt. | BLOCKED — No authorized Google Calendar account or separate live test calendar was available. Controlled reconciliation fixtures and the Demo Calendar action ran separately. |
| Delay provider responses, submit repeatedly during loading, then simulate quota, permission, and refresh failures. | Loading is visible, duplicate submissions are disabled, and a failed refresh preserves the last valid display. Errors explain what failed and offer retry or a local fallback where applicable. | Compare request counts, displayed data, and retry behavior. Inspect browser, request, export, and log output for accidental exposure of test secrets or OAuth tokens. | PASS — Controlled Chromium blocked repeated identical geocoding submissions during loading and still accepted a different search. Controlled quota and permission failures retained the prior activity list, displayed distinct errors, and recovered through Retry. No credentials appeared in the observed UI or test output. |
| Delay the nearby-place search beyond its request timeout, then retry after restoring the service. | Loading stops, a clear retryable error appears, the selected location remains visible, and the retry displays results after success. | Check the selected location and loading/error states; confirm the retry sends a new request and replaces stale results. | PASS — Controlled production Chromium stalled the response body, saw a retryable timeout with the location preserved, retried, and displayed results. |
| Simulate full or unavailable browser storage, a backup with invalid field values, a canceled restore, and a restore that fails after confirmation. | The app identifies the failed save and remains usable in the session. Invalid, canceled, or failed restores preserve the original data. A valid restore shows a preview, offers export first, and requires confirmation. | Compare the original stored data before and after each failed operation. Reload after a successful restore and compare the recovered records with the backup. | PASS — Controlled Chromium quota failure preserved original storage and allowed an in-memory edit. Invalid and dismissed imports left storage intact. Confirmed restore failed safely, then succeeded on retry and survived reload. The preview offered an export before replacement. |
| Enter Demo with live data already saved, disconnect the network, and navigate every tab and the plan comparison. Simulate Calendar export to Google, then exit Demo. | Demo remains usable offline and labels every demo view. Its Calendar action states that no real event was created. Live plans and lists are preserved. | Inspect the network log for live API requests and compare the saved live data before and after Demo. | PASS — Chromium exercised Explore, Saved, Plan, Trip, comparison, and the simulated Calendar action after going offline. Demo labels were visible, the network log had zero external requests, and exiting preserved the seeded live plans, saved activities and lists. |

For each check, record the fixture or setup, browser and layout, actual result, and pass or fail. Capture evidence where useful, such as a screenshot, a redacted request, a stored record comparison, or a test event ID. Mark a check blocked if its required integration or test setup is unavailable and record what is missing. Validation passes when every required check matches its expected result. After changes to calculations, rerun the cases below and the applicable checks above.

### Cross-cutting validation checks

| Check | Actual result |
|---|---|
| Current Chrome main workflows | PASS — Production Chromium verified Explore, controlled Trip and Plan, and Demo planning and responsive controls. This browser check does not certify all feature cases below. |
| Current Safari main workflows | BLOCKED — Safari WebDriver timed out again during session creation. A manual Safari checklist is in the validation report. |
| Current Firefox main workflows | BLOCKED — Firefox was unavailable in the validation environment. |
| Current Edge main workflows | BLOCKED — Microsoft Edge was unavailable in the validation environment. |
| Phone and desktop layouts | PASS — Chromium checked desktop, 375-CSS-pixel phone and 768-CSS-pixel tablet workflows; prior 320-CSS-pixel evidence records all four tabs without horizontal overflow. |
| Keyboard-only navigation and screen-reader announcements | BLOCKED — The focused calendar-date and drawer-return checks passed in Chromium. No assistive-technology session was available for announcements. |
| Default units and metric labels | PASS — Recorded weather and radius checks verified US customary defaults and metric labels, listed in Cases 1 and 18. |
| Currency defaults, rate source, timestamp and fallback | PASS — Controlled Chromium selected EUR on confirming Paris, showed ExchangeRate-API and its timestamp with a JPY conversion, and fell back to USD when the JPY rate was withheld. The live source-code selector check in Case 16 is separate. |
| Device time format | NOT TESTED — Cases 11 and 16 record partial evidence; both system clock preferences were not tested across all required views. |
| Navigation and Trip switching | PASS — Current Chromium switched between the four tabs and verified independent plan selection in Plan and Trip. |
| Readable counts, ratings, percentages and times | NOT TESTED — Selected screens were inspected; no complete cross-tab and assistive-technology label review was performed. |

## Validation cases

Fill in the **Actual result** column after checking the app.

### Case 1: Radius Conversion and Filtering

Inputs:

- Search radius: 10 miles
- Activity A is 5 miles from the searched location.
- Activity B is 9.9 miles from the searched location.
- Activity C is 10.1 miles from the searched location.

| Output | Expected result | Actual result |
|---|---:|---|
| Radius sent to the places search | 16,093.44 meters | PASS — Controlled Chromium captured 16,093.44 meters in the default Geoapify request. A live published-origin probe accepted the decimal radius. The Overpass fallback uses buffered bounds for wider-area suggestions. |
| Activity A | Shown | PASS — Recorded Chromium Demo evidence shows the 5-mile Museum of Art. |
| Activity B | Shown | PASS — Recorded Chromium Demo evidence shows the 9.9-mile Wasatch Scenic Overlook. |
| Activity C | Hidden | PASS — Current Chromium Demo excluded Utah Lake Day Area at 10.1 miles. |

In Filter and Sort, type a radius directly into the number box. Use controlled provider responses for the large-radius checks.

| Check | Expected result | Actual result |
|---|---|---|
| Type 3,000 miles, then switch to kilometers | The value is accepted and shown as 4,828.032 km after switching. The map covers the same area | FAIL — The live input now rejects 3,000 miles without a request. Chromium accepted and converted the supported 50 km boundary; the original 3,000-mile expectation stays open pending scope approval. |
| Type 3,000.1 miles or 4,828.033 km | The number box reports the limit in the selected unit. The last valid radius is preserved and the invalid entry sends no search request | PASS — Recorded browser or fixture evidence: 4,828.033 km shows the 4,828.032 km limit, preserves the last valid map radius, and disables search. |
| Submit 3,000 miles with places in multiple provider query areas | Each place-search request stays within provider limits. In-radius results from different areas are shown once per provider place ID, and results outside the selected radius are excluded | FAIL — The live guard rejects 3,000 miles before requesting either discovery provider. The original multi-area search requirement remains unsupported and unchanged. |
| Simulate a request limit that leaves part of the selected area unsearched | The full selected radius remains on the map and the results are labeled as partial coverage | PASS — Controlled Chromium kept the selected 10-mile radius visible, showed partial live results after a directional Geoapify request failed, and distinguished the failure from the record cap. |

### Case 2: Weather Plans Stay Separate

Use a saved forecast with an 80% precipitation probability during a scheduled activity.

- Plan A is named “Sunny Plan” and contains an outdoor hike.
- Plan B is named “Rainy Plan” and contains an indoor museum visit.
- Both plans use the same date.

| Check | Expected result | Actual result |
|---|---|---|
| Plan A weather status | Outdoor activity receives a rain notice and is not weather fit | PASS — Controlled Chromium used the 80% hourly forecast and displayed Not weather fit and a rain notice for the outdoor hike. |
| Plan B weather status | Indoor activity is marked weather fit | PASS — Controlled Chromium used the same 80% forecast for the indoor museum and displayed Weather fit. |
| Switching from Plan A to Plan B | Displays the museum visit | PASS — Switching the Plan dropdown to Rainy Plan displayed the museum. |
| Switching back to Plan A | The hike remains scheduled | PASS — Switching back to Sunny Plan retained the hike. |
| Sunny/outdoor plan at 20% precipitation | Outdoor activity is marked weather fit | PASS — Exact 20% hourly fixture in planning.test.mjs returned Weather fit for the sunny outdoor activity. |
| Rainy/indoor plan at 20% precipitation | Forecast appears without a fit label | PASS — Exact 20% hourly fixture in planning.test.mjs returned no fit label for the rainy indoor activity. |
| Either plan at 35% or 40% precipitation | Forecast appears without a fit label | PASS — Exact 35% and 40% hourly fixtures returned no fit label for either profile. |
| Default weather display | Seven-day summary is shown | PASS — Recorded browser or fixture evidence: all seven daily forecasts appear in a single row in the blue-tinted forecast box, with labeled °F temperatures and thermometer icons. |
| Selecting a forecast day | That day's hourly forecast expands | PASS — Recorded browser or fixture evidence: selecting a day opens its hourly forecast and selecting it again collapses it. |

### Case 3: Route Optimization

Use a controlled travel-time table for one day. Hotel H is the first location shown for the day, followed by candidate stops A, B, and C in the current order C, B, A. Request a suggested order. The route does not return to H.

| Route leg | Travel time |
|---|---:|
| H to A | 2 minutes |
| H to B | 8 minutes |
| H to C | 12 minutes |
| A to B | 3 minutes |
| A to C | 7 minutes |
| B to C | 4 minutes |
| B to A | 3 minutes |
| C to A | 7 minutes |
| C to B | 4 minutes |

Expected best order: **H → A → B → C**

Expected total travel time: **2 + 3 + 4 = 9 minutes**

| Output | Expected result | Actual result |
|---|---|---|
| Suggested stop order after H | A, B, C | PASS — Controlled Chromium Trip test displayed H → A → B → C using the specified OSRM time matrix. |
| Total travel time | 9 minutes | PASS — The controlled Chromium preview displayed 9 minutes. The adapter regression also verified 540 seconds. |
| Saved itinerary before applying suggestion | Remains C, B, A | PASS — The controlled Chromium test inspected storage and confirmed H → C → B → A remained until Apply. |

### Case 4: Save One Plan to Google Calendar

Create Plan A with one activity and Plan B with a different activity. Select Plan B and save it to Google Calendar.

| Check | Expected result | Actual result |
|---|---|---|
| Events added | Plan B’s scheduled activities only | BLOCKED — No authorized Google Calendar test account or deployed OAuth client setup was available. |
| Plan A activities | Not added | BLOCKED — No authorized test calendar was available to inspect which events were created. |
| Save Plan B again | Existing event updates; no duplicate is created | BLOCKED — The deterministic-ID test fixture reconciled an ambiguous create response. Live repeated save requires an authorized test calendar. |

### Case 5: Trip Date Range Does Not Reschedule Activities

Create a plan starting January 1 with a trip length of 3 days. Add Activity A on January 1 at 10:00 a.m., Activity B on January 2 at 11:00 a.m., and Activity C on January 4 at 2:00 p.m. Then change the plan start date to January 2 and its length to 2 days.

| Check | Expected result | Actual result |
|---|---|---|
| Trip Map before changing the date range | Activities A and B are shown; Activity C is outside the range | PASS — Controlled Chromium Trip itinerary included January 1 and 2 and excluded the January 4 activity. |
| Trip Map after changing the date range | Only Activity B is shown | PASS — Changing Plan start to January 2 and length to 2 days left only the January 2 activity in the Trip itinerary. |
| Calendar activities after changing the date range | All three activities retain their original dates and times | PASS — The Chromium test compared the saved activities before and after changing the range. Original dates and local times were unchanged. |

### Case 6: Trip Budget

Inputs:

- Plan A has three exact provider-quoted activity totals of $20.00, $35.00, and $15.00 for one adult, with applicable taxes and fees included.
- A fourth activity has an unknown cost.
- The trip budget is $60.00.

| Output | Expected result | Actual result |
|---|---:|---|
| Whole-trip known-cost total | $70.00 USD | PASS — The exact planning.test.mjs fixture produced USD 70.00 from USD 20.00, USD 35.00, and USD 15.00 quotes. |
| Unknown-cost label | Cost unknown shown separately | PASS — The same fixture counted the fourth activity as unknown. Recorded Chrome Demo displayed the unknown-cost line separately. |
| Budget status | Over budget by at least $10.00; total incomplete because of the unknown activity | PASS — The exact fixture returned a USD 10.00 overage and an incomplete total. Recorded Chrome Demo showed both warnings. |

### Case 7: Plan Comparison

Create Plan A and Plan B with different weather fit, activity counts, costs, travel times, and budget statuses.

| Check | Expected result | Actual result |
|---|---|---|
| Comparison shows both plans | Plan A and Plan B appear side by side | PASS — Current Chromium opened the comparison within Plan and displayed both fixture alternatives. |
| Weather fit | Each plan shows its own status | PASS — Controlled Chromium displayed separate statuses for Sunny Plan and Rainy Plan under the same 80% hourly forecast. |
| Cost and travel time | Each plan shows its independently calculated totals | PASS — Controlled Chromium comparison showed USD 70.00 and USD 60.00 independently and displayed 0 and 5 minutes for the two plans using their saved order and the shared OSRM calculation. Cross-day failure handling preserves successful totals. |
| Activity count and budget status | Each plan shows its own count and budget status, including both over-budget and incomplete labels when both apply | PASS — Controlled Chromium displayed 2 and 3 scheduled activities, separate budget statuses, and both over-budget and incomplete warnings for Sunny Plan. |

### Case 8: Opening Hours, Reservations, and Demo Mode

Inputs:

- A demo place is scheduled outside its listed hours.
- A second demo place indicates that reservations are required.
- The app has no API key or internet connection.

| Check | Expected result | Actual result |
|---|---|---|
| Opening-hours status | The place is shown as possibly closed during the scheduled activity | PASS — The controlled opening-hours test returned May be closed during the scheduled time for a visit spanning the closing gap. |
| Variable hours | The place is labeled `Hours vary` | PASS — The controlled opening-hours test returned Hours vary for the variable-hours fixture. |
| Missing hours | The place is labeled `Hours unknown`, not incorrectly marked closed | PASS — The controlled opening-hours test returned Hours unknown when the source had no hours. |
| Reservation label | Reservation required is shown | PASS — Recorded browser or fixture evidence: shown in the Provo Activity Center demo details. |
| Demo map and plans | Sample locations and Plan A/Plan B are available | PASS — Current Chromium Demo mounted the map and found Museum of Art; the comparison displayed Plan A and Plan B with the network disabled after loading. |
| Demo Calendar action | No real Google Calendar event is created | PASS — Current Chromium clicked Save selected plan to Google Calendar in Demo and observed the message that no real event was created; live plan data was unchanged. |

### Case 9: Saved Activities Available While Planning

Open the Plan tab on desktop and on a phone.

| Check | Expected result | Actual result |
|---|---|---|
| Main navigation | On each of Explore, Saved, Plan, and Trip, the bar shows all four destinations and identifies the current tab. On a phone, all destinations are reachable without horizontal scrolling | PASS — Recorded browser or fixture evidence: all four destinations are visible and reachable at a 375-pixel viewport without horizontal overflow. |
| Desktop Plan view | Saved activities remain visible beside the calendar | PASS — Current Chromium used the desktop saved-activities panel and dragged a saved activity into the calendar. |
| Phone Plan view | A labeled control opens the saved-activities drawer without leaving Plan | PASS — Current Chromium opened the drawer in Plan at 375 CSS pixels, closed it, and verified focus return and no horizontal overflow. |
| Plan comparison | Opens within Plan and does not add another main tab | PASS — Current Chromium opened the comparison from Plan and remained on the Plan tab. |

### Case 10: Removed Activities and Google Calendar Events

Save a plan containing two activities to Google Calendar, then remove one activity from the app plan and save again.

| Check | Expected result | Actual result |
|---|---|---|
| Removed activity event | The app asks whether to keep or delete its Google Calendar event | BLOCKED — This end-to-end check requires an authorized Calendar account and its OAuth configuration. The current provider and storage fixture results do not establish live behavior. |
| Keep choice | The event is not deleted, its mapping remains, and later saves do not prompt again | BLOCKED — This end-to-end check requires an authorized Calendar account and its OAuth configuration. The current provider and storage fixture results do not establish live behavior. |
| Later plan save | Kept-outside-plan event is not updated | BLOCKED — This end-to-end check requires an authorized Calendar account and its OAuth configuration. The current provider and storage fixture results do not establish live behavior. |
| Confirmed delete | The event mapping is removed only after Google Calendar confirms deletion | BLOCKED — This end-to-end check requires an authorized Calendar account and its OAuth configuration. The current provider and storage fixture results do not establish live behavior. |
| Delete failure | The mapping remains and the failure is shown | BLOCKED — This end-to-end check requires an authorized Calendar account and its OAuth configuration. The current provider and storage fixture results do not establish live behavior. |
| Whole-plan deletion | Unresolved mappings remain available for a user decision or retry | BLOCKED — This end-to-end check requires an authorized Calendar account and its OAuth configuration. The current provider and storage fixture results do not establish live behavior. |

### Case 11: Device Time Format, Activity Time Zones, and Daylight-Saving Changes

Schedule an activity for 9:30 a.m. on April 14 in the `America/New_York` time zone. Change the browser time zone to `America/Los_Angeles`, then save the activity to Google Calendar.

| Check | Expected result | Actual result |
|---|---|---|
| Stored activity | Date, local time, and `America/New_York` time zone remain unchanged | PASS — Chromium switched from America/New_York to America/Los_Angeles and retained the April 14 activity at 09:30 in America/New_York. |
| Calendar event | Event uses the activity's stored time zone | BLOCKED — The .ics fixture verified IANA time-zone handling. Verifying the created Google Calendar event requires a live OAuth test account. |
| Device time format | With Device default selected, an afternoon activity appears as 2:30 p.m. on a device that exposes a 12-hour preference and as 14:30 on one that exposes a 24-hour preference. Check calendar, itinerary, and hourly forecast times | NOT TESTED — The three UI surfaces were not exercised with both system clock preferences. |
| Time format fallback and override | When device preference is unavailable, the browser locale supplies the default. Each explicit override survives reload. Stored times and exported event times remain the same | PASS — Chromium tested en-US versus en-GB with Device default, persisted both explicit overrides through reload, and verified unchanged stored activity times and .ics start/end values. |
| Repeated daylight-saving local time | User is asked to select which occurrence | PASS — The Chromium editor required choosing an occurrence for 01:30 on the autumn transition in America/New_York. |
| Nonexistent daylight-saving local time | User is asked to choose a valid time; no silent shift occurs | PASS — The editor rejected 02:30 on the spring transition and left saved activities unchanged. |

### Case 12: Unknown Ratings, Prices, and Sorting

Search results include one unrated place, one place with unknown price data, and places with known ratings and prices.

| Check | Expected result | Actual result |
|---|---|---|
| No minimum rating | Unrated place remains in results | PASS — The controlled filter fixture retained the unrated result with no minimum. |
| Minimum rating active | Unrated place is excluded | PASS — The controlled filter fixture excluded the unrated result with a minimum of 4 stars. |
| Unknown price level | With a price-level filter active, an unknown price level passes that filter only when the unknown-price setting is on | PASS — The controlled filter fixture retained unknown price levels only when enabled with a 1-level cap. |
| Exact ticket price and unknown offers | With the exact ticket-price filter active, a qualifying exact offer passes the filter with either setting. If no exact offer qualifies, an unknown offer passes the filter only when the unknown-price setting is on | PASS — The controlled USD 40.00 cap kept the USD 39.00 exact offer and respected the unknown setting for starting and missing offers. |
| No price filter active | Toggling the unknown-price setting leaves the results unchanged | PASS — The controlled fixture returned the same four records with the unknown-price setting toggled and no active price filter. |
| Sort by rating, price level, or exact ticket price | Unknown values appear after known values | PASS — The controlled fixture asserted the order of all IDs for rating, price level, and exact price sorts, with unknowns last. |
| Open on selected date with unknown or variable hours | Place is not shown as confirmed open | PASS — The controlled date fixture excluded variable and unknown hours and retained the confirmed opening interval. |

### Case 13: Local Data Migration and Recovery

Load valid data from a supported older schema version, then test a failed migration, malformed data, and data from an unknown future version.

| Check | Expected result | Actual result |
|---|---|---|
| Supported older version | Data migrates and remains intact | PASS — Current remediation.test.mjs verifies supported version 1 and 2 data migrating to version 3, preserving independent plans and Trip preferences. |
| Migration failure | Original data remains available and is not overwritten | PASS — Recorded browser or fixture evidence: simulated quota failure returned a migration error and left the original stored value unchanged. |
| Malformed data | Recoverable error is shown with export or reset options | PASS — Recorded browser or fixture evidence: malformed JSON remained untouched; the error was shown and the recovery panel opened with Reset app data available. |
| Unknown future version | Data is reported as unsupported and is not overwritten | PASS — Recorded browser or fixture evidence: future-version data remained untouched, was reported as unsupported, and Reset app data was available. |

### Case 14: Keyboard and Assistive Technology

Use the app without a mouse and check calendar controls on desktop and phone layouts.

| Check | Expected result | Actual result |
|---|---|---|
| Main navigation and controls | Every control is keyboard reachable with visible focus | NOT TESTED — Chromium sent a physical Tab event and verified that focus advanced from Explore to Saved with visible-focus state. Calendar focus and drawer return are separately verified. Exhaustive keyboard traversal remains open. |
| Calendar dates | Keyboard navigation and activation work | PASS — Current Chromium focused the first Plan date and sent Right Arrow; focus moved to the second date. |
| Dynamic status updates | Changes are announced to assistive technology | BLOCKED — Screen-reader speech and announcements were not verified because an assistive-technology test session was unavailable. |
| Dialogs and drawers | Focus returns to the control that opened them | PASS — Current Chromium closed the 375-CSS-pixel drawer and observed focus on Open saved activities. |
| Phone touch targets | Targets are at least 44 CSS pixels in each dimension where practical | NOT TESTED — At 375 CSS pixels, the sampled main-navigation, calendar-date and route-action targets met 44 by 44 CSS pixels. Full control and dialog coverage is outstanding. |

### Case 15: Provider Offers and Exact Price Filtering

The selected authorized integrations return four activities for the selected date and standard adult ticket: one with an exact $39.00 per-person quote, one with an exact $45.00 quote, one with only a starting price of $25.00, and one with no available quote. Set the maximum exact price to $40.00 per person.

| Check | Expected result | Actual result |
|---|---|---|
| Exact quote below the limit | Activity remains visible with provider, ticket type, date/party applicability, quote time, original currency, and fee status | BLOCKED — No authorized live activity supplier is configured. The current USD 40.00 controlled filter fixture separates USD 39.00, USD 45.00, USD 25.00 starting and missing offers; this supplies calculation evidence only. |
| Exact quote above the limit | Activity is excluded when it has no other qualifying or unknown offer | BLOCKED — No authorized live activity supplier is configured. The current USD 40.00 controlled filter fixture separates USD 39.00, USD 45.00, USD 25.00 starting and missing offers; this supplies calculation evidence only. |
| Starting price | Activity follows the unknown-price setting and is labeled `From $25.00`; it is not described as meeting the limit | BLOCKED — No authorized live activity supplier is configured. The current USD 40.00 controlled filter fixture separates USD 39.00, USD 45.00, USD 25.00 starting and missing offers; this supplies calculation evidence only. |
| Missing quote, unknown-price setting on | Activity remains visible as `Cost unknown` | BLOCKED — No authorized live activity supplier is configured. The current USD 40.00 controlled filter fixture separates USD 39.00, USD 45.00, USD 25.00 starting and missing offers; this supplies calculation evidence only. |
| Missing quote, unknown-price setting off | Activity is excluded | BLOCKED — No authorized live activity supplier is configured. The current USD 40.00 controlled filter fixture separates USD 39.00, USD 45.00, USD 25.00 starting and missing offers; this supplies calculation evidence only. |
| Refresh changes a selected quote | User sees the change and must confirm before the saved snapshot and totals change | PASS — Current Chromium Demo retained the USD 30.00 snapshot after decline, then accepted the USD 31.00 refresh after explicit confirmation. Controlled Demo only. |
| Provider coverage wording | UI does not claim that offers cover every marketplace provider | PASS — The normal Explore detail panel showed the Demo provider offer and explicitly stated the offers were not exhaustive. This is a wording check; the live authorized supplier checks remain blocked. |

### Case 16: Traveler Counts and Currency Conversion

The traveler party is two adults and one child. Activity A has date- and party-applicable exact adult tickets at $30.00 each and a child ticket at $15.00, with fees included. Activity B has date- and party-applicable exact adult tickets at €20.00 each and a child ticket at €10.00, with fees included. The stored exchange-rate snapshot is 1 EUR = $1.10 USD. Set the trip budget to $140.00.

| Check | Expected result | Actual result |
|---|---|---|
| Activity A total | $75.00 for the activity | PASS — Controlled Chromium displayed USD 75.00 for two adults and one child. |
| Activity B original total | €50.00 retained and shown | PASS — Controlled Chromium displayed the EUR 50.00 original activity total alongside USD 55.00, retaining both original ticket snapshots. |
| Activity B USD equivalent | $55.00 estimated USD equivalent, with rate source and timestamp | PASS — Controlled Chromium displayed USD 55.00 and the stored EUR conversion source, rate and timestamp. |
| Trip total | $130.00 estimated USD equivalent | PASS — Controlled Chromium displayed the USD 130.00 trip total with the estimated USD equivalent label. |
| Budget status | Within budget, labeled as an estimated USD equivalent | PASS — Controlled Chromium displayed Within budget and the estimated USD equivalent label for the USD 140.00 budget. |
| Destination-local currency | Select a location in France and verify the default display currency is EUR | PASS — Recorded browser or fixture evidence: a controlled France location result selected EUR. |
| Currency coverage | Compare the selector with the configured source's supported currency list. Every supported code is selectable and searchable | PASS — Live Chromium matched all 166 returned codes to enabled selector options. Product search returned Japanese Yen by name and Swiss Franc by its ISO code. |
| Display currency change | Set the display currency to JPY with a fixture rate of 150 JPY per USD. The trip total also shows an estimated 19,500 JPY with rate details. Original quotes, USD amounts, filter results, and budget status stay the same. Reload and confirm JPY is still selected | NOT TESTED — Controlled Chromium displayed JPY 19,500 alongside USD 130.00 with rate details, preserved the plan and quotes, and retained JPY after reload. The same browser flow did not replay the Explore filter results. |
| Display-currency budget and filter inputs | With fixture rates of 150 JPY per USD and 0.8 EUR per USD, enter JPY 15,000 as the budget and EUR 8 as the ticket cap | PASS — Recorded browser or fixture evidence: JPY 15,000 was stored as USD 100, and EUR 8 converted to a USD 10 filter cap. |
| Missing display rate | Withhold the selected currency's rate and verify `Conversion unavailable` appears alongside available original and USD prices | PASS — Recorded browser or fixture evidence: with JPY omitted from the controlled rate response, the app displayed that conversion to JPY was unavailable and that original currency amounts remain visible. |

### Case 17: One Saved Activity in Multiple Lists

Save the same map result to an existing list and a newly created list, then remove it from only one list.

| Check | Expected result | Actual result |
|---|---|---|
| After saving to both lists | One saved-activity record is linked to both lists | PASS — Current Chromium saved Museum of Art in two lists and found one Saved activity card. |
| After removing from one list | Activity remains in the other list with the same saved-activity ID | PASS — Current Chromium removed Museum of Art from the new list while retaining its original list entry and single Saved activity card. |

### Case 18: Weather Forecast Coverage and Units

Use a weather provider response that covers January 1 through January 5 and schedule an activity for January 6.

| Check | Expected result | Actual result |
|---|---|---|
| Forecast coverage | Available date range is shown; January 6 is `Weather unknown`, with no extrapolated forecast or fit label | PASS — Controlled Chromium displayed forecast coverage through January 5 and Weather unknown on the January 6 scheduled activity. |
| Default weather units | Temperature is Fahrenheit, wind is miles per hour, and precipitation is inches | PASS — Recorded browser or fixture evidence: demo forecast displays Fahrenheit, miles per hour, and inches. |
| Alternate units | Metric display is available and all displayed values retain unit labels | PASS — Recorded browser or fixture evidence: metric temperature, wind, and precipitation conversions display unit labels. |
| Distance display | Miles are the default, with the selected unit labeled | PASS — Recorded browser or fixture evidence: mile and kilometer displays include their selected units. |

### Case 19: Local Backup and OAuth Token Safety

Export valid local data, inspect the backup, then restore it. Also test an invalid backup and Google Calendar authorization.

| Check | Expected result | Actual result |
|---|---|---|
| Export | Versioned JSON includes saved app data but no API secrets or OAuth tokens | PASS — Recorded browser or fixture evidence: backup serialization produced a versioned JSON round-trip and stripped injected API-key and access-token fields; source inspection found no Calendar token persistence in app storage. |
| Restore preview | Valid backup is validated and previewed before replacement | PASS — Recorded browser or fixture evidence: browser preview showed saved-record counts; replacement was disabled until confirmation, then restored data survived reload. |
| Invalid backup | Current local data remains intact and an error is shown | PASS — Recorded browser or fixture evidence: malformed backup showed a validation error and the current saved search remained unchanged. |
| OAuth authorization | Access and refresh tokens are not persisted in local storage or exported backup | BLOCKED — The controlled backup test strips injected credential fields. A live OAuth session and test account are required to verify token handling during authorization. |

### Case 20: Switch Between Trips

Create Plan A and Plan B with different dates, activities, and route orders. Switch from Plan A to Plan B in Plan, select **View Trip**, switch back to Plan A in Trip, and return to Plan.

| Check | Expected result | Actual result |
|---|---|---|
| Switch in Plan | The calendar and plan summary reflect Plan B | PASS — Controlled Chromium switched plans through the Plan dropdown and opened Trip on the selected museum plan. |
| Open Trip and switch plans | Trip opens on Plan B and shows its itinerary. Selecting Plan A refreshes the map, trip dates, itinerary, and route order for Plan A | PASS — Switching plans through the Trip dropdown changed itinerary and map markers; the separate dates and route orders were preserved. |
| Return to Plan | Plan A remains selected. Switching back to Plan B shows its original dates, activities, and route order | PASS — Returning to Plan retained the Trip-selected plan. Switching back showed the second plan and preserved its original activities in storage. |
| Per-plan Trip preferences | Changing selected days or travel mode on one plan does not change another plan | PASS — Controlled Chromium changed Plan A to walking and verified Plan B remained on driving. The stored selected day remained associated with Plan A. |
| No saved plans | Trip explains how to create a plan instead of presenting a broken or misleading selection | PASS — Recorded browser or fixture evidence: with no persisted plans, Trip displayed “No trip plan yet” and directed the user to Plan. |

### Case 21: Explore Filter Controls and Layout Switcher

In Demo mode, search Provo, Utah, open Filter and Sort, and search for "museum". Enable the selected-date filter and use a museum open from 09:00 to 18:00 local time. Save and restore the search. Check the phone/computer switch at a desktop viewport and a phone viewport.

| Check | Expected result | Actual result |
|---|---|---|
| Activity search | Museum of Art appears for "museum"; changing the search text updates local demo matches; an empty search is allowed and shows nearby places | PASS — Recorded browser or fixture evidence: "museum" showed Museum of Art, changing to "hiking" removed it, and clearing the search showed nearby places. |
| Opening-hours range | A 09:00–17:00 range includes the museum; a 09:00–19:00 range excludes it; incomplete or reversed times block search and saving | PASS — Recorded browser or fixture evidence: 09:00–17:00 included it, 09:00–19:00 excluded it, and incomplete/reversed times disabled both actions. |
| Saved search | Restoring the saved search restores activity search text and opening-hours settings | PASS — Recorded browser or fixture evidence: "museum", 09:00 start, and 17:00 end restored. |
| Restore after location error | A valid saved search clears an earlier location lookup error and runs at its saved location | PASS — Recorded browser or fixture evidence: after an unrecognized location showed an error, restoring Provo weekend cleared it and displayed the Demo map and results. |
| Phone/computer modes | The bottom-right control switches modes and indicates the active layout; phone mode fits a phone-width viewport without horizontal overflow | PASS — Recorded browser or fixture evidence: switcher changed modes; at a 375-pixel viewport, phone layout and document were both 375 pixels wide. |
| Sort control | Sort by remains readable and compact within Filter and Sort | PASS — Recorded browser or fixture evidence: control width measured at 272 pixels (17 rem). |

### Case 22: Explore Layout and Fixed Filters

Open Filter and Sort, scroll through its controls, and then close it. Check Explore content placement, the heading, and the layout switcher in phone mode.

| Check | Expected result | Actual result |
|---|---|---|
| Fixed Filter and Sort | The panel stays anchored to the viewport; scrolling its controls does not scroll the page behind it | PASS — Recorded browser or fixture evidence: panel remains fixed, scrolls internally, and keeps the page stationary; closing it restores page scrolling. |
| Explore content placement | Location and weather remain in the sidebar; activity results are shown below the map | PASS — Recorded browser or fixture evidence: location and forecast stay in the sidebar; activity results moved below the map. |
| Explore heading on phone | “Find somewhere worth going.” wraps within the available width, scales down, and has tighter top spacing | PASS — Recorded browser or fixture evidence: at 320-pixel phone width, the heading scaled to 21.6 pixels, allowed natural wrapping, and stayed within the viewport. |
| Explore list access | A phone user can hide the map and go directly to activity results with the Map/List toggle | PASS — Recorded browser or fixture evidence: List hid the map while keeping Activity results visible; Map restored the map. |
| Explore search retry | A failed or delayed nearby search stops loading, explains the failure, preserves the selected location, and offers Retry | PASS — Current controlled production Chromium recovered from provider failure and stalled response body, keeping the selected location and retrying successfully. |
| Selected activity details | Details appear directly below the selected activity card and stay with that activity | PASS — Recorded browser or fixture evidence: selecting a result showed its description and details immediately beneath its card. |
| Phone tab overflow | Explore, Saved, Plan, and Trip have no clipped content or horizontal scrolling at phone widths | PASS — Recorded browser or fixture evidence: all four tabs had no horizontal overflow at 320-pixel and 375-pixel viewport widths. |
| Trip return-to-origin control | The checkbox and label stay together without clipping at phone width | PASS — Recorded browser or fixture evidence: at 320-pixel viewport width, the label remained one flex-aligned control without horizontal overflow. |
| Layout switcher icon | Only the icon for the alternate layout is shown, and its label names the layout it will switch to | PASS — Recorded browser or fixture evidence: computer mode shows only the phone icon and label; phone mode shows only the computer icon and label. |

### Case 23: Weekly Forecast and Map-Linked Activity Search

In Demo mode, search Provo, Utah, then search for "museum" in Filter and Sort. Check the forecast and compare result numbering with the map pins. Select the result and its corresponding pin. Clear the activity search and search for nearby places again.

| Check | Expected result | Actual result |
|---|---|---|
| Weekly forecast | All seven days appear in one row in a blue-tinted box with thermometer icons and no introductory “The week ahead” heading | PASS — Recorded browser or fixture evidence: all seven forecast cards appeared in one row with temperature icons; neither “The week ahead” nor “LOCAL FORECAST” appeared, and expanding a day and switching to metric still worked. |
| Search placement | Activity search and its Search activities action are in Filter and Sort, with no separate activity search input beside the location controls | PASS — Recorded browser or fixture evidence: activity search and its action are in the filter panel; the separate activity input is absent. |
| Results placement | Search results appear below the map and are filtered by the activity search and other selected filters | PASS — Recorded browser or fixture evidence: the museum result appeared below the map; activity search and opening-hours filters changed the results. |
| Map markers | Each visible result has a numbered pin; map pins and result numbers match, and selecting either selects the same activity | PASS — Recorded browser or fixture evidence: the one-result museum search showed matching pin and list numbers; clearing the query showed four matching numbered pins and results, with selection synchronized in both directions. |
| Clear activity search | An empty activity search shows nearby places without an activity-category restriction | PASS — Recorded browser or fixture evidence: clearing the activity search showed four nearby places. |

### Case 24: Compact Filter Groups and Forecast Presentation

In Demo mode, open Filter and Sort and inspect the dropdowns, rating and pricing sections, and activity-search field. Check the weekly forecast and switch measurement units.

| Check | Expected result | Actual result |
|---|---|---|
| Compact dropdowns | Filter and Sort dropdowns use compact heights and widths while their options remain readable | PASS — Recorded browser or fixture evidence: all four dropdowns measured 35 pixels high; the three main filters measured 272 pixels wide and the unit selector 128 pixels; all options remained available. |
| Rating section | Minimum rating is enclosed by an outlined Rating group | PASS — Recorded browser or fixture evidence: the Rating fieldset had a solid outline and contained the minimum-rating control. |
| Pricing section | Maximum price level, maximum exact ticket price, and unknown-price checkbox appear together in an outlined Pricing group | PASS — Recorded browser or fixture evidence: all three controls appeared inside the bordered Pricing fieldset, and the unknown-price checkbox toggled off and back on. |
| Activity search label | The duplicate visible “Search” label is absent while the input remains accessibly named | PASS — Recorded browser or fixture evidence: no standalone visible “Search” label remained and the input's accessible name was “Activity search”. |
| Forecast heading | “Weather” titles the box; “LOCAL FORECAST” and “The week ahead” are absent; weekly weather cards and the measurement switch remain available | PASS — Recorded browser or fixture evidence: “Weather” appeared above all seven forecast cards, without “LOCAL FORECAST” or “The week ahead”; the measurement switch remained available. |

### Case 25: Opening Date, Map Scrolling, and Saved Search Placement

In Demo mode, open Filter and Sort, enable **Open on selected date**, and inspect the date and opening-time controls. Check the weather title, map scrolling, and saved-search position on Explore.

| Check | Expected result | Actual result |
|---|---|---|
| Opening date group | Enabling the date filter reveals a date selector inside an outlined Opening date group; optional time controls remain in the group | PASS — Recorded browser or fixture evidence: enabling the checkbox revealed the date selector and both optional time controls inside a solid-outline Opening date fieldset; the date selector accepted Dec 5, 2026. |
| Unknown-price option | The checkbox is inside the outlined Pricing group and remains operable | PASS — Recorded browser or fixture evidence: the checkbox was inside Pricing and toggled off and back on. |
| Weather title | The blue forecast box is titled “Weather” without restoring “The week ahead” | PASS — Recorded browser or fixture evidence: the box displayed “Weather” above seven daily cards and had no “The week ahead” heading. |
| Map scroll behavior | Scrolling the Explore page moves the map upward with the page instead of keeping it fixed | PASS — Recorded browser or fixture evidence: the map wrapper computed to static positioning and moved upward by 500 pixels when the page scrolled 500 pixels. |
| Saved searches position | Saved searches appear in the sidebar directly below the Start with a place section | PASS — Recorded browser or fixture evidence: the sidebar children placed the saved-search panel immediately after the location and weather panel. |

### Case 26: Scheduled Activity Removal

In Demo mode, remove a scheduled activity from the Plan calendar. Check cancellation, confirmation, and whether its saved copy remains available.

| Check | Expected result | Actual result |
|---|---|---|
| Remove control | Each scheduled activity shows a direct **Remove from plan** control without opening Details | PASS — Chromium found the direct Remove from plan button on the calendar card without opening Details. |
| Cancel removal | Canceling the confirmation leaves the scheduled activity unchanged | PASS — Canceling the confirmation left the scheduled occurrence in storage. |
| Confirm removal | Confirming removes that scheduled occurrence from the plan and route order but leaves its saved activity available | PASS — Confirmation removed the scheduled occurrence and its route-order ID and retained the saved-activity ID. |

## Out of scope

- Booking activities, hotels, flights, or transportation
- Taking payments
- Scraping reviews, ratings, prices, or schedules from websites
- Guaranteeing that the app displays every activity in an area
- Automatically changing plans or calendar events when the forecast changes
- Automatically synchronizing every app change with Google Calendar
- Sharing plans between user accounts
- Guaranteeing real-time traffic or exact arrival times
- Rating-provider integrations without authorized API access
- Additional tab that includes a flight finder
- Travel advisories pulled from: travel.state.gov displayed in a similar format as the weather forecast

### API references

- Photon geocoder: https://github.com/komoot/photon
- OpenStreetMap tile policy: https://operations.osmfoundation.org/policies/tiles/
- Regional Overpass services: https://wiki.openstreetmap.org/wiki/Overpass_API
- OSRM API: https://project-osrm.org/docs/v5.24.0/api/
- Open-Meteo Forecast API: https://open-meteo.com/en/docs
- Tripadvisor Terra platform: https://docs.terra.tripadvisor.com/docs/overview
- Expedia Rapid Activities API: https://developers.expediagroup.com/rapid/activities
- Google Calendar event creation: https://developers.google.com/workspace/calendar/api/guides/create-events


## Team workflow

Who is responsible for which features and other parts of the project:
- We will take turns committing and plan to all work on it at the same time.

### Proposed build sequence (planning only)

1. **Set the foundation.** Choose the framework and map library, establish the four-tab responsive shell, define the app data and provider contracts, and plan versioned local storage. Keep plans client-side and limit the stateless proxy to protected supplier-price and currency-rate requests.
2. **Build Explore and Saved.** Implement location search, maps, radius handling, activity filters and ratings, weather, approved provider offers, saved searches, and lists. Include the offline demo path so later features can use consistent sample data.
3. **Build Plan and pricing.** Add the calendar and saved-activity panel, scheduling and location time zones, independent plans, traveler counts, applicable provider quotes, currency display, daily/week/trip totals, and plan comparison.
4. **Build Trip and calendar integrations.** Add the trip map, day and travel-mode controls, route directions, and user-applied route-order suggestions. Then connect the selected plan to Google Calendar and provide the `.ics` fallback.
5. **Harden and verify.** Complete loading/error handling, migrations and backup/restore, accessibility, responsive layouts, and credential protections. After implementation, work through the specification's validation cases and broader browser, offline-demo, provider, and calendar checks.
