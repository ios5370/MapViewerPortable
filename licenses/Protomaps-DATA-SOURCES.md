# Map data sources, sizes and licensing

## Protomaps basemap

- Project: <https://protomaps.com/>
- Daily build channel: <https://maps.protomaps.com/builds>
- Build metadata: <https://build-metadata.protomaps.dev/builds.json>
- Download host: `https://build.protomaps.com/<yyyyMMdd>.pmtiles`
- Current format: PMTiles v3, vector tiles (MVT), zoom 0–15.
- Sample build used for planning: **20261109.pmtiles**, tileset version **4.15.2**, uploaded 2026-11-09.
- Exact size from metadata: **139,407,008,771 bytes** = **129.83 GiB** (about 139.4 GB decimal).
- Expected BLAKE3 for that build: `486b01339886dc58b27f2ee70ee74badece550a8a0f4da980a67e9a9252d84a7`.
- The current daily build (2026-11-10) is 139,416,504,818 bytes, version 4.15.2, BLAKE3 `402cf3e34299f3c2ff7a6e6865700d59981683e9c5deb19b77d13e1596fc8175`.

The metadata file is the authority for the selected date; it reports `key`, `size`, `version`, `b3sum`, `md5sum` and `uploaded`.

## T.REX ARMS offline topographic pack

- Map app: <https://maps.trex-arms.com/>
- Tile host: `https://tiles.trex-arms.com/maps/`
- Publisher: T.REX ARMS. The offline copy is an unofficial local extract, not an
  endorsed T.REX product. Keep `<trex pack>\ATTRIBUTION.md` with the data.
- Current format: PMTiles v3. Features are gzip MVT vector tiles in the
  OpenMapTiles schema plus T.REX thematic layers. Hillshade and elevation are
  512 px WebP raster tiles; elevation uses Terrarium encoding.
- Current working copy: `<trex pack>\data`. It is not part of the
  framework seed, Git repository or deployment manifest. The server reads a
  configured `trexRoot` or `Maps\UserData\OfflineMaps\T-Rex`.
- Tennessee: 229 MB features (z0-13), 6.3 GB hillshade (z0-15), 76 MB elevation
  (z0-11).
- United States: 12 GB features (z0-13), 5.2 GB elevation (z0-11), and a
  complete layered hillshade: z0-8 world (50 MB), z9-13 lowzoom (37 GB) and
  z14-15 high (427.6 GB). Keep the three files together.
- The full U.S. package is about 483.7 GB and needs the planned 2 TB drive.
- Attribution: OpenStreetMap contributors, OpenMapTiles, USGS, FEMA, FAA, FCC,
  NOAA, NRCan, INEGI, CNIGS/OpenTopography, OpenGeoHub, GEBCO and others.
  The PMTiles metadata and viewer footer carry the detailed attribution.
- Safety: general reference only. Obstacle data is not for air navigation;
  flood zones are not an official FEMA determination. Not for aviation, marine,
  emergency-response or safety-of-life navigation.
- See `TREX-OFFLINE-MAP.md` for layout, API and filters.

## Licensing and attribution

- The **Produced Work** (the basemap tiles) is distributed under the **Open Database License (ODbL) 1.0**.
- The underlying data is © **OpenStreetMap contributors**.
- Protomaps code is BSD-3-Clause; the basemap build tooling is open source.
- The viewer displays “© OpenStreetMap contributors · Protomaps · ODbL 1.0” in the sidebar and bottom bar. Keep this attribution if you redistribute the archive.

## Sizes and space

| Item | Approx. size |
| --- | --- |
| Full planet, zoom 0–15 | 129.8 GiB / 139.4 GB |
| Full planet, one extra zoom | roughly doubles the file |
| Viewer libraries + styles + fonts + sprites | about 12 MB |
| Recommended free-space reserve | 40 GB (configurable in `Get-WorldMap.ps1`) |

The acquisition utility requires `dataset + reserve` free before starting. It never downloads from the dashboard and never starts because a folder exists.

## Partial regions

Protomaps provides a `pmtiles extract` CLI for regional cutouts. This package does not bundle the Go CLI; the full-planet utility is the supported path. If you later add the CLI, record the bounding box and extracted size in the sidecar. Do not silently replace the archive.

## Offline behavior

The viewer, style JSON, glyphs, sprites and libraries are local. The only runtime requests are same-origin reads from:

- `/Maps/Data/world.pmtiles` (HTTP byte ranges);
- `/Maps/Styles/...` (local style, fonts, sprites);
- `/api/maps/...` and other loopback API calls.

There are no third-party CDN, geocoder, analytics or tile-server requests. Test by disconnecting the network and reloading `START-MAPS.cmd`.

## Optional online mode

When the user selects **Online**, the viewer loads OpenFreeMap's public vector style and tiles (https://tiles.openfreemap.org/styles/liberty) derived from OpenStreetMap. No API key is used. This is an opt-in online dependency; the default Offline mode uses only the local PMTiles archive. Attribution: **© OpenStreetMap contributors · OpenFreeMap**. Do not bulk-download or scrape the public service.

## Live layers

These are opt-in overlays, not map basemap data. They are off at startup and
are not written into the map archive or catalog. Last-good responses may be
cached under `Maps/UserData/live-cache` as described below.

| Layer | Source | Refresh | Notes |
| --- | --- | --- | --- |
| Offline place search | `Maps/Viewer/data/places.json` (GeoNames cities5000 and U.S. postal codes) | Rebuild with `Maps/Tools/Build-PlaceIndex.ps1` | 70,030 places worldwide plus 41,490 U.S. ZIP centroids; lazy-loaded for the sidebar Search places box and fully offline. ZIP results are centroids, not street addresses. GeoNames data is CC BY 4.0. |
| ZIP boundaries | `Maps/Viewer/data/zcta.json` (Census TIGER/Line 2025 ZCTA5) | Local archive-only pack; rebuild with `Maps/Tools/Build-ZctaBoundaryPack.py` | 33,791 Census ZCTAs with adjacent-ZIP lists. Public domain. Approximate ZIP areas, not USPS delivery boundaries. |
| Street / cross-street search | `Maps/Viewer/data/street-index/<STATE>.json` (Census TIGER/Line 2025 All Lines) | Local archive-only packs; rebuild with `Maps/Tools/Build-StreetIndex.py` | Named roads plus intersection records with city/state and coordinates. Current pack: Tennessee, 208,546 streets and 291,088 intersections, about 51 MB. No house numbers. Public domain. |
| Day / night | Local solar calculation | 60 s | No network. |
| Airports & METAR | `Maps/Viewer/data/airports.json` (OurAirports); Aviation Weather Center METAR | Click | 9,764 airports with local details; METAR only online. |
| Earthquakes | `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson` | 5 min | Past day, M2.5+. Double-ended time range. |
| Weather alerts | `https://api.weather.gov/alerts/active?status=actual&message_type=alert` | 5 min | U.S. only. Double-ended issue-time range. |
| Rain radar | `https://api.rainviewer.com/public/weather-maps.json` then `https://tilecache.rainviewer.com/...` | 5 min | Past and forecast frames with a time slider. RainViewer limits radar tiles to zoom 7; the raster source is capped at z7 and overzoomed deeper. |
| Aircraft | `adsb.lol` via `/api/live/adsb`; route lookup via `/api/live/route` → `https://vrs-standing-data.adsb.lol/routes/` | 20 s while visible; routes cached in memory | Community ADS-B; zoom 4+. Rotated plane icons; route/company/origin/destination when known; dashed green/grey great-circle paths. |
| ALPR cameras (OSINT) | `https://tiles.dontgetflocked.com/cameras-us.json` and `cameras-ca.json` | Vector tiles, hourly upstream | DeFlock/OpenStreetMap locations only; no video or plate data. Heatmap at wide zooms, dots at z10+. |
| Amateur repeaters | `Maps/Viewer/data/repeaters.json`, merged from the Amateur Repeater Directory (ARD) and HearHam.com | Manual snapshot: `Maps/Tools/Update-RepeaterSnapshot.ps1` | 21,672 U.S. listings (ARD CC0 + HearHam public listing). Colored dots at low zoom, tower icons at z8+, band checkboxes and exact output-frequency range. The updater validates both sources, compares against the existing count, backs up under `Maps/Data/Snapshot-Backups` and leaves the old file untouched on failure. RepeaterBook is linked for verification, not ingested. |
| GMRS repeaters | `Maps/UserData/RepeaterDatabase/gmrs.json` (authorized myGMRS snapshot); framework seed keeps `Maps/Viewer/data/gmrs.json`; myGMRS public API via `/api/live/gmrs` only as fallback | Manual, once or twice a year; GMRS is `mode=manual` and excluded from the 30-day auto-refresh; live fallback 10 min or on map move | **2,776 authorized myGMRS records** on E: (2,781 API total, 0 missing frequencies, 51 states, tones/rules present). The full 47.9 MB export is retained under `archives\`, with a pre-export 21-record backup. The framework seed deliberately keeps only the 21-record HearHam subset. Use `Download-MyGmrs.ps1` for the official-API export (OAuth PKCE, one page per 1.2 s, 5,000 cap), `Update-GmrsSnapshot.ps1` for the open subset, or `Import-GmrsCsv.ps1` for an authorized CSV. With no snapshot, up to 50 public nearby listings, approximate, no member-only tones. |
| Meshtastic | `Maps/UserData/RepeaterDatabase/meshtastic.json` (saved); `/api/live/meshtastic` → `https://meshtastic.liamcottle.net/api/v1/nodes` only as preview/refresh source | Saved snapshot, automatic 30-day sync via `Sync-RepeaterDatabase.ps1`; live server memory cache 30 min | Infrastructure roles only; server normalizes the scaled positions. The map loads the saved snapshot first and works offline. The live route is used only when no saved snapshot exists; it does not replace the snapshot until the sync script writes it. A dual-thumb last-advert date range filters nodes by `lastHeard`; bounds ignore malformed dates. |
| MeshCore | `Maps/UserData/RepeaterDatabase/meshcore.json` (saved); `/api/live/meshcore` → `https://map.meshcore.dev/api/v1/nodes?binary=0` only as preview/refresh source | Saved snapshot, automatic 30-day sync via `Sync-RepeaterDatabase.ps1`; live server memory cache 60 min | Repeaters and room servers; server filters compact records. The map loads the saved snapshot first and works offline. The live route is used only when no saved snapshot exists; it does not replace the snapshot until the sync script writes it. |
| S2 Underground | ATAK KMZ in `https://github.com/s2underground/GhostMaps` (Common Intelligence Picture, rolling 90 days) | `/api/live/s2`; regenerate when older than 6 hours | Domestic extremist sites, kinetic activity (US/Europe/OCONUS), logistical concerns, drone, tipline and cultural crime products. Rolling 90-day window (default last 30 days, 5,000-report cap), separate product/date filters, source links and GhostMaps repository link. CC BY-NC-SA 4.0; unverified analysis. |
| Space weather | `https://services.swpc.noaa.gov/...` (SWPC and GOES); SDO images; SWPC aurora/solar-wind images | Per feed: 1 min–24 h; images 5/15/30 min while the drawer is open | Kp, SFI, solar wind, Bz/Bt, X-ray, protons, OVATION aurora, sunspots and R/S/G scales. Values cached locally for 24 h; images are live-only. |

METAR, ADS-B, GMRS, Meshtastic and MeshCore use the local Command Center
server as fixed, validated proxies. The server cannot fetch an arbitrary URL.
The other providers are direct browser fetches allowed by the
Content-Security-Policy. No API keys are used. The local cache API
`/api/maps/live-cache` only reads/writes allowlisted JSON files under
`Maps\UserData\live-cache`; it cannot fetch external data or read arbitrary
paths.

Live data is **not** written into the map archive or catalog. Successful
last-good layer responses are cached under `Maps\UserData\live-cache` so the
**Simulate offline** switch and real outages can show honest, age-labelled data.
Per-layer limits are 7 days for earthquakes, 12 hours for NWS alerts, 14 days
for S2, 24 hours for space weather and 6 hours for METAR. Meshtastic and
MeshCore now use durable saved snapshots under `Maps/UserData/RepeaterDatabase`,
not the transient live-cache. The S2 server snapshot under `Maps/UserData/S2` is regenerated when older than
6 hours; the last good KMZ snapshot is retained on failure.
Older entries are hidden and deleted. Radar, aircraft positions and ALPR tiles
are live-only. The offline map, airports, day/night layer, bundled repeaters,
local GMRS snapshot, pins and bookmarks remain usable.

## myGMRS boundary

myGMRS's terms prohibit unauthorized scraping/harvesting, but the owner has
authorized this archive to use the official API. The public live layer still
uses only the anonymous sample nearest the current view (maximum 50 records),
keeps locations approximate, and does not cache the response. An active GMRS
license supplies exact coordinates and frequencies; Premium plus the
`repeaters:read` scope adds PL tones and rules.

`Maps/Tools/Download-MyGmrs.ps1` is the authorized path: OAuth 2.0 PKCE through
`api.mygmrs.com`, manual only, 100 records per page with a 1.2-second pause,
5,000-record cap, 429/5xx retry, validation and a backup before atomic replace.
A one-time export completed on 2026-11-12 (2,776 usable records, full archive
retained). The myGMRS OAuth consent endpoint currently returns HTTP 500 for
`decision=approve`; `Deny` works. The intended future OAuth refresh is waiting
on a myGMRS fix, and the retained snapshot remains fully usable meanwhile. The
API documentation still calls automated bulk extraction abuse, so run this only
under the permission you obtained, do not schedule it, and do not redistribute
the snapshot without checking that permission. See
`Maps/Documentation/MYGmrs-API.md`.

The packaged `gmrs.json` starts with HearHam.com's openly offered GMRS CSVs
(OR, WA, CA, ID) and records its fetch/last-known date. An authorized CSV export
can also be merged with `Maps/Tools/Import-GmrsCsv.ps1`.

## Meshtastic and MeshCore boundaries

Both feeds are public community maps. Meshtastic positions may be deliberately
reduced-precision; MeshCore adverts can be stale. Only infrastructure/repeater
roles are kept. The server keeps a compact live preview in memory, while
`Sync-RepeaterDatabase.ps1` writes the durable saved snapshots to
`Maps/UserData/RepeaterDatabase`; the map reads those saved files first and
works offline. Neither feed is a complete RF survey or a safety-of-life service.


## Emergency reference and keyless live layers (2026-12-05)

These layers are opt-in and off at startup. They use only keyless or official
services. Providers that require an API key, account, e-mail or payment are
deliberately excluded: NASA FIRMS, AirNow, OpenAQ, Open Charge Map, NPS/RIDB and
CityAlert. No background download or account is required.

| Layer | Source | Refresh | Offline behaviour |
| --- | --- | --- | --- |
| Weather forecast | Open-Meteo (direct, CC BY 4.0) | Manual; cached 6 h | Last forecast shown with its age |
| Tide stations | NOAA CO-OPS station list + predictions | Station list cached 1 year; predictions cached 1 year; water level live on click | Station list and predictions remain usable |
| Air quality | sensor.community (keyless, User-Agent) | 10 min; cached 24 h | Last PM2.5/PM10 snapshot with age |
| Hospitals & urgent care | HIFLD Hospitals and HIFLD Urgent Care (public domain), plus CMS NPPES urgent care | Local database rebuilt by Maps/Tools/Build-FacilityPack.ps1, then Maps/Tools/Build-UrgentCarePack.ps1 | Fully offline; 22,149 records in the current US database (7,216 hospitals + 14,933 urgent care) |
| Open shelters | FEMA National Shelter System (keyless) | 10 min; cached 6 h | Last open-shelter snapshot with age |
| TAF | Aviation Weather Center (keyless) | On airport popup; 180 s proxy cache | METAR cache only; TAF is live |
| Callsign lookup | Callook.info (keyless) | On repeater popup; 24 h proxy cache | Optional enrichment; skipped offline |
| ADS-B fallback | OpenSky Network (keyless, rate-limited) | Only when adsb.lol fails | Positions are live-only |

The hospital pack carries the HIFLD `TRAUMA` and `HELIPAD` fields. The popup
shows facility type, trauma designation, phone, address, beds, owner, helipad and
website, plus a `tel:` link. Trauma strings are normalised to Level I-V where
possible; the raw value is retained as `traumaRaw`. The pack is public
reference data, not a live bed-availability or diversion feed. Verify the trauma
designation and hours before travelling.

`Maps/Tools/Build-FacilityPack.ps1` paginates the HIFLD services at 2,000
records per request, de-duplicates by name and coordinate, skips closed
hospitals, writes the database atomically with a `status.json`, keeps the last two
backups under `Maps/Data/Snapshot-Backups`, and optionally updates the seed with
`-WriteSeed`. `-State TN` builds a smaller regional pack; `-PlanOnly` reports
counts without writing.

The authoritative database is `Maps/UserData/FacilityDatabase/facilities.json`
with `status.json` beside it. It is user data, not framework seed, and is never
deleted for age: hospitals and urgent-care sites rarely move. The server serves
it through fixed `/api/facilities/status`, `/api/facilities/data` and
`/api/facilities/sync` routes. The viewer reads the browser Cache API copy
(`lifeboat-facility-db-v1`), then the server database, then the seed at
`Maps/Viewer/data/facilities.json`. A successful refresh clears the browser copy
and reloads the layer.

The reference cards in the sidebar are link-only and keyless: DailyMed, RxNorm,
openFDA, MedlinePlus, NHS Health A-Z, HDX, NPS, Recreation.gov/RIDB, REFUGE,
Wikidata, Internet Archive, REST Countries, Open Topo Data, NASA POWER, PVGIS,
NOAA CO-OPS and CelesTrak. The card note states what remains usable offline; no
card pretends a live lookup works without a connection.

## Emergency, infrastructure and global databases (2026-12-05)

These are durable local databases, not live feeds. They are built manually, stored
under Maps\UserData, cached in the browser, and served through fixed local
routes. Nothing is scheduled and no update is silent.

| Database | Source | Scope | Storage |
| --- | --- | --- | --- |
| Emergency & infrastructure | HIFLD/ArcGIS public layers | US-wide | Maps\UserData\EmergencyDatabase\emergency.json + status.json |
| Emergency & infrastructure (regional POIs) | OpenStreetMap via Overpass | One state per build (default TN) | Added to the same database |
| Worldwide hospitals & embassies | Wikidata; Nominatim city fallback for embassies | Global | Maps\UserData\GlobalDatabase\global.json + status.json |
| Police, sheriff, fire & EMS contacts | HIFLD Local Law Enforcement Locations and HIFLD Fire Stations (public domain) | US-wide | Maps\UserData\ContactDatabase\contacts.json + status.json |
| City and town halls (phone-bearing) | OpenStreetMap via tiled Overpass | Per-state or per-country tiles | Merged into ContactDatabase by Build-OsmCoverage.ps1 |

US infrastructure categories: military installations/ranges (MIRTA), nuclear
power plants, power plants, prisons, principal ports, wastewater treatment
plants, high-hazard dams from the National Inventory of Dams, and TRI chemical
reporting facilities (EPA FRS). Regional OSM categories: fire stations, police,
pharmacies, drinking water, fuel, libraries, clinics, AEDs and dialysis centres.
The default build is Tennessee; -State or -BBox builds another region. A
second -OsmOnly run merges regional POIs into an existing national database
without re-downloading the infrastructure.

Global categories: worldwide hospitals (Wikidata Q16917, about 28,000 with
labels and coordinates; the direct class query is reliable, while subclass
queries were too slow) and US embassies/consulates (Wikidata US diplomatic missions, with
city-level geocoding for entries without a coordinate). Embassy coordinates
derived from a city are marked approximate. The embassy geocoder passes the
host country's ISO code to Nominatim and rejects any non-US mission that lands
inside the continental US bounding box, so a country name such as "Georgia"
cannot resolve to the US state. `-EmbassiesOnly` rebuilds the diplomatic list
without touching the hospital records.

Non-emergency contacts: `Maps\UserData\ContactDatabase\contacts.json` is the
national directory built by `Maps\Tools\Build-ContactPack.ps1`. It holds 76,621
U.S. police/sheriff and fire/EMS locations (23,508 police and 53,106 fire/EMS,
including 53 tiled OSM records, plus 7 Tennessee city halls) with 75,888
published phone numbers, plus street address, city, state, ZIP,
county, agency type, status, website and coordinates. Sources are HIFLD's
Local Law Enforcement Locations and Fire Stations layers; both are public
domain and keyless. The viewer shows a status block and a manual refresh button.
The database is never deleted for age. Call 911 for an emergency; the published
line is the non-emergency number and can change.

`Maps\Tools\Build-OsmCoverage.ps1` is the tiled crawler for radius-limited
Overpass data. It walks one US state (ISO 3166-2) or one country (ISO 3166-1) at
a time, keeps only phone-bearing police, fire and town-hall records, writes each
tile to `ContactDatabase\coverage\osm-<tile>.json`, and records status, count and
errors in `coverage.json`. `-Resume` skips completed tiles; `-Merge` folds the
tiles into the contact database and skips duplicate name + phone pairs. This is
the pattern for any source that can only be queried in a bounded area: tile,
store, move to the next area, never overwrite good tiles with a failed request.

Urgent care is expanded beyond the dated HIFLD layer with the CMS NPPES public
provider registry. `Maps\Tools\Build-UrgentCarePack.ps1` pages the keyless NPPES
API for the urgent-care taxonomy in every state, keeps physical LOCATION
addresses with a phone, removes duplicate NPIs at the same clinic, and geocodes
the addresses with the Census Bureau batch geocoder. HIFLD records are preserved;
NPPES additions are labelled `CMS NPPES urgent care` and carry the NPI as their
source id. The viewer reads the merged FacilityDatabase and shows the larger
urgent-care count. This is reference data: NPPES can include corporate addresses,
so the card says to verify hours and services. The urgent-care and hospital map
layers draw every record in the viewport (the emergency categories cap at 12,000
nearest features per category so a national view stays responsive).

The small static index at `Maps\Viewer\data\emergency-contacts.json` remains a
curated fallback with 25 city-centre police lines from CivicDial's
agency-published pages. The national HIFLD database is the primary source; the
curated file works even when the local server is unavailable.

### Pharmacies, libraries and everyday POIs (2026-12-05)

The thin regional POI categories were expanded with national keyless sources:

| Category | Source | Builder | Notes |
| --- | --- | --- | --- |
| Pharmacies | CMS NPPES pharmacy taxonomy | `Build-PoiPack.ps1` | Census batch-geocoded; address/ZIP duplicates skipped |
| Public libraries | IMLS Public Libraries Survey 2021 | `Build-PoiPack.ps1` | Coordinates, address and phone supplied by IMLS |
| Fuel, clinics, dialysis, drinking water, pharmacy supplement | OpenStreetMap via tiled Overpass | `Build-OsmPoiPack.ps1` | One state per tile; `-Resume`, `-Merge`, `poi-coverage.json` |

The AED layer was removed entirely at the owner's request; AEDs are too
esoteric for a general emergency map. Existing AED records were removed from
the emergency database and the builder no longer queries them.

`Build-OsmPoiPack.ps1` follows the same tiling rule as the contact crawler:
query one bounded area, write the tile, record status, move on. `-Merge` replaces
the old regional OSM records for those categories but preserves HIFLD, NPPES and
IMLS records. Current counts: 52,696 pharmacies, 111,461 fuel stations, 17,355
libraries, 26,085 clinics, 26,209 drinking-water points and 39 dialysis centres.
Large states are split into smaller bounding boxes when a state-wide query is
too big; the BBOX tile type keeps each result and never overwrites another
state's tile.

### Viewer loading and forecast index

`Maps\Tools\Split-LocalPacks.ps1` splits the emergency, contact and facility
databases into `categories/<name>.json`. The viewer fetches only the enabled
categories (`/api/emergency/category?name=…`, `/api/contacts/category?name=…`),
so enabling fire stations loads the 0.2 MB fire pack plus the 24.7 MB national
fire-contact pack instead of the full 145 MB emergency database. The full
databases remain for search, status and fallback. Re-run the split script after
any database rebuild, or use the builders that call it automatically.

`Maps\Tools\Build-ForecastPlaceIndex.ps1` writes
`Maps\Viewer\data\places-forecast.json` from GeoNames cities1000 (172,278 places,
including small towns such as Chatham and Gretna, Virginia). The search index
stays on cities5000; the forecast layer loads the larger index only when enabled
at z7 or closer.

The offline Protomaps basemap intentionally generalizes roads at low zoom: only
major roads/highways are present in the z7–8 tiles, while minor roads appear at
higher zooms. The offline styles now use the same width/casing stops as the
online OpenFreeMap trunk and motorway layers (z5→20), so each zoom level has the
same road weight instead of hand-tuned low-zoom fat lines. The Online source
still has additional minor-road detail.

Builders:
- Maps\Tools\Build-EmergencyPack.ps1 - -State TN, -BBox "s,w,n,e",
  -OsmOnly, -PlanOnly, -SkipOsm, -SkipInfrastructure, -WriteSeed.
- Maps\Tools\Build-GlobalPack.ps1 - -SkipGeocode, -MaxHospitals,
  -WriteSeed, -EmbassiesOnly.
- Maps\Tools\Build-ContactPack.ps1 - -PoliceOnly, -FireOnly, -WriteSeed.
- Maps\Tools\Build-OsmCoverage.ps1 - -States TN,WA, -Countries GE,DE,
  -Resume, -Merge, -MaxTiles, -WriteSeed.
- Maps\Tools\Build-UrgentCarePack.ps1 - -States TN,CA, -WriteSeed,
  -MaxPerState, -SkipGeocode.
- Maps\Tools\Build-PoiPack.ps1 - -States TN,CA, -SkipPharmacies,
  -SkipLibraries, -WriteSeed.
- Maps\Tools\Build-OsmPoiPack.ps1 - -States TN,CA, -Resume, -Merge,
  -MergeOnly, -BBoxes "s,w,n,e;...", -BBoxState TX, -MaxTiles, -WriteSeed.

Both write atomically, keep the last good file on failure, back up under
Maps\Data\Snapshot-Backups, and write a status.json with count, categories,
region and errors. National Overpass queries are intentionally avoided: public
instances time out on them, so the OSM part is regional and honest.

### Search and address geocoding

/api/search?q=&lat=&lon=&limit= performs a tolerant search over the facility,
emergency, global, contact, airport, amateur-repeater and GMRS databases. It normalizes
punctuation and case, matches category words (fire, police, pharmacy, water,
fuel, library, AED, dialysis, clinic, military, nuclear, dam, chemical, power,
prison, port, wastewater, embassy, hospital, urgent, trauma), and tolerates
small misspellings with a bounded Levenshtein distance. Results are ranked by
match score, then distance from the supplied map centre, and a matching `state`
parameter boosts agencies in the state around the current view. Contact results
carry their published phone, street address, detail and website, so the map card
shows coordinates, address, phone and source together.

/api/geocode?q= geocodes a street address through OpenStreetMap Nominatim
(keyless, one request per 1.1 seconds) and caches successful and negative
results under Maps\UserData\GeocodeCache\geocode.json. The cache is durable, so
an address resolved once works offline later. When the browser is offline the
viewer asks for cached-only results and falls back to the regional street index;
a house number that cannot be resolved offline is labelled a street-level result,
never silently snapped to a ZIP centroid. The normal map and T.REX tab both
accept decimal, DMS/DDM, UTM and MGRS coordinates.

Attribution: HIFLD/ArcGIS public-domain layers (including Local Law Enforcement
Locations and Fire Stations); OpenStreetMap ODbL; Wikidata CC0; Nominatim ODbL;
CivicDial for the curated city non-emergency index. Facilities, contacts and
infrastructure are reference data, not live availability, navigation or
safety-of-life guidance.
