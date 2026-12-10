using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace PortableMapViewer;

internal static class AppEnv
{
    public static string Root { get; set; } = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
    public static string Version => "1.0.0";
    public static int Port { get; set; }
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    public static string P(string relative) => Path.Combine(Root, relative.Replace('/', Path.DirectorySeparatorChar));

    public static void EnsureDirectories()
    {
        foreach (var dir in new[]
        {
            "Application", "Application/Viewer", "Application/MapLibre", "Application/Styles",
            "Application/Fonts", "Application/Icons", "Maps", "Maps/Regions",
            "Search", "Search/Addresses", "Search/Places", "Search/Repeaters", "Search/Reference",
            "Tools", "UserData", "UserData/Settings", "UserData/Bookmarks", "UserData/Markers",
            "UserData/Tracks", "Downloads", "Licenses"
        })
        {
            Directory.CreateDirectory(P(dir));
        }
    }
}

internal static class Program
{
    private static readonly ManualResetEventSlim Exit = new(false);

    public static void Main(string[] args)
    {
        AppEnv.Root = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        AppEnv.EnsureDirectories();

        bool openBrowser = !args.Any(a => a.Equals("--no-browser", StringComparison.OrdinalIgnoreCase));
        int startPort = 8765;
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (args[i].Equals("--port", StringComparison.OrdinalIgnoreCase) &&
                int.TryParse(args[i + 1], out var p) && p > 0 && p < 65536)
            {
                startPort = p;
            }
        }

        var maps = new MapCatalog(AppEnv.Root);
        var settings = new SettingsStore(AppEnv.Root);
        var catalog = new CatalogService(AppEnv.Root);
        var gridpin = new GridPinManager(AppEnv.Root);
        var jobs = new JobManager(AppEnv.Root, catalog, gridpin, maps);
        var spacewx = new SpaceWeatherService(AppEnv.Root);
        var api = new ApiRouter(AppEnv.Root, maps, catalog, gridpin, jobs, settings, spacewx);

        LocalServer? server = null;
        for (int candidate = startPort; candidate < startPort + 40; candidate++)
        {
            try
            {
                server = new LocalServer(AppEnv.Root, candidate, api);
                server.Start();
                AppEnv.Port = candidate;
                break;
            }
            catch
            {
                server?.Dispose();
                server = null;
            }
        }

        if (server == null)
        {
            Console.Error.WriteLine("Could not find a free local port between " + startPort + " and " + (startPort + 39) + ".");
            Console.Error.WriteLine("Close another copy of the viewer and try again.");
            Environment.ExitCode = 1;
            return;
        }

        _ = gridpin.StartAsync();

        Console.WriteLine();
        Console.WriteLine("  Portable Map Viewer");
        Console.WriteLine("  -------------------");
        Console.WriteLine("  " + server.Url);
        Console.WriteLine("  " + AppEnv.Root);
        Console.WriteLine();
        Console.WriteLine("  Keep this window open while you use the viewer.");
        Console.WriteLine("  Press Ctrl+C to stop.");
        Console.WriteLine();

        var mapsDir = Path.Combine(AppEnv.Root, "Maps");
        var hasMaps = Directory.Exists(mapsDir) &&
            Directory.EnumerateFiles(mapsDir, "*.pmtiles", SearchOption.AllDirectories)
                .Any(file => new FileInfo(file).Length > 127);
        var openUrl = hasMaps ? server.Url : server.Url + "Application/Viewer/download.html";
        if (!hasMaps)
        {
            Console.WriteLine("  No map archives found. Opening the download manager first.");
        }

        if (openBrowser)
        {
            try
            {
                Process.Start(new ProcessStartInfo(openUrl) { UseShellExecute = true });
            }
            catch
            {
                Console.WriteLine("  Open this address in your browser: " + openUrl);
            }
        }

        Console.CancelKeyPress += (_, e) =>
        {
            e.Cancel = true;
            Exit.Set();
        };
        AppDomain.CurrentDomain.ProcessExit += (_, _) =>
        {
            gridpin.Stop();
            server.Dispose();
        };

        Exit.Wait();

        gridpin.Stop();
        server.Dispose();
    }
}
