# Portable Map Viewer

A self-contained Windows map viewer for a USB drive or any folder. No installer, no registry entries, no admin rights. The launcher runs a small local web server and opens the system browser; the map and search data stay on the local drive.

## Start here (no technical knowledge needed)

This is a map viewer that runs from a folder or USB flash drive. There is nothing to install and no account to create. Maps are downloaded inside the app the first time you use it.

**Download the portable app:**
https://github.com/ios5370/MapViewerPortable/releases/latest/download/MapViewerPortable.zip

### What you need

- A Windows 10 or Windows 11 computer.
- A USB flash drive or folder with enough free space. The app itself is about 150 MB. The recommended U.S. + World map pack is about 52 GB, and the U.S. address/business search data is about 3 GB, so use a **64 GB or larger** drive. A 128 GB drive is a better choice. The full-world maximum pack needs about 131 GB.
- The drive must be **writable** and must **not** be write-protected.
- Internet access for the first map download. After that, the maps work offline.

### Flash drive format

Use **exFAT** (recommended) or **NTFS**. Do **not** use **FAT32**: it cannot store a single file larger than 4 GB, and the map archive is much larger than that.

Formatting erases the drive. Back up anything on it first. On Windows: open **File Explorer**, right-click the drive, choose **Format**, select **exFAT**, and click **Start**.

### Step by step

1. Download `MapViewerPortable.zip` using the link above.
2. Plug in the USB drive. If it is new or you can erase it, format it as exFAT (see above). Otherwise make sure it has enough free space.
3. Open the downloaded zip and **extract** it to the drive. Do not run the program from inside the zip. You should end up with a folder named `MapViewerPortable` on the drive.
4. Open that folder and double-click **`Launch Map Viewer.exe`**.
5. If Windows shows “Windows protected your PC”, click **More info**, then **Run anyway**. The app is not code-signed, so this warning is normal.
6. A small black console window opens and your browser opens the viewer. Keep the console window open while you use the map. If the browser does not open, type the `http://127.0.0.1:...` address printed in the console into Edge, Chrome or Firefox.
7. On the first run, the download manager opens. Choose **United States Max + World Medium**. Leave **United States addresses** and **United States businesses & landmarks** checked. Press **Download selected**.
8. Leave the console window open while it downloads. The app shows progress, verifies the file, and installs it. This can take a while on a slow connection.
9. When it finishes, close the download manager tab and use the map. To stop the app, close the small console window.

### If something goes wrong

- **The browser did not open:** copy the `http://127.0.0.1:...` address from the console into your browser.
- **“Windows protected your PC”:** click **More info** → **Run anyway**. The source code is available in this repository.
- **“Not enough space”:** delete old maps or `.bak-...` backup files, or use a larger drive.
- **The map file will not copy / is too large:** the drive is FAT32. Reformat it as exFAT, then extract again.
- **The drive is read-only:** copy the folder to a writable drive. The app needs to write maps and settings.
- **No internet on the first run:** you can still open the viewer, but map downloads need a connection. Once installed, offline mode needs no internet.
- **You moved the folder or changed the drive letter:** this is fine. Open the new folder and double-click `Launch Map Viewer.exe`. No paths are hard-coded.

## What it does

- Offline PMTiles maps with automatic best-archive selection and overzoom to z18
- Online OpenStreetMap mode with a light/dark map-only theme switch
- Download manager with measured presets, progress, verification and safe replacement
- Offline town, ZIP, address and business search through GridPin sheets
- Amateur repeater and airport overlays
- Day/night terminator and NASA Black Marble city lights
- NOAA SWPC space weather panel with a 48-hour offline cache
- No telemetry, no remote fonts, no installer

## Screenshots

| | |
| --- | --- |
| ![Dark map with repeater clusters](docs/screenshots/viewer-dark-repeaters.jpg) | ![Light map with day/night shadow](docs/screenshots/viewer-light-daynight.jpg) |
| **Repeater clusters and airport dots** | **Light map with the day/night terminator** |
| ![Individual repeater markers at zoom 6+](docs/screenshots/repeater-markers.jpg) | ![Download manager](docs/screenshots/download-manager.jpg) |
| **Individual repeaters from zoom 6** | **Download manager with measured presets** |

![Space weather panel](docs/screenshots/space-weather.jpg)

## Source layout

```text
src/
  Launcher/                 C# .NET 10 single-file launcher and local HTTP server
  Application/
    Viewer/                 HTML/CSS/JS viewer and download manager
    Styles/                 MapLibre style JSON for the bundled basemaps
    MapLibre/               bundled MapLibre GL JS, PMTiles and coordinate helpers
    Icons/                  map sprites
  Tools/Refresh-Repeaters.ps1
```

`src/Application` mirrors the `Application` folder in the distributed app. `src/Tools` maps to `Tools`.

Runtime assets that are not source — the Noto font PBFs, `gridpin.exe`, `pmtiles.exe`, maps and GridPin search sheets — are in the portable app zip. They are either third-party binaries or large data sets, so they are intentionally not committed here. To make a complete build, extract the release zip into a working folder, copy `src/Application` over its `Application` folder, copy `src/Tools/Refresh-Repeaters.ps1` into `Tools`, and publish the launcher into the folder root.

## Build

Requirements: Windows 10/11 and the .NET 10 SDK.

```powershell
dotnet publish src/Launcher/PortableMapViewer.csproj `
  -c Release -r win-x64 --self-contained true `
  -p:PublishSingleFile=true -p:DebugType=None `
  -o "C:\path\to\Portable Map Viewer"
```

The output `Launch Map Viewer.exe` is a self-contained single file. It expects the `Application`, `Maps`, `Search`, `Tools`, `UserData`, `Downloads` and `Licenses` folders beside it; the app creates the writable ones on first run.

## Architecture

- `Launcher/Program.cs` selects a free port, ensures the portable folder structure, and opens the browser.
- `Launcher/Server.cs` is a small static/range HTTP server. It validates the loopback Host, same-origin POSTs and JSON content types.
- `Launcher/ApiRouter.cs` exposes maps, catalog, jobs, settings, system, space-weather, repeater and GridPin endpoints.
- `Launcher/Catalog.cs` contains the static, measured preset sizes and search-sheet metadata.
- `Launcher/Jobs.cs` downloads and extracts map parts, merges and verifies archives, installs search sheets, and runs the repeater refresh. Long downloads and extracts use bounded retries with HTTP/1.1 fallback; interrupted search downloads resume from the partial file. Transitions are written to `UserData/Logs/activity.log`.
- `Launcher/GridPinManager.cs` starts and health-checks the bundled GridPin processes and proxies searches.
- `Launcher/SpaceWeatherService.cs` fetches NOAA SWPC values and NASA/NOAA images, with a 48-hour on-disk cache.
- `Application/Viewer/app.js` owns the map, search, layers, day/night rendering, themes and the space-weather dialog.
- `Application/Viewer/download.js` owns the download-manager state, preset cards, estimates and job polling.

The browser never talks to remote data sources directly except in Online mode and the space-weather panel. Offline tiles are served from the local PMTiles archives through the launcher.

## Contributing

Keep changes consistent with the existing structure. The app deliberately has:

- no single-key global shortcuts, so typing in search is never intercepted;
- a fixed-north map with pan/zoom only;
- map chrome that follows the map theme while the top bar and sidebar stay dark;
- human-readable, cause-specific errors rather than raw logs;
- no silent mode changes and no telemetry.

Please include a short description of the behavior you changed and the test you ran. Source inspection is not a runtime test; state what you actually verified.

## License

MIT for the application code. Bundled third-party libraries, styles and data keep their own licenses; see `THIRD-PARTY-NOTICES.md` and the `Licenses` folder in the portable app.

