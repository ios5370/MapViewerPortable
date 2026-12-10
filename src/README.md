# Source notes

This folder contains the application code. It is arranged to mirror the portable app:

| Repository path | App path |
| --- | --- |
| `src/Launcher` | `Launch Map Viewer.exe` source (published into the app root) |
| `src/Application/Viewer` | `Application/Viewer` |
| `src/Application/Styles` | `Application/Styles` |
| `src/Application/MapLibre` | `Application/MapLibre` |
| `src/Application/Icons` | `Application/Icons` |
| `src/Tools/Refresh-Repeaters.ps1` | `Tools/Refresh-Repeaters.ps1` |

## Build a runnable copy

1. Download and extract the portable app zip from Releases.
2. Copy `src/Application/*` over the app's `Application` folder.
3. Copy `src/Tools/Refresh-Repeaters.ps1` over the app's copy.
4. Publish the launcher into the app root:

```powershell
dotnet publish src/Launcher/PortableMapViewer.csproj `
  -c Release -r win-x64 --self-contained true `
  -p:PublishSingleFile=true -p:DebugType=None `
  -o "C:\path\to\Portable Map Viewer"
```

The fonts, sprites, `gridpin.exe`, `pmtiles.exe` and the data folders come from the portable app. They are not source and are not committed here.

## Where to change things

- **Map behavior, search, layers, themes, day/night**: `Application/Viewer/app.js`
- **Viewer markup**: `Application/Viewer/index.html`
- **Viewer and map-overlay styling**: `Application/Viewer/app.css`
- **Download manager UI**: `Application/Viewer/download.html`, `download.js`, `download.css`
- **Presets, static sizes, search-sheet catalog**: `Launcher/Catalog.cs`
- **Download pipeline, extraction, merge, verify, install**: `Launcher/Jobs.cs`. Map extracts and search downloads retry transient connection failures with bounded backoff; search downloads resume from the `.part` file. Transitions go to `UserData/Logs/activity.log`.
- **HTTP server, range serving, Host/Origin checks**: `Launcher/Server.cs`
- **API routes**: `Launcher/ApiRouter.cs`
- **GridPin lifecycle and search proxy**: `Launcher/GridPinManager.cs`
- **Space weather fetching and cache**: `Launcher/SpaceWeatherService.cs`
- **First-run behavior and port selection**: `Launcher/Program.cs`

## Conventions

- Keep the map fixed north with pan/zoom only.
- Do not add single-key global shortcuts; the search box must always receive typing.
- Map chrome (HUD, ruler, attribution) follows the map theme; the top bar and sidebar stay dark.
- Errors must name the phase, what is known, what is safe, and what to do next. Raw tool output is not a user-facing error.
- Transient network failures should retry with a bound and backoff. Do not add infinite retries or silent state changes.
- Do not send telemetry or load remote fonts.
- The download job writes human-readable transitions to `UserData/Logs/activity.log`.

## Test checklist

- First run with an empty `Maps` folder opens the download manager.
- A map download survives a transient server reset (the job retries; after the limit it reports the phase and leaves existing maps untouched).
- A completed map appears in the viewer, and the online switch still works with no local map.
- Search works for a town, ZIP, callsign, frequency and a full U.S. address.
- Day/night shadow and city lights toggle independently; night-side labels stay legible.
- Space weather works online and shows cached data offline for up to 48 hours.
- No console errors on load or after a theme switch.
