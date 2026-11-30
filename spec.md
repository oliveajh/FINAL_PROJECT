# Near Me: Activity Finder and Trip Planner

## Purpose

Help someone find activities near a location, save interesting places, and plan one or more possible trips. The user can compare weather-based plans, view routes by day, and save a selected plan to Google Calendar.

## Inputs

### Map Page: Search and Location

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Location | Place name, address, or postal code | Blank | Search box with suggestions |
| Activity search | Optional text, such as “hiking trails” or “museums” | Blank | Search box |
| Search radius | 0.1–50 km or 0.1–31.1 miles | 10 km | Number box |
| Radius preset | 5, 10, 15, 20, or 25 miles | 10 miles | Buttons in Filter and Sort panel |
| Distance unit | Kilometers or miles | Kilometers | Dropdown |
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
| Activity date | Calendar date | Selected date | Calendar |
| Activity start time | Local time | 10:00 a.m. | Time picker |
| Activity duration | 15 minutes–24 hours, in 15-minute increments | 60 minutes | Number box or dropdown |
| Activity name | Text, up to 80 characters | Place name for saved activities | Text box |
| Activity location | Place name or address | Place address when available | Text box |
| Activity setting | Indoor, outdoor, or flexible | Flexible | Dropdown |

The user can create, rename, duplicate, and delete plans. Each plan has its own scheduled activities and route order.

### Trip Map Page

| Input | Units and range | Default | Control |
|---|---|---:|---|
| Days to display | Day 1 through the final trip day; any combination | All days | Day buttons or checkboxes |
| Travel mode | Driving, walking, bicycling, or transit | Driving | Dropdown |
| Starting location | Place name or address | First activity of the day | Search box |
| Return to starting location | On or off | Off | Checkbox |
| Optimize route | On or off | On | Button or checkbox |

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

### Route Planning

For each selected day:

1. Collect the scheduled activity locations for that day.
2. Use the selected travel mode to request route distances and durations.
3. Optimize the stop order when the route service supports optimization for that request.
4. If optimization is unavailable, keep the user’s current order and label the route **Not optimized**.
5. Let the user manually reorder stops.

Show route distance and estimated travel time for each leg and for the full day. Route estimates may change with the selected travel mode.

## Outputs

### Map Page

- A map showing the searched location, radius circle, and activity markers.
- A location information card with the selected location, current conditions, and a seven-day hourly weather forecast.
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
- A plan selector for Plan A, Plan B, Plan C, and additional plans.
- A weather profile and forecast-fit indicator for each plan.
- A trip start date and trip-length input.
- A **View Trip** button that opens the Trip Map page for the selected plan.

### Trip Map Page

- A map with the locations and route for the selected plan.
- An itinerary sidebar grouping activities by day, with each activity’s time, name, location, and details.
- Day controls to show all days, hide selected days, or show only one day.
- A travel-mode selector and an **Optimize Route** control.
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

The Map tab opens with a location search box on the left and a map beside it. After the user searches, show the location and weather in the left sidebar. Keep the activity list in that sidebar. Place the **Filter and Sort** button at the top and open its controls in a panel on the right.

On desktop, hovering over an activity marker or result shows a short preview. Clicking it opens the full details and save controls. On a phone, tapping an activity opens its details.

Use clear labels for rating sources. Do not combine ratings from different websites into a single score. The first version should use Google Places ratings. Add other rating sources only through their approved APIs and with their required attribution. Do not scrape review websites.

Store saved searches, lists, plans, and calendar entries in the browser so they remain after a refresh. Store Google Calendar event IDs to prevent duplicate events when a plan is saved again.

On a phone, stack the map, sidebar, filters, and calendar controls so users can reach them without horizontal scrolling.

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

### Case 3: Route Optimization

Use a controlled travel-time table for one day. Start at Hotel H and visit A, B, and C. The route does not return to the hotel.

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
| Optimized stop order | A, B, C | Fill in after implementation |
| Total travel time | 9 minutes | Fill in after implementation |

### Case 4: Save One Plan to Google Calendar

Create Plan A with one activity and Plan B with a different activity. Select Plan B and save it to Google Calendar.

| Check | Expected result | Actual result |
|---|---|---|
| Events added | Plan B’s scheduled activities only | Fill in after implementation |
| Plan A activities | Not added | Fill in after implementation |
| Save Plan B again | Existing event updates; no duplicate is created | Fill in after implementation |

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

## API References

- Google Places Nearby Search: https://developers.google.com/maps/documentation/places/web-service/nearby-search
- Google Places fields and ratings: https://developers.google.com/maps/documentation/places/web-service/data-fields
- Google Places attribution policies: https://developers.google.com/maps/documentation/places/web-service/policies
- Google Routes travel modes: https://developers.google.com/maps/documentation/routes/route-opt
- Google Routes waypoint optimization: https://developers.google.com/maps/documentation/routes/opt-way
- Open-Meteo Forecast API: https://open-meteo.com/en/docs
- Tripadvisor Terra platform: https://docs.terra.tripadvisor.com/docs/overview
- Expedia Rapid Activities API: https://developers.expediagroup.com/rapid/activities
- Google Calendar event creation: https://developers.google.com/workspace/calendar/api/guides/create-events