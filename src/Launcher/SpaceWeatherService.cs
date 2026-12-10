using System.Net.NetworkInformation;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PortableMapViewer;

internal sealed class SpaceWeatherService
{
    private static readonly TimeSpan CacheTtl = TimeSpan.FromHours(48);
    private readonly string _root;
    private readonly string _cacheDir;
    private readonly string _dataCache;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(20) };
    private object? _cached;
    private DateTime _cachedAt = DateTime.MinValue;

    private static readonly (string Name, string Url)[] Images =
    {
        ("sun", "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_512_0193.jpg"),
        ("aurora", "https://services.swpc.noaa.gov/images/aurora-forecast-northern-hemisphere.jpg"),
        ("corona", "https://soho.nascom.nasa.gov/data/realtime/c2/512/latest.jpg")
    };

    public SpaceWeatherService(string root)
    {
        _root = root;
        _cacheDir = Path.Combine(root, "UserData", "Settings", "spaceweather");
        _dataCache = Path.Combine(_cacheDir, "spaceweather.json");
        Directory.CreateDirectory(_cacheDir);
        _http.DefaultRequestHeaders.UserAgent.ParseAdd("PortableMapViewer/1.0");
    }

    public async Task<object> GetAsync(bool offlineOnly = false)
    {
        if (!offlineOnly && _cached != null && DateTime.UtcNow - _cachedAt < TimeSpan.FromMinutes(5))
        {
            return _cached;
        }

        if (!offlineOnly && NetworkInterface.GetIsNetworkAvailable())
        {
            try
            {
                var live = await FetchLiveAsync();
                if (live != null)
                {
                    _cached = live;
                    _cachedAt = DateTime.UtcNow;
                    WriteCache(live);
                    _ = RefreshImagesAsync();
                    return live;
                }
            }
            catch
            {
                // Fall through to the on-disk cache.
            }
        }

        return ReadCache();
    }

    public async Task<(byte[] Bytes, string ContentType)?> GetImageAsync(string name, bool offlineOnly = false)
    {
        var definition = Images.FirstOrDefault(i => i.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
        if (definition.Url == null) return null;
        var path = Path.Combine(_cacheDir, definition.Name + ".jpg");

        if (File.Exists(path) && DateTime.UtcNow - File.GetLastWriteTimeUtc(path) <= CacheTtl)
        {
            return (await File.ReadAllBytesAsync(path), "image/jpeg");
        }

        if (!offlineOnly && NetworkInterface.GetIsNetworkAvailable())
        {
            try
            {
                var bytes = await _http.GetByteArrayAsync(definition.Url);
                await WriteImageAsync(definition.Name, bytes);
                return (bytes, "image/jpeg");
            }
            catch
            {
                // Keep the old cache only if it is still within the 48 hour window.
            }
        }

        return null;
    }

    private async Task<object?> FetchLiveAsync()
    {
        var errors = new List<string>();
        var kpTask = GetJsonAsync("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json", errors, "Kp");
        var fluxTask = GetJsonAsync("https://services.swpc.noaa.gov/json/f107_cm_flux.json", errors, "solar flux");
        var windTask = GetJsonAsync("https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json", errors, "solar wind");
        var magTask = GetJsonAsync("https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json", errors, "magnetic field");
        var xrayTask = GetJsonAsync("https://services.swpc.noaa.gov/json/goes/primary/xrays-1-day.json", errors, "X-ray");
        var protonTask = GetJsonAsync("https://services.swpc.noaa.gov/json/goes/primary/integral-protons-1-day.json", errors, "protons");

        await Task.WhenAll(kpTask, fluxTask, windTask, magTask, xrayTask, protonTask);

        var kp = Latest(kpTask.Result, "time_tag", e => Number(e, "Kp") ?? double.NaN);
        var flux = Latest(fluxTask.Result, "time_tag", e => Number(e, "flux") ?? double.NaN);
        var wind = Latest(windTask.Result, "time_tag", e =>
            IsActive(e) ? (Number(e, "proton_speed") ?? double.NaN) : double.NaN);
        var mag = Latest(magTask.Result, "time_tag", e =>
            IsActive(e) ? (Number(e, "bz_gsm") ?? double.NaN) : double.NaN);
        var xray = Latest(xrayTask.Result, "time_tag", e =>
            IsEnergy(e, "0.1-0.8nm") ? (Number(e, "flux") ?? double.NaN) : double.NaN);
        var proton = Latest(protonTask.Result, "time_tag", e =>
            IsEnergy(e, ">=10 MeV") ? (Number(e, "flux") ?? double.NaN) : double.NaN);

        if (kp == null && flux == null && wind == null && mag == null && xray == null && proton == null)
        {
            return null;
        }

        return new
        {
            available = true,
            cached = false,
            updated = DateTime.UtcNow.ToString("o"),
            kp = kp == null ? null : new { value = kp.Value, time = kp.Time },
            solarFlux = flux == null ? null : new { value = flux.Value, time = flux.Time },
            solarWind = wind == null ? null : new
            {
                speed = wind.Value,
                density = Number(wind.Element, "proton_density"),
                time = wind.Time
            },
            bz = mag == null ? null : new { value = mag.Value, time = mag.Time },
            xray = xray == null ? null : new { flux = xray.Value, xrayClass = XrayClass(xray.Value), time = xray.Time },
            protons = proton == null ? null : new { value = proton.Value, time = proton.Time },
            errors
        };
    }

    private object ReadCache()
    {
        try
        {
            if (!File.Exists(_dataCache)) return Unavailable("No current space weather information. Open the panel while online once to cache a forecast.");
            var age = DateTime.UtcNow - File.GetLastWriteTimeUtc(_dataCache);
            if (age > CacheTtl)
            {
                return Unavailable("No space weather information is available offline. The cached forecast is more than 48 hours old.");
            }
            var node = JsonNode.Parse(File.ReadAllText(_dataCache));
            if (node == null) return Unavailable("No cached space weather information is available.");
            node["cached"] = true;
            node["cachedAt"] = File.GetLastWriteTimeUtc(_dataCache).ToString("o");
            return node;
        }
        catch
        {
            return Unavailable("No cached space weather information is available.");
        }
    }

    private void WriteCache(object live)
    {
        try
        {
            var temp = _dataCache + ".tmp";
            File.WriteAllText(temp, JsonSerializer.Serialize(live, AppEnv.Json));
            File.Move(temp, _dataCache, true);
        }
        catch { }
    }

    private async Task RefreshImagesAsync()
    {
        foreach (var (name, url) in Images)
        {
            try
            {
                var bytes = await _http.GetByteArrayAsync(url);
                await WriteImageAsync(name, bytes);
            }
            catch { }
        }
    }

    private async Task WriteImageAsync(string name, byte[] bytes)
    {
        // Write through a temp file so a partial image never replaces a good
        // cache entry.
        var path = Path.Combine(_cacheDir, name + ".jpg");
        var temp = path + ".tmp";
        await File.WriteAllBytesAsync(temp, bytes);
        File.Move(temp, path, true);
    }

    private static object Unavailable(string reason) => new { available = false, reason };

    private async Task<JsonElement> GetJsonAsync(string url, List<string> errors, string label)
    {
        try
        {
            var text = await _http.GetStringAsync(url);
            using var doc = JsonDocument.Parse(text);
            return doc.RootElement.Clone();
        }
        catch (Exception ex)
        {
            lock (errors) errors.Add(label + ": " + ex.Message);
            return default;
        }
    }

    private static LatestValue? Latest(JsonElement root, string timeField, Func<JsonElement, double> valueSelector)
    {
        if (root.ValueKind != JsonValueKind.Array) return null;
        LatestValue? best = null;
        foreach (var item in root.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var value = valueSelector(item);
            if (double.IsNaN(value) || double.IsInfinity(value)) continue;
            DateTime time = DateTime.MinValue;
            if (item.TryGetProperty(timeField, out var timeElement) && timeElement.ValueKind == JsonValueKind.String)
            {
                DateTime.TryParse(timeElement.GetString(), null, System.Globalization.DateTimeStyles.AdjustToUniversal, out time);
            }
            if (best == null || time > best.Time)
            {
                best = new LatestValue(item.Clone(), value, time);
            }
        }
        return best;
    }

    private static bool IsActive(JsonElement element) =>
        element.TryGetProperty("active", out var active) && active.ValueKind == JsonValueKind.True;

    private static bool IsEnergy(JsonElement element, string energy) =>
        element.TryGetProperty("energy", out var value) &&
        value.ValueKind == JsonValueKind.String &&
        value.GetString() == energy;

    private static double? Number(JsonElement element, string property)
    {
        if (!element.TryGetProperty(property, out var value)) return null;
        return value.ValueKind == JsonValueKind.Number ? value.GetDouble() : null;
    }

    private static string XrayClass(double flux)
    {
        (double floor, string letter)[] bands =
        {
            (1e-4, "X"), (1e-5, "M"), (1e-6, "C"), (1e-7, "B"), (1e-8, "A")
        };
        foreach (var (floor, letter) in bands)
        {
            if (flux >= floor) return letter + (flux / floor).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture);
        }
        return "A0.0";
    }

    private sealed record LatestValue(JsonElement Element, double Value, DateTime Time);
}
