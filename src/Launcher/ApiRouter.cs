using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PortableMapViewer;

internal sealed class ApiRouter
{
    private readonly string _root;
    private readonly MapCatalog _maps;
    private readonly CatalogService _catalog;
    private readonly GridPinManager _gridpin;
    private readonly JobManager _jobs;
    private readonly SettingsStore _settings;
    private readonly SpaceWeatherService _spacewx;

    public ApiRouter(string root, MapCatalog maps, CatalogService catalog, GridPinManager gridpin, JobManager jobs, SettingsStore settings, SpaceWeatherService spacewx)
    {
        _root = root;
        _maps = maps;
        _catalog = catalog;
        _gridpin = gridpin;
        _jobs = jobs;
        _settings = settings;
        _spacewx = spacewx;
    }

    public async Task HandleAsync(HttpRequest request, HttpResponse response)
    {
        try
        {
            var path = request.Path.TrimEnd('/');
            if (path.Length == 0) path = "/";

            if (path == "/api/health")
            {
                response.Json(new { ok = true, version = AppEnv.Version, port = AppEnv.Port });
                return;
            }

            if (path == "/api/system")
            {
                response.Json(new
                {
                    ok = true,
                    version = AppEnv.Version,
                    port = AppEnv.Port,
                    root = _root,
                    platform = Environment.OSVersion.VersionString,
                    freeBytes = CatalogService.GetFreeBytes(_root),
                    maps = _maps.List(true).Count,
                    gridpin = _gridpin.Status()
                });
                return;
            }

            if (path == "/api/maps")
            {
                response.Json(new { maps = _maps.List(true) });
                return;
            }

            if (path == "/api/catalog")
            {
                var build = await _catalog.GetLatestBuildAsync();
                var sheets = await _catalog.GetSheetsAsync();
                response.Json(new
                {
                    build = new
                    {
                        key = build.Key,
                        date = build.Date,
                        size = build.Size,
                        version = build.Version,
                        uploaded = build.Uploaded,
                        url = build.Url
                    },
                    sheets = sheets.Select(s => new
                    {
                        id = s.Id,
                        file = s.File,
                        title = s.Title,
                        category = s.Category,
                        country = s.Country,
                        size = s.Size,
                        url = s.Url
                    }),
                    presets = CatalogService.Presets.Select(p => new
                    {
                        id = p.Id,
                        title = p.Title,
                        detail = p.Detail,
                        output = p.Output,
                        merge = p.Merge,
                        approxArchiveBytes = (long)(p.ApproxArchiveGiB * CatalogService.Gib),
                        approxRequiredBytes = (long)(p.ApproxRequiredGiB * CatalogService.Gib),
                        approxReplaceBytes = (long)(p.ApproxReplaceGiB * CatalogService.Gib),
                        parts = p.Parts.Select(x => new { bbox = x.Bbox, minzoom = x.MinZoom, maxzoom = x.MaxZoom })
                    }),
                    gridpin = _gridpin.Status()
                });
                return;
            }

            if (path == "/api/jobs")
            {
                if (request.Method == "POST")
                {
                    var body = ReadJson<DownloadRequest>(request);
                    if (body == null) { response.Json(new { error = "Invalid JSON." }, 400); return; }
                    var job = _jobs.Start(body);
                    response.Json(job.ToDto(), 201);
                    return;
                }
                response.Json(new { jobs = _jobs.List() });
                return;
            }

            if (path.StartsWith("/api/jobs/", StringComparison.OrdinalIgnoreCase))
            {
                var rest = path["/api/jobs/".Length..];
                var slash = rest.IndexOf('/');
                var id = slash >= 0 ? rest[..slash] : rest;
                var action = slash >= 0 ? rest[(slash + 1)..] : "";
                if (action == "cancel" && request.Method == "POST")
                {
                    response.Json(new { ok = _jobs.Cancel(id) });
                    return;
                }
                var job = _jobs.Get(id);
                if (job == null) { response.Json(new { error = "Job not found." }, 404); return; }
                response.Json(job);
                return;
            }

            if (path == "/api/spacewx")
            {
                var offlineOnly = string.Equals(request.QueryValue("offline"), "1", StringComparison.OrdinalIgnoreCase);
                response.Json(await _spacewx.GetAsync(offlineOnly));
                return;
            }

            if (path == "/api/spacewx/image")
            {
                var name = (request.QueryValue("name") ?? "").Trim().ToLowerInvariant();
                if (name is not ("sun" or "aurora" or "corona"))
                {
                    response.Text("Unknown image.", 404);
                    return;
                }
                var offlineOnly = string.Equals(request.QueryValue("offline"), "1", StringComparison.OrdinalIgnoreCase);
                var image = await _spacewx.GetImageAsync(name, offlineOnly);
                if (image == null)
                {
                    response.Text("No cached image available.", 404);
                    return;
                }
                response.Headers["Content-Type"] = image.Value.ContentType;
                response.Headers["Cache-Control"] = "no-store";
                response.Body = image.Value.Bytes;
                return;
            }

            if (path == "/api/gridpin/status")
            {
                response.Json(_gridpin.Status());
                return;
            }

            if (path == "/api/gridpin/search")
            {
                var query = request.QueryValue("q") ?? "";
                var limit = int.TryParse(request.QueryValue("limit"), out var l) ? l : 8;
                var country = request.QueryValue("country");
                if (query.Trim().Length < 2) { response.Json(new { results = Array.Empty<object>() }); return; }
                var results = await _gridpin.SearchAsync(query, limit, country);
                response.Json(new { results });
                return;
            }

            if (path == "/api/settings")
            {
                if (request.Method == "POST")
                {
                    _settings.Write(System.Text.Encoding.UTF8.GetString(request.Body));
                    response.Json(new { ok = true });
                    return;
                }
                var text = _settings.Read();
                JsonNode? node;
                try { node = JsonNode.Parse(text); } catch { node = new JsonObject(); }
                response.Json(node ?? new JsonObject());
                return;
            }

            if (path == "/api/open-folder" && request.Method == "POST")
            {
                var body = ReadJson<FolderRequest>(request);
                var name = (body?.Name ?? "").Trim();
                var allowed = new[] { "Maps", "Search", "Downloads", "UserData", "Licenses" };
                if (!allowed.Contains(name, StringComparer.OrdinalIgnoreCase))
                {
                    response.Json(new { error = "Folder not allowed." }, 400);
                    return;
                }
                var folder = Path.Combine(_root, name);
                Directory.CreateDirectory(folder);
                Process.Start(new ProcessStartInfo("explorer.exe", "\"" + folder + "\"") { UseShellExecute = true });
                response.Json(new { ok = true });
                return;
            }

            response.Json(new { error = "Unknown API endpoint." }, 404);
        }
        catch (Exception ex)
        {
            response.Json(new { error = ex.Message }, 500);
        }
    }

    private static T? ReadJson<T>(HttpRequest request) where T : class
    {
        try
        {
            if (request.Body.Length == 0) return null;
            return JsonSerializer.Deserialize<T>(request.Body, AppEnv.Json);
        }
        catch
        {
            return null;
        }
    }

}

internal sealed class FolderRequest
{
    public string? Name { get; set; }
}
