using System.Text.Json;

namespace PortableMapViewer;

internal sealed record MapPart(string Bbox, int MinZoom, int MaxZoom);

internal sealed record MapPreset(
    string Id,
    string Title,
    string Detail,
    string Output,
    MapPart[] Parts,
    bool Merge,
    double ApproxArchiveGiB,
    double ApproxRequiredGiB
)
{
    // A safe update keeps the old archive while the new one is staged and
    // merged. The fresh-build figure above is stage + final + reserve; this
    // figure also includes the existing archive.
    public double ApproxReplaceGiB => ApproxArchiveGiB * 3.2 + 2;
}

internal sealed class BuildInfo
{
    public string Key { get; set; } = "";
    public long Size { get; set; }
    public string Version { get; set; } = "";
    public string Uploaded { get; set; } = "";
    public string Url => "https://build.protomaps.com/" + Key;
    public string Date => Key.Replace(".pmtiles", "");
}

internal sealed class GridPinSheet
{
    public string Id { get; set; } = "";
    public string File { get; set; } = "";
    public string Title { get; set; } = "";
    public string Category { get; set; } = "";
    public string Country { get; set; } = "";
    public long Size { get; set; }
    public string Url => "https://dl.gridpin.dev/v0.12.0/" + File;
}

internal sealed class CatalogService
{
    public const double Gib = 1024d * 1024 * 1024;
    private readonly string _root;
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromSeconds(60) };
    private BuildInfo? _build;
    private DateTime _buildAt = DateTime.MinValue;
    private List<GridPinSheet>? _sheets;
    private DateTime _sheetsAt = DateTime.MinValue;

    public CatalogService(string root)
    {
        _root = root;
        _http.DefaultRequestHeaders.UserAgent.ParseAdd("PortableMapViewer/1.0");
    }

    // Sizes are measured with `pmtiles extract --dry-run` against the
    // 20261209 Protomaps build. They are approximate and used for the drive
    // labels and the free-space guard; the actual download may differ slightly.
    public static readonly MapPreset[] Presets =
    {
        new("us-z15-world-z13", "United States Max + World Medium", "US zoom 0–15 with the rest of the world at zoom 0–13. Recommended for a US-focused portable drive.", "us-z15-world-z13.pmtiles", new[]
        {
            new MapPart("-180,-85,180,85", 0, 13),
            new MapPart("-125,24,-66,50", 14, 15),
            new MapPart("-170,51,-129,72", 14, 15),
            new MapPart("-161,18,-154,23", 14, 15),
            new MapPart("-68,17,-65,19", 14, 15)
        }, true, 52.09, 116.6),
        new("world-z10", "World — Basic", "Whole planet, zoom 0–10. Good for a very small drive.", "world-z10.pmtiles", new[] { new MapPart("-180,-85,180,85", 0, 10) }, false, 3.80, 10.4),
        new("world-z12", "World — Standard", "Whole planet, zoom 0–12. Towns and major roads.", "world-z12.pmtiles", new[] { new MapPart("-180,-85,180,85", 0, 12) }, false, 18.00, 41.6),
        new("world-z13", "World — Detailed", "Whole planet, zoom 0–13. Recommended world base.", "world-z13.pmtiles", new[] { new MapPart("-180,-85,180,85", 0, 13) }, false, 36.00, 81.2),
        new("world-z14", "World — High Detail", "Whole planet, zoom 0–14. Large, but covers everything.", "world-z14.pmtiles", new[] { new MapPart("-180,-85,180,85", 0, 14) }, false, 69.00, 153.8),
        new("world-z15", "World — Maximum", "Whole planet, zoom 0–15. The complete Protomaps planet archive.", "world-z15.pmtiles", new[] { new MapPart("-180,-85,180,85", 0, 15) }, false, 130.67, 289.5),
        new("us-z15", "United States — Maximum", "US zoom 0–15, including CONUS, Alaska, Hawaii and Puerto Rico.", "us-z15.pmtiles", new[]
        {
            new MapPart("-125,24,-66,50", 0, 15),
            new MapPart("-170,51,-129,72", 0, 15),
            new MapPart("-161,18,-154,23", 0, 15),
            new MapPart("-68,17,-65,19", 0, 15)
        }, true, 20.50, 47.1),
        new("na-z15", "North America — Maximum", "US, Canada, Mexico, Central America and the Caribbean at zoom 0–15.", "north-america-z15.pmtiles", new[] { new MapPart("-170,7,-50,72", 0, 15) }, false, 34.00, 76.8),
        new("na-z15-world-z13", "North America Max + World Detailed", "World zoom 0–13, with North America zoom 14–15 on top. Best balance for a portable drive.", "north-america-z15-world-z13.pmtiles", new[]
        {
            new MapPart("-180,-85,180,85", 0, 13),
            new MapPart("-170,7,-50,72", 14, 15)
        }, true, 61.00, 136.2)
    };

    public static readonly GridPinSheet[] Sheets =
    {
        new() { Id = "usa", File = "usa.bin", Title = "United States addresses", Category = "address", Country = "US" },
        new() { Id = "canada", File = "canada.bin", Title = "Canada addresses", Category = "address", Country = "CA" },
        new() { Id = "mexico", File = "mexico.bin", Title = "Mexico addresses", Category = "address", Country = "MX" },
        new() { Id = "us-poi", File = "us_poi.bin", Title = "United States businesses & landmarks", Category = "places", Country = "US" },
        new() { Id = "ca-poi", File = "ca_poi.bin", Title = "Canada businesses & landmarks", Category = "places", Country = "CA" },
        new() { Id = "mx-poi", File = "mx_poi.bin", Title = "Mexico businesses & landmarks", Category = "places", Country = "MX" },
        new() { Id = "world-places", File = "world_places.bin", Title = "Worldwide towns & cities", Category = "world", Country = "World" }
    };

    public static MapPreset? GetPreset(string id) => Presets.FirstOrDefault(p => p.Id == id);

    public async Task<BuildInfo> GetLatestBuildAsync(bool force = false)
    {
        if (!force && _build != null && DateTime.UtcNow - _buildAt < TimeSpan.FromMinutes(30)) return _build;
        var json = await _http.GetStringAsync("https://build-metadata.protomaps.dev/builds.json");
        using var doc = JsonDocument.Parse(json);
        BuildInfo? latest = null;
        foreach (var item in doc.RootElement.EnumerateArray())
        {
            var key = item.TryGetProperty("key", out var k) ? k.GetString() ?? "" : "";
            if (string.IsNullOrWhiteSpace(key)) continue;
            var build = new BuildInfo
            {
                Key = key,
                Size = item.TryGetProperty("size", out var s) ? s.GetInt64() : 0,
                Version = item.TryGetProperty("version", out var v) ? v.GetString() ?? "" : "",
                Uploaded = item.TryGetProperty("uploaded", out var u) ? u.GetString() ?? "" : ""
            };
            if (latest == null || string.CompareOrdinal(build.Key, latest.Key) > 0) latest = build;
        }
        _build = latest ?? throw new InvalidOperationException("The Protomaps build list was empty.");
        _buildAt = DateTime.UtcNow;
        return _build;
    }

    public async Task<List<GridPinSheet>> GetSheetsAsync(bool force = false)
    {
        if (!force && _sheets != null && DateTime.UtcNow - _sheetsAt < TimeSpan.FromMinutes(30)) return _sheets;
        var list = Sheets.Select(s => new GridPinSheet
        {
            Id = s.Id,
            File = s.File,
            Title = s.Title,
            Category = s.Category,
            Country = s.Country
        }).ToList();

        await Task.WhenAll(list.Select(async sheet =>
        {
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Head, sheet.Url);
                using var response = await _http.SendAsync(request);
                if (response.IsSuccessStatusCode)
                {
                    sheet.Size = response.Content.Headers.ContentLength ?? 0;
                }
            }
            catch { }
        }));

        _sheets = list;
        _sheetsAt = DateTime.UtcNow;
        return list;
    }

    public async Task<string> GetGridPinChecksumsAsync()
    {
        return await _http.GetStringAsync("https://dl.gridpin.dev/v0.12.0/SHA256SUMS");
    }

    public static long GetFreeBytes(string root)
    {
        try
        {
            var pathRoot = Path.GetPathRoot(Path.GetFullPath(root));
            if (string.IsNullOrWhiteSpace(pathRoot)) return 0;
            return new DriveInfo(pathRoot).AvailableFreeSpace;
        }
        catch
        {
            return 0;
        }
    }
}
