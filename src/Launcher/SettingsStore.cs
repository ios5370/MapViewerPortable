using System.Text.Json;
using System.Text.Json.Nodes;

namespace PortableMapViewer;

internal sealed class SettingsStore
{
    private readonly string _path;
    private readonly object _lock = new();

    public SettingsStore(string root)
    {
        _path = Path.Combine(root, "UserData", "Settings", "settings.json");
        Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
    }

    public string Read()
    {
        lock (_lock)
        {
            try
            {
                if (File.Exists(_path)) return File.ReadAllText(_path);
            }
            catch { }
            return "{}";
        }
    }

    public void Write(string json)
    {
        lock (_lock)
        {
            try
            {
                var node = JsonNode.Parse(json);
                if (node == null) return;
                var temp = _path + ".tmp";
                File.WriteAllText(temp, node.ToJsonString(AppEnv.Json));
                File.Move(temp, _path, true);
            }
            catch { }
        }
    }
}
