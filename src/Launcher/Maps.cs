using System.Buffers.Binary;
using System.Text;
using System.Text.Json;

namespace PortableMapViewer;

internal sealed record PmtilesHeader(
    int SpecVersion,
    int MinZoom,
    int MaxZoom,
    double MinLon,
    double MinLat,
    double MaxLon,
    double MaxLat,
    double CenterLon,
    double CenterLat,
    int CenterZoom,
    int TileType,
    int InternalCompression,
    int TileCompression
);

internal static class PmtilesReader
{
    public static PmtilesHeader? TryRead(string path)
    {
        try
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            var buffer = new byte[127];
            int read = stream.Read(buffer, 0, buffer.Length);
            if (read < 127) return null;
            if (Encoding.ASCII.GetString(buffer, 0, 7) != "PMTiles") return null;
            int spec = buffer[7];
            if (spec > 3) return null;

            return new PmtilesHeader(
                spec,
                buffer[100],
                buffer[101],
                BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(102, 4)) / 10_000_000d,
                BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(106, 4)) / 10_000_000d,
                BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(110, 4)) / 10_000_000d,
                BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(114, 4)) / 10_000_000d,
                BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(119, 4)) / 10_000_000d,
                BinaryPrimitives.ReadInt32LittleEndian(buffer.AsSpan(123, 4)) / 10_000_000d,
                buffer[118],
                buffer[99],
                buffer[97],
                buffer[98]
            );
        }
        catch
        {
            return null;
        }
    }
}

internal sealed class MapInfo
{
    public string Path { get; set; } = "";
    public string Name { get; set; } = "";
    public long Bytes { get; set; }
    public int MinZoom { get; set; }
    public int MaxZoom { get; set; }
    public double[] Bounds { get; set; } = Array.Empty<double>();
    public double[] Center { get; set; } = Array.Empty<double>();
    public int TileType { get; set; }
    public int SpecVersion { get; set; }
    public string? DatasetDate { get; set; }
    public string? DatasetVersion { get; set; }
    public string? Attribution { get; set; }
    public string? SourceUrl { get; set; }
    public string? Error { get; set; }

    public bool Contains(double lon, double lat, double margin = 0)
    {
        if (Bounds.Length != 4) return false;
        return lon >= Bounds[0] - margin && lon <= Bounds[2] + margin &&
               lat >= Bounds[1] - margin && lat <= Bounds[3] + margin;
    }

    public double Area => Bounds.Length == 4 ? Math.Max(0, Bounds[2] - Bounds[0]) * Math.Max(0, Bounds[3] - Bounds[1]) : double.MaxValue;
}

internal sealed class MapCatalog
{
    private readonly string _root;
    private readonly object _lock = new();
    private List<MapInfo> _cache = new();
    private DateTime _cachedAt = DateTime.MinValue;

    public MapCatalog(string root) => _root = root;

    public List<MapInfo> List(bool force = false)
    {
        lock (_lock)
        {
            if (!force && DateTime.UtcNow - _cachedAt < TimeSpan.FromSeconds(2)) return _cache;
            _cache = Scan();
            _cachedAt = DateTime.UtcNow;
            return _cache;
        }
    }

    private List<MapInfo> Scan()
    {
        var maps = new List<MapInfo>();
        var mapsRoot = Path.Combine(_root, "Maps");
        if (!Directory.Exists(mapsRoot)) return maps;

        foreach (var file in Directory.EnumerateFiles(mapsRoot, "*.pmtiles", SearchOption.AllDirectories))
        {
            var name = Path.GetFileName(file);
            if (name.EndsWith(".part", StringComparison.OrdinalIgnoreCase) ||
                name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase) ||
                name.Contains(".bak-", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            var header = PmtilesReader.TryRead(file);
            long realLength = 0;
            try
            {
                using var lengthStream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                realLength = lengthStream.Length;
            }
            catch { }
            var info = new MapInfo
            {
                Path = Path.GetRelativePath(_root, file).Replace('\\', '/'),
                Name = name,
                Bytes = realLength
            };

            if (header == null)
            {
                info.Error = "Not a readable PMTiles v3 archive.";
                maps.Add(info);
                continue;
            }

            info.MinZoom = header.MinZoom;
            info.MaxZoom = header.MaxZoom;
            info.Bounds = new[] { header.MinLon, header.MinLat, header.MaxLon, header.MaxLat };
            info.Center = new[] { header.CenterLon, header.CenterLat, header.CenterZoom };
            info.TileType = header.TileType;
            info.SpecVersion = header.SpecVersion;

            var sidecar = file + ".json";
            if (File.Exists(sidecar))
            {
                try
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(sidecar));
                    var root = doc.RootElement;
                    if (root.TryGetProperty("datasetDate", out var date)) info.DatasetDate = date.GetString();
                    if (root.TryGetProperty("datasetVersion", out var version)) info.DatasetVersion = version.GetString();
                    if (root.TryGetProperty("attribution", out var attribution)) info.Attribution = attribution.GetString();
                    if (root.TryGetProperty("sourceUrl", out var source)) info.SourceUrl = source.GetString();
                }
                catch { }
            }

            maps.Add(info);
        }

        return maps
            .OrderByDescending(m => m.MaxZoom)
            .ThenBy(m => m.Area)
            .ThenBy(m => m.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }
}
