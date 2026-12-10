using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PortableMapViewer;

internal sealed class GridPinManager
{
    private readonly string _root;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(20) };
    private readonly List<SheetProcess> _sheets = new();
    private readonly object _lock = new();
    private bool _started;

    public GridPinManager(string root)
    {
        _root = root;
    }

    private sealed class SheetProcess
    {
        public string Country { get; set; } = "";
        public string Label { get; set; } = "";
        public string SheetPath { get; set; } = "";
        public string? PoiPath { get; set; }
        public int Port { get; set; }
        public int DesiredPort { get; set; }
        public Process? Process { get; set; }
        public bool Ready { get; set; }
        public string? Error { get; set; }
        public string PortFile => System.IO.Path.Combine(System.IO.Path.GetDirectoryName(SheetPath) ?? "", "." + System.IO.Path.GetFileName(SheetPath) + ".port");
    }

    private string GridPinExe => System.IO.Path.Combine(_root, "Tools", "gridpin.exe");

    public bool Installed => File.Exists(GridPinExe);

    public async Task StartAsync()
    {
        lock (_lock)
        {
            if (_started) return;
            _started = true;
        }

        if (!Installed) return;

        var world = System.IO.Path.Combine(_root, "Search", "world_places.bin");
        var ports = new[] { 8091, 8092, 8093 };
        var defs = new[]
        {
            new { Country = "us", Label = "United States", Sheet = System.IO.Path.Combine(_root, "Search", "Addresses", "usa.bin"), Poi = System.IO.Path.Combine(_root, "Search", "Places", "us_poi.bin") },
            new { Country = "ca", Label = "Canada", Sheet = System.IO.Path.Combine(_root, "Search", "Addresses", "canada.bin"), Poi = System.IO.Path.Combine(_root, "Search", "Places", "ca_poi.bin") },
            new { Country = "mx", Label = "Mexico", Sheet = System.IO.Path.Combine(_root, "Search", "Addresses", "mexico.bin"), Poi = System.IO.Path.Combine(_root, "Search", "Places", "mx_poi.bin") }
        };

        int portIndex = 0;
        foreach (var def in defs)
        {
            if (!File.Exists(def.Sheet)) continue;
            var sp = new SheetProcess
            {
                Country = def.Country,
                Label = def.Label,
                SheetPath = def.Sheet,
                PoiPath = File.Exists(def.Poi) ? def.Poi : null,
                DesiredPort = ports[Math.Min(portIndex++, ports.Length - 1)]
            };
            lock (_lock) _sheets.Add(sp);
            _ = RunSheetAsync(sp, File.Exists(world) ? world : null);
        }
    }

    private async Task RunSheetAsync(SheetProcess sheet, string? world)
    {
        for (int attempt = 0; attempt < 8; attempt++)
        {
            var port = sheet.DesiredPort + attempt;
            try
            {
                var psi = new ProcessStartInfo(GridPinExe)
                {
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    WorkingDirectory = _root
                };
                psi.ArgumentList.Add("serve");
                psi.ArgumentList.Add(sheet.SheetPath);
                psi.ArgumentList.Add("--host");
                psi.ArgumentList.Add("127.0.0.1");
                psi.ArgumentList.Add("--port");
                psi.ArgumentList.Add(port.ToString());
                if (sheet.PoiPath != null)
                {
                    psi.ArgumentList.Add("--poi");
                    psi.ArgumentList.Add(sheet.PoiPath);
                }
                if (world != null)
                {
                    psi.ArgumentList.Add("--also-after");
                    psi.ArgumentList.Add(world);
                }

                var process = new Process { StartInfo = psi, EnableRaisingEvents = true };
                process.OutputDataReceived += (_, _) => { };
                process.ErrorDataReceived += (_, e) =>
                {
                    if (!string.IsNullOrWhiteSpace(e.Data)) sheet.Error = e.Data;
                };
                process.Start();
                process.BeginOutputReadLine();
                process.BeginErrorReadLine();
                sheet.Process = process;
                sheet.Port = port;

                if (await WaitForHealthAsync(sheet, port, TimeSpan.FromSeconds(35)))
                {
                    sheet.Ready = true;
                    sheet.Error = null;
                    return;
                }

                try { if (!process.HasExited) process.Kill(true); } catch { }
                sheet.Ready = false;
            }
            catch (Exception ex)
            {
                sheet.Error = ex.Message;
            }
        }
    }

    private async Task<bool> WaitForHealthAsync(SheetProcess sheet, int port, TimeSpan timeout)
    {
        var deadline = DateTime.UtcNow + timeout;
        while (DateTime.UtcNow < deadline)
        {
            if (sheet.Process == null || sheet.Process.HasExited)
            {
                if (sheet.Process != null && sheet.Process.HasExited)
                {
                    sheet.Error = "gridpin exited with code " + sheet.Process.ExitCode + ".";
                    return false;
                }
            }
            try
            {
                using var response = await _http.GetAsync($"http://127.0.0.1:{port}/health");
                if (response.IsSuccessStatusCode) return true;
            }
            catch { }
            await Task.Delay(500);
        }
        return false;
    }

    public void Stop()
    {
        lock (_lock)
        {
            foreach (var sheet in _sheets)
            {
                try
                {
                    if (sheet.Process != null && !sheet.Process.HasExited) sheet.Process.Kill(true);
                }
                catch { }
            }
            _sheets.Clear();
        }
    }

    public async Task RestartAsync()
    {
        Stop();
        lock (_lock) _started = false;
        await StartAsync();
    }

    public object Status()
    {
        lock (_lock)
        {
            var sheets = _sheets.Select(s => new
            {
                country = s.Country,
                label = s.Label,
                ready = s.Ready,
                sheet = System.IO.Path.GetFileName(s.SheetPath),
                hasPoi = s.PoiPath != null,
                port = s.Port,
                error = s.Error
            }).ToArray();
            return new
            {
                installed = Installed,
                ready = sheets.Any(s => s.ready),
                sheets,
                message = !Installed
                    ? "gridpin.exe is missing from Tools."
                    : sheets.Length == 0
                        ? "No offline search sheets installed. Download the search pack."
                        : sheets.Any(s => s.ready) ? "Offline search ready." : "Starting offline search…"
            };
        }
    }

    private List<(string Country, int Port)> ReadySheets()
    {
        lock (_lock)
        {
            return _sheets.Where(s => s.Ready).Select(s => (s.Country, s.Port)).ToList();
        }
    }

    // Geocoders are sensitive to duplicated tokens such as "Washington DC, DC 20500".
    // Commas carry no meaning for the sheet parser, so flatten punctuation and drop
    // adjacent repeats before sending the query.
    private static string NormalizeQuery(string query)
    {
        if (string.IsNullOrWhiteSpace(query)) return query;
        var tokens = query
            .Replace(',', ' ')
            .Replace(';', ' ')
            .Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var kept = new List<string>(tokens.Length);
        foreach (var token in tokens)
        {
            if (kept.Count > 0 && string.Equals(kept[^1], token, StringComparison.OrdinalIgnoreCase)) continue;
            kept.Add(token);
        }
        return string.Join(' ', kept);
    }

    public async Task<JsonArray> SearchAsync(string query, int limit, string? country = null)
    {
        query = NormalizeQuery(query);
        var sheets = ReadySheets();
        if (!string.IsNullOrWhiteSpace(country))
        {
            sheets = sheets.Where(s => s.Country.Equals(country, StringComparison.OrdinalIgnoreCase)).ToList();
        }
        if (sheets.Count == 0) return new JsonArray();
        var tasks = sheets.Select(async sheet =>
        {
            var url = $"http://127.0.0.1:{sheet.Port}/v1/geocode?q={Uri.EscapeDataString(query)}&k={Math.Clamp(limit, 1, 20)}";
            var json = await _http.GetStringAsync(url);
            var doc = JsonNode.Parse(json);
            return (sheet.Country, Results: doc?["results"]?.AsArray() ?? new JsonArray());
        });
        var all = await Task.WhenAll(tasks);
        var merged = new JsonArray();
        foreach (var (sheetCountry, results) in all)
        {
            foreach (var item in results)
            {
                if (item is not JsonObject obj) continue;
                if (obj["weak"]?.GetValue<bool>() == true) continue;
                var lat = obj["lat"]?.GetValue<double>() ?? 0;
                var lon = obj["lon"]?.GetValue<double>() ?? 0;
                if (Math.Abs(lat) < 1e-6 && Math.Abs(lon) < 1e-6) continue;
                var level = obj["match_level"]?.GetValue<string>() ?? "";
                if (level is not ("PointAddress" or "StreetAddress" or "StreetAddressExt" or "StreetInt" or "POI")) continue;
                obj["country"] = sheetCountry;
                obj["source"] = "GridPin · " + sheetCountry.ToUpperInvariant();
                merged.Add(obj.DeepClone());
            }
        }

        return new JsonArray(merged
            .OfType<JsonObject>()
            .OrderByDescending(o => o["confidence"]?.GetValue<double>() ?? 0)
            .ThenByDescending(o => o["score"]?.GetValue<double>() ?? 0)
            .Take(Math.Clamp(limit, 1, 20))
            .Select(o => (JsonNode)o.DeepClone())
            .ToArray());
    }

}
