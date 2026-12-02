# Near Me: Activity Finder and Trip Planner

## Purpose

Help someone find activities near a location, save interesting places, and plan one or more possible trips. The user can compare weather-based plans, view routes by day, and save a selected plan to Google Calendar.

### Implementation assumptions

- Implementation type: a client-side web application with no application backend.
- Primary build target: desktop web, with the responsive mobile behavior defined below.
- Persistence: browser local storage only. There are no user accounts or server-shared plans.
- APIs: Google Places, Google Routes, Google Maps, Google Calendar OAuth, and Open-Meteo.
- API credentials: API keys and OAuth client configuration must be supplied through the build environment. Browser-exposed keys must be restricted to approved origins and APIs.
- Framework, map rendering library, and route UI may be selected by the implementer, but all required behavior in this document must be preserved.
- Use US customary units in the interface by default. The app may offer kilometers as an alternate display unit.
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
- Maximum cost estimate, in US dollars
- Unknown-price inclusion setting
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
- Optional user cost estimate, in US dollars
- Optional duration, in minutes
- Optional setting: indoor, outdoor, or flexible
- List ID

### List

- Unique ID
- Name
- Ordered or unordered activity IDs

### Plan

- Unique ID
- Name, maximum 40 characters
- Start date
- Trip length, 1–30 days
- Weather profile
- Ordered scheduled activities
- Route order for each day
- Google Calendar event-ID mappings
- Trip budget, in US dollars
- Budget warning state

### Scheduled Activity

- Unique ID
- Saved-activity ID or manually entered activity
- Name
- Location
- Date
- Start time
- Duration, in minutes
- Setting: indoor, outdoor, or flexible
- Optional saved cost estimate, in US dollars
- Optional reservation requirement
- Optional reservation information URL
- Place opening-hours information for the activity date

### Other State

- Selected tab
- Selected plan ID
- Selected calendar date
- Selected trip-day controls
- Selected travel mode
- Google Calendar authorization state
- Google Calendar event-ID mappings by plan and activity

## Inputs

### Map Page: Search and Location

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Location | Place name, address, or postal code | Blank | Search box with suggestions |
| Activity search | Optional text, such as “hiking trails” or “museums” | Blank | Search box |
| Search radius | 0.1–50 km or 0.1–31.1 miles | 10 miles | Number box |
| Radius preset | 5, 10, 15, 20, or 25 miles | 10 miles | Buttons in Filter and Sort panel |
| Distance unit | Kilometers or miles | Miles | Dropdown |
| Activity categories | Categories returned by the places service | All | Checkboxes |
| Minimum rating | 0–5 stars | No minimum | Slider or dropdown |
| Maximum price level | Free, inexpensive, moderate, expensive, or very expensive | Any | Dropdown |
| Maximum estimated activity cost | Dollars per person; $0–$1,000 | Off | Number box |
| Include activities with unknown prices | On or off | On | Checkbox |
| Open on selected date | On or off | Off | Checkbox |
| Sort by | Closest, highest rated, or lowest price level | Closest | Dropdown |

The user can save the current location, activity search, radius, date, and filters as a named **Saved Search**. Selecting a saved search restores those settings and runs the search again.

### Activity Details and Saved Lists

When saving a map result, the user can choose an existing named list or create a new list. The user can create, rename, and delete lists.

Each activity can have an optional user-entered cost estimate, duration, and indoor/outdoor/flexible label.

### Calendar Page

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Trip start date | Calendar date | Today | Date picker |
| Trip length | 1–30 days | 7 days | Number box |
| Calendar view | 7-day, week, or month | 7-day | Buttons or dropdown |
| Plan name | Text, up to 40 characters | Plan A | Text box |
| Weather profile | Any, sunny/outdoor, or rainy/indoor | Any | Dropdown |
| Trip budget | US dollars per trip; $0–$100,000 | Off | Number box |
| Activity date | Calendar date | Selected date | Calendar |
| Activity start time | Local time | 10:00 a.m. | Time picker |
| Activity duration | 15 minutes–24 hours, in 15-minute increments | 60 minutes | Number box or dropdown |
| Activity name | Text, up to 80 characters | Place name for saved activities | Text box |
| Activity location | Place name or address | Place address when available | Text box |
| Activity setting | Indoor, outdoor, or flexible | Flexible | Dropdown |

The user can create, rename, duplicate, and delete plans. Each plan has its own scheduled activities and route order.

The plan start date and trip length define the date range displayed in the Trip Map tab. Changing that range does not change scheduled activity dates or times. Activities remain unchanged in the Calendar tab; the Trip Map shows only activities within the selected plan date range.

### Trip Map Page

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

Convert the user’s radius into meters for the places search:

- Kilometers to meters: `radius_meters = radius_km × 1,000`
- Miles to meters: `radius_meters = radius_miles × 1,609.344`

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
- A price-level filter shows places at or below the selected price level.
- A numeric cost filter only applies when an activity has a known estimate.
- Unknown-price activities follow the user’s “Include activities with unknown prices” setting.
- Show ratings by source, such as Google, rather than combining different sources into one rating.

### Weather Plans

Each plan stores its own name, weather profile, activities, dates, and route order.

- A sunny/outdoor plan is marked **Weather fit** when the precipitation probability during a scheduled outdoor activity is 30% or lower.
- A rainy/indoor plan is marked **Weather fit** when scheduled activities during forecast rain are labeled indoor or flexible.
- For precipitation probability above 40%, flag an outdoor activity with a weather notice.
- Between 30% and 40%, show the forecast without a fit label.
- If the forecast is unavailable for a date, show **Weather unknown**.
- Weather notices never delete or move activities. The user decides which plan to use.

Switching between plans changes the displayed schedule and route. It does not overwrite the other plans.

### Calendar Events

For each scheduled activity:

- `end time = start time + duration`
- Dragging a saved activity onto a calendar date uses a default start time of 10:00 a.m. and a default duration of 60 minutes. The user can edit both.

### Trip Budget

- Activity cost is the scheduled activity’s known estimated cost in US dollars.
- `day_total = sum(activity costs for that calendar date)`
- `trip_total = sum(activity costs for all scheduled dates)`
- Unknown activity costs are excluded from totals and shown as `Cost unknown`.
- Known costs plus unknown-cost activities may be compared only as `Estimated minimum` if all unknown costs are treated as $0.
- If the trip budget is set and `trip_total > trip_budget`, show `Over budget by $<amount>` with the amount rounded to the nearest US dollar.
- If the trip budget is set and `trip_total <= trip_budget`, show `Within budget`.
- The daily and trip totals include only activity costs, not lodging, meals, transportation, or taxes unless the user separately enters that information; the app never adds hidden fees.

### Opening Hours and Reservations

- For a planned date, show `Open`, `Closed`, `Hours vary`, or `Hours unknown`.
- If the planned start time is outside the place’s known hours, show `May be closed at 10:00 a.m.` using the activity’s scheduled time.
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
- `known_cost_total = sum of known activity costs`
- `travel_time_total = sum of successfully calculated route legs`
- `weather_fit = Weather fit, Weather unknown, or Not weather fit`
- `budget_status = Within budget, Over budget, or No budget set`

Plans may be compared in a side-by-side table or cards. The table must show name, weather fit, activity count, known cost, total travel time, and budget status.

## Outputs

### Map Page

- A map showing the searched location, radius circle, and activity markers.
- A location information card with the selected location, current conditions, and a seven-day weather summary. Selecting a day expands its hourly forecast.
- A left sidebar with location search, weather, saved searches, and activity results.
- A **Filter and Sort** button at the top. It opens a right-side panel with radius presets and custom radius, activity categories, rating, price, open-on-date, and sorting controls.
- Activity details on hover or click, including name, category, address, distance, ratings with their sources, price information, and available opening hours.
- A save button on each activity, with an option to save it to a named list.
- A way to add an activity directly to a calendar date.

### Calendar Page

- A seven-day calendar by default, with options for week and month views.
- A sidebar containing saved activity lists. The user can select an activity to see its details and drag it onto a calendar date.
- Calendar entries showing activity name, time, duration, and location.
- Controls to edit, move, or remove scheduled activities.
- Each scheduled activity shows opening-hours status for the planned date and reservation guidance when available.
- The plan summary shows the trip budget, daily cost totals, whole-trip known-cost total, and unknown-cost count.
- Unknown costs are displayed as `Cost unknown`, not as $0.
- A plan selector for Plan A, Plan B, Plan C, and additional plans.
- A weather profile and forecast-fit indicator for each plan.
- A trip start date and trip-length input.
- A **View Trip** button that opens the Trip Map page for the selected plan.
- A **Compare Plans** button opens a side-by-side comparison of selected plans.

### Trip Map Page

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

Offer a **Download .ics file** option if Google sign-in is unavailable. The user can import the file into Google Calendar. The `.ics` import is a one-time copy and does not automatically sync later changes.

## Look and feel

The app has three tabs:

1. **Map** — find nearby activities.
2. **Calendar** — organize activities and compare weather plans.
3. **View Trip** — see the selected plan and its routes on a map.

Use a warm vintage-travel visual theme:

- Main colors: deep navy for text and navigation, warm cream for backgrounds, terracotta for primary actions, sage green for weather-fit and indoor activities, and ochre yellow for warnings.
- Use a subtle paper texture, rounded cards, and thin luggage-tag style borders without reducing readability.
- Primary navigation and major actions use a tag, stamp, or old-fashioned luggage-label shape.
- Decorative luggage tags may appear beside buttons or in page headers, but text must remain a normal readable label.
- Use a compact, readable map control style and consistent iconography across desktop and phone layouts.
- Use clear success, warning, error, and unknown-state colors that remain understandable without relying on color alone.
- All text must meet readable contrast standards; focus states must have a visible outline.
- Use plain, friendly wording and avoid excessive vintage decoration around data, forms, and warnings.

The Map tab opens with a location search box on the left and a map beside it. After the user searches, show the location and weather in the left sidebar. Keep the activity list in that sidebar. Place the **Filter and Sort** button at the top and open its controls in a panel on the right.

On desktop, hovering over an activity marker or result shows a short preview. Clicking it opens the full details and save controls. On a phone, tapping an activity opens its details.

Use clear labels for rating sources. Do not combine ratings from different websites into a single score. The first version should use Google Places ratings. Add other rating sources only through their approved APIs and with their required attribution. Do not scrape review websites.

Store saved searches, lists, plans, and calendar entries in the browser so they remain after a refresh. Store Google Calendar event IDs to prevent duplicate events when a plan is saved again.

On a phone, stack the map, sidebar, filters, and calendar controls so users can reach them without horizontal scrolling.

### Required behavior and edge cases

### Dates and Time

- Calendar dates are interpreted in the user’s local time zone.
- Activity times use the selected date and 12-hour display in the interface.
- Stored ISO date values use the format `YYYY-MM-DD`.
- Stored ISO time values use the format `HH:mm`.
- Changing a plan's start date or trip length changes only the date range shown in the Trip Map tab; it does not shift, reschedule, or delete existing activities.
- The app must not shift an existing activity by a day when the browser time zone changes.
- A daylight-saving-time overlap or gap must not change the scheduled local time.

### Location Search

- Geocode location text before running a place search.
- If geocoding finds no match, show “Location not found” and leave the previous valid location unchanged.
- If geocoding finds multiple matches, show a short list of matches and require the user to choose one.
- Browser geolocation may be offered as an optional control. A denied, timed-out, or unavailable geolocation request must not erase the current location.
- A search may return no activities. Show “No activities found” with the active radius and filters.

### Places Results

- Request only the fields needed for the required display and route inputs.
- Places that lack a valid latitude and longitude are not shown on the map or included in routes.
- Price levels use this display mapping:
  - `0`: Free
  - `1`: Inexpensive
  - `2`: Moderate
  - `3`: Expensive
  - `4`: Very expensive
- Maximum estimated activity cost is measured in US dollars per person.
- Preserve each rating source and do not calculate or display a combined average.
- Opening hours are informational and do not silently remove an activity unless the user enables “Open on selected date.”

### Weather

- Use the selected location coordinates and trip dates for the Open-Meteo forecast request.
- Preserve the forecast unit convention returned by Open-Meteo unless the interface explicitly offers a unit selector.
- Weather-fit calculations use precipitation probability for the scheduled activity date and local hour when available.
- If hourly precipitation is unavailable, use the closest available daily precipitation probability and show “Hourly forecast unavailable.”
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
- Request the minimum calendar scope necessary to create and update events.
- If authorization fails or is canceled, keep the app plan unchanged and offer `.ics` download.
- Event descriptions must identify that the event was created from Near Me and include the selected activity details.
- Event-ID mappings must be stored by plan and scheduled activity.
- Retrying a save must update only events mapped to the selected plan and must remove mappings for no-longer-scheduled activities.

### Drag and Keyboard Behavior

- Dragging an activity onto the calendar is not the only way to schedule it.
- Provide an add or edit action that can schedule the same activity by date and time.
- Activity details and every app control must be keyboard reachable.
- Calendar activity changes must provide visible feedback after move, edit, duplicate, or removal.

### Loading and Error States

- Show an inline loading state while searching locations, loading places, requesting weather, calculating routes, or saving calendar events.
- Disable duplicate submission while an API request is in progress.
- Keep the last valid displayed data visible when a refresh request fails.
- Use plain-language errors and include no API keys or access tokens in visible messages or logs.
- API quota or permission failures must say that data could not be loaded and offer retry and local-app fallback actions where relevant.

### Local Storage

- Treat missing, malformed, or unsupported saved JSON as corrupt data.
- Do not silently overwrite corrupt browser data. Offer “Reset app data” after displaying a recoverable error.
- Validate loaded values against declared ranges and enums.
- If browser storage is unavailable or full, tell the user which save action failed and keep the in-memory state usable for the current session.

### Demo Mode

- Demo mode is a built-in, clearly labeled mode and never calls live APIs.
- Bundled sample data includes at least one location, multiple activities, one indoor and one outdoor activity, Plan A and Plan B, opening-hours cases, a reservation-needed case, sunny and rainy forecasts, route estimates, and known and unknown costs.
- Demo mode must include a visible `Demo data` label in map, calendar, route, and comparison views.
- Exiting demo mode must not delete saved browser plans or lists.
- Starting demo mode must not overwrite the user’s live or locally stored plans.
- Google Calendar actions may be simulated in demo mode and must state that no real calendar event was created.

## Validation

Fill in the **Actual result** column after checking the app.

### Case 1: Radius Conversion and Filtering

Inputs:

- Search radius: 10 miles
- Activity A is 5 miles from the searched location.
- Activity B is 9.9 miles from the searched location.
- Activity C is 10.1 miles from the searched location.

| Output | Expected result | Actual result |
|---|---:|---|
| Radius sent to the places search | 16,093.44 meters | Fill in after implementation |
| Activity A | Shown | Fill in after implementation |
| Activity B | Shown | Fill in after implementation |
| Activity C | Hidden | Fill in after implementation |

### Case 2: Weather Plans Stay Separate

Use a saved forecast with an 80% precipitation probability during a scheduled activity.

- Plan A is named “Sunny Plan” and contains an outdoor hike.
- Plan B is named “Rainy Plan” and contains an indoor museum visit.
- Both plans use the same date.

| Check | Expected result | Actual result |
|---|---|---|
| Plan A weather status | Outdoor activity receives a rain notice | Fill in after implementation |
| Plan B weather status | Indoor activity is marked weather fit | Fill in after implementation |
| Switching from Plan A to Plan B | Displays the museum visit | Fill in after implementation |
| Switching back to Plan A | The hike remains scheduled | Fill in after implementation |
| Default weather display | Seven-day summary is shown | Fill in after implementation |
| Selecting a forecast day | That day's hourly forecast expands | Fill in after implementation |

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
| Suggested stop order after H | A, B, C | Fill in after implementation |
| Total travel time | 9 minutes | Fill in after implementation |
| Saved itinerary before applying suggestion | Remains C, B, A | Fill in after implementation |

### Case 4: Save One Plan to Google Calendar

Create Plan A with one activity and Plan B with a different activity. Select Plan B and save it to Google Calendar.

| Check | Expected result | Actual result |
|---|---|---|
| Events added | Plan B’s scheduled activities only | Fill in after implementation |
| Plan A activities | Not added | Fill in after implementation |
| Save Plan B again | Existing event updates; no duplicate is created | Fill in after implementation |

### Case 5: Trip Date Range Does Not Reschedule Activities

Create a plan starting January 1 with a trip length of 3 days. Add Activity A on January 1 at 10:00 a.m., Activity B on January 2 at 11:00 a.m., and Activity C on January 4 at 2:00 p.m. Then change the plan start date to January 2 and its length to 2 days.

| Check | Expected result | Actual result |
|---|---|---|
| Trip Map before changing the date range | Activities A and B are shown; Activity C is outside the range | Fill in after implementation |
| Trip Map after changing the date range | Only Activity B is shown | Fill in after implementation |
| Calendar activities after changing the date range | All three activities retain their original dates and times | Fill in after implementation |

### Case 6: Trip Budget

Inputs:

- Plan A has three activities costing $20.00, $35.00, and $15.00 per person.
- A fourth activity has an unknown cost.
- The trip budget is $60.00.

| Output | Expected result | Actual result |
|---|---:|---|
| Day or trip known-cost total | $70.00 | Fill in after implementation |
| Unknown-cost label | Cost unknown shown separately | Fill in after implementation |
| Budget status | Over budget by $10.00 | Fill in after implementation |

### Case 7: Plan Comparison

Create Plan A and Plan B with different weather fit, costs, and travel times.

| Check | Expected result | Actual result |
|---|---|---|
| Comparison shows both plans | Plan A and Plan B appear side by side | Fill in after implementation |
| Weather fit | Each plan shows its own status | Fill in after implementation |
| Cost and travel time | Each plan shows its independently calculated totals | Fill in after implementation |

### Case 8: Opening Hours, Reservations, and Demo Mode

Inputs:

- A demo place is scheduled outside its listed hours.
- A second demo place indicates that reservations are required.
- The app has no API key or internet connection.

| Check | Expected result | Actual result |
|---|---|---|
| Opening-hours warning | The place is shown as possibly closed at the scheduled time | Fill in after implementation |
| Reservation label | Reservation required is shown | Fill in after implementation |
| Demo map and plans | Sample locations and Plan A/Plan B are available | Fill in after implementation |
| Demo Calendar action | No real Google Calendar event is created | Fill in after implementation |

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

### API references

- Google Places Nearby Search: https://developers.google.com/maps/documentation/places/web-service/nearby-search
- Google Places fields and ratings: https://developers.google.com/maps/documentation/places/web-service/data-fields
- Google Places attribution policies: https://developers.google.com/maps/documentation/places/web-service/policies
- Google Routes travel modes: https://developers.google.com/maps/documentation/routes/route-opt
- Google Routes waypoint optimization: https://developers.google.com/maps/documentation/routes/opt-way
- Open-Meteo Forecast API: https://open-meteo.com/en/docs
- Tripadvisor Terra platform: https://docs.terra.tripadvisor.com/docs/overview
- Expedia Rapid Activities API: https://developers.expediagroup.com/rapid/activities
- Google Calendar event creation: https://developers.google.com/workspace/calendar/api/guides/create-events