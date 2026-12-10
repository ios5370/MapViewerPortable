using System.Buffers;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace PortableMapViewer;

internal sealed class HttpRequest
{
    public string Method { get; set; } = "GET";
    public string RawTarget { get; set; } = "/";
    public string Path { get; set; } = "/";
    public Dictionary<string, string> Query { get; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, string> Headers { get; } = new(StringComparer.OrdinalIgnoreCase);
    public byte[] Body { get; set; } = Array.Empty<byte>();

    public string? QueryValue(string name) => Query.TryGetValue(name, out var value) ? value : null;
    public string? HeaderValue(string name) => Headers.TryGetValue(name, out var value) ? value : null;
}

internal sealed class HttpResponse
{
    public int Status { get; set; } = 200;
    public string Reason { get; set; } = "OK";
    public Dictionary<string, string> Headers { get; } = new(StringComparer.OrdinalIgnoreCase);
    public byte[]? Body { get; set; }
    public string? FilePath { get; set; }
    public long RangeStart { get; set; }
    public long RangeEnd { get; set; } = -1;
    public bool HeadOnly { get; set; }

    public void Json(object value, int status = 200)
    {
        Status = status;
        Reason = status switch { 200 => "OK", 201 => "Created", 400 => "Bad Request", 404 => "Not Found", 409 => "Conflict", 500 => "Internal Server Error", _ => "OK" };
        Headers["Content-Type"] = "application/json; charset=utf-8";
        Body = JsonSerializer.SerializeToUtf8Bytes(value, AppEnv.Json);
    }

    public void Text(string text, int status = 200)
    {
        Status = status;
        Reason = status switch { 200 => "OK", 400 => "Bad Request", 403 => "Forbidden", 404 => "Not Found", 405 => "Method Not Allowed", 415 => "Unsupported Media Type", 500 => "Internal Server Error", _ => "OK" };
        Headers["Content-Type"] = "text/plain; charset=utf-8";
        Body = Encoding.UTF8.GetBytes(text);
    }
}

internal sealed class LocalServer : IDisposable
{
    private readonly string _root;
    private readonly TcpListener _listener;
    private readonly CancellationTokenSource _cts = new();
    private readonly ApiRouter _api;
    private bool _disposed;

    public int Port { get; }
    public string Url => $"http://127.0.0.1:{Port}/";

    public LocalServer(string root, int port, ApiRouter api)
    {
        _root = root;
        _api = api;
        Port = port;
        _listener = new TcpListener(IPAddress.Loopback, port);
        _listener.Server.NoDelay = true;
    }

    public void Start()
    {
        _listener.Start(128);
        _ = AcceptLoopAsync();
    }

    private async Task AcceptLoopAsync()
    {
        while (!_cts.IsCancellationRequested)
        {
            TcpClient client;
            try
            {
                client = await _listener.AcceptTcpClientAsync(_cts.Token);
            }
            catch
            {
                break;
            }
            _ = Task.Run(() => HandleClientAsync(client));
        }
    }

    private async Task HandleClientAsync(TcpClient client)
    {
        using (client)
        {
            client.NoDelay = true;
            client.ReceiveTimeout = 30000;
            client.SendTimeout = 300000;
            try
            {
                using var stream = client.GetStream();
                var request = await ReadRequestAsync(stream, _cts.Token);
                if (request == null) return;

                var host = request.HeaderValue("Host") ?? "";
                if (!host.StartsWith("127.0.0.1:", StringComparison.OrdinalIgnoreCase) &&
                    !host.StartsWith("localhost:", StringComparison.OrdinalIgnoreCase))
                {
                    var forbidden = new HttpResponse();
                    forbidden.Text("Forbidden host.", 403);
                    await WriteResponseAsync(stream, forbidden, _cts.Token);
                    return;
                }

                if (request.Method.Equals("POST", StringComparison.OrdinalIgnoreCase))
                {
                    var origin = request.HeaderValue("Origin");
                    var expectedA = "http://127.0.0.1:" + Port;
                    var expectedB = "http://localhost:" + Port;
                    if (!string.IsNullOrWhiteSpace(origin) &&
                        !origin.Equals(expectedA, StringComparison.OrdinalIgnoreCase) &&
                        !origin.Equals(expectedB, StringComparison.OrdinalIgnoreCase))
                    {
                        var forbidden = new HttpResponse();
                        forbidden.Text("Cross-origin request refused.", 403);
                        await WriteResponseAsync(stream, forbidden, _cts.Token);
                        return;
                    }
                    var contentType = request.HeaderValue("Content-Type") ?? "";
                    if (!contentType.Contains("application/json", StringComparison.OrdinalIgnoreCase))
                    {
                        var badType = new HttpResponse();
                        badType.Text("JSON content type required.", 415);
                        await WriteResponseAsync(stream, badType, _cts.Token);
                        return;
                    }
                }

                var response = new HttpResponse { HeadOnly = request.Method.Equals("HEAD", StringComparison.OrdinalIgnoreCase) };
                if (request.Method.Equals("OPTIONS", StringComparison.OrdinalIgnoreCase))
                {
                    response.Status = 204;
                    response.Reason = "No Content";
                    response.Headers["Allow"] = "GET, HEAD, POST, OPTIONS";
                }
                else if (request.Path.StartsWith("/api/", StringComparison.OrdinalIgnoreCase))
                {
                    await _api.HandleAsync(request, response);
                }
                else
                {
                    await ServeStaticAsync(request, response);
                }

                await WriteResponseAsync(stream, response, _cts.Token);
            }
            catch (Exception ex)
            {
                try
                {
                    using var stream = client.GetStream();
                    var body = Encoding.UTF8.GetBytes("Server error: " + ex.Message);
                    var header = Encoding.ASCII.GetBytes(
                        "HTTP/1.1 500 Internal Server Error\r\n" +
                        "Content-Type: text/plain; charset=utf-8\r\n" +
                        "Content-Length: " + body.Length + "\r\n" +
                        "Connection: close\r\n\r\n");
                    await stream.WriteAsync(header);
                    await stream.WriteAsync(body);
                }
                catch { }
            }
        }
    }

    private static async Task<HttpRequest?> ReadRequestAsync(NetworkStream stream, CancellationToken token)
    {
        var buffer = ArrayPool<byte>.Shared.Rent(8192);
        try
        {
            using var header = new MemoryStream();
            int headerEnd = -1;
            while (headerEnd < 0)
            {
                var read = await stream.ReadAsync(buffer, token);
                if (read <= 0) return null;
                header.Write(buffer, 0, read);
                if (header.Length > 131072) return null;
                var data = header.GetBuffer();
                for (int i = 3; i < header.Length; i++)
                {
                    if (data[i - 3] == '\r' && data[i - 2] == '\n' && data[i - 1] == '\r' && data[i] == '\n')
                    {
                        headerEnd = i + 1;
                        break;
                    }
                }
            }

            var headerText = Encoding.ASCII.GetString(header.GetBuffer(), 0, headerEnd);
            var lines = headerText.Split("\r\n", StringSplitOptions.None);
            if (lines.Length == 0) return null;
            var requestLine = lines[0].Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (requestLine.Length < 2) return null;

            var request = new HttpRequest
            {
                Method = requestLine[0].ToUpperInvariant(),
                RawTarget = requestLine[1]
            };

            foreach (var line in lines.Skip(1))
            {
                var colon = line.IndexOf(':');
                if (colon <= 0) continue;
                var name = line[..colon].Trim();
                var value = line[(colon + 1)..].Trim();
                request.Headers[name] = value;
            }

            var target = request.RawTarget;
            var q = target.IndexOf('?');
            var pathPart = q >= 0 ? target[..q] : target;
            request.Path = Uri.UnescapeDataString(pathPart);
            if (q >= 0)
            {
                foreach (var pair in target[(q + 1)..].Split('&', StringSplitOptions.RemoveEmptyEntries))
                {
                    var eq = pair.IndexOf('=');
                    var key = eq >= 0 ? pair[..eq] : pair;
                    var value = eq >= 0 ? pair[(eq + 1)..] : "";
                    request.Query[Uri.UnescapeDataString(key)] = Uri.UnescapeDataString(value.Replace('+', ' '));
                }
            }

            int contentLength = 0;
            if (request.Headers.TryGetValue("Content-Length", out var lengthText)) int.TryParse(lengthText, out contentLength);
            if (contentLength > 1_000_000) return null;
            if (contentLength > 0)
            {
                var body = new byte[contentLength];
                int already = (int)(header.Length - headerEnd);
                int copied = 0;
                if (already > 0)
                {
                    copied = Math.Min(already, contentLength);
                    Array.Copy(header.GetBuffer(), headerEnd, body, 0, copied);
                }
                while (copied < contentLength)
                {
                    var read = await stream.ReadAsync(body.AsMemory(copied, contentLength - copied), token);
                    if (read <= 0) break;
                    copied += read;
                }
                request.Body = body;
            }

            return request;
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    private async Task ServeStaticAsync(HttpRequest request, HttpResponse response)
    {
        if (!request.Method.Equals("GET", StringComparison.OrdinalIgnoreCase) &&
            !request.Method.Equals("HEAD", StringComparison.OrdinalIgnoreCase))
        {
            response.Text("Method not allowed.", 405);
            return;
        }

        if (request.Path == "/" || request.Path.Equals("/index.html", StringComparison.OrdinalIgnoreCase))
        {
            response.Status = 302;
            response.Reason = "Found";
            response.Headers["Location"] = "/Application/Viewer/";
            response.Headers["Content-Length"] = "0";
            return;
        }

        var relative = request.Path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
        if (string.IsNullOrWhiteSpace(relative)) relative = Path.Combine("Application", "Viewer", "index.html");
        if (relative.EndsWith(Path.DirectorySeparatorChar)) relative = Path.Combine(relative, "index.html");

        string full;
        try
        {
            full = Path.GetFullPath(Path.Combine(_root, relative));
        }
        catch
        {
            response.Text("Bad path.", 400);
            return;
        }

        var rootWithSep = _root.EndsWith(Path.DirectorySeparatorChar) ? _root : _root + Path.DirectorySeparatorChar;
        if (!full.StartsWith(rootWithSep, StringComparison.OrdinalIgnoreCase) && !full.Equals(_root, StringComparison.OrdinalIgnoreCase))
        {
            response.Text("Forbidden.", 403);
            return;
        }

        if (Directory.Exists(full))
        {
            if (!request.Path.EndsWith('/'))
            {
                response.Status = 302;
                response.Reason = "Found";
                response.Headers["Location"] = request.Path + "/";
                response.Headers["Content-Length"] = "0";
                return;
            }
            full = Path.Combine(full, "index.html");
        }
        if (!File.Exists(full))
        {
            response.Text("Not found: " + request.Path, 404);
            return;
        }

        var info = new FileInfo(full);
        long length;
        try
        {
            using var lengthStream = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            length = lengthStream.Length;
        }
        catch
        {
            response.Text("Could not read the file.", 500);
            return;
        }
        var rangeHeader = request.HeaderValue("Range");
        long start = 0;
        long end = length - 1;
        bool partial = false;

        if (!string.IsNullOrWhiteSpace(rangeHeader))
        {
            var match = System.Text.RegularExpressions.Regex.Match(rangeHeader.Trim(), @"^bytes=(\d*)-(\d*)$");
            if (!match.Success)
            {
                response.Status = 416;
                response.Reason = "Range Not Satisfiable";
                response.Headers["Content-Range"] = "bytes */" + length;
                response.Headers["Content-Length"] = "0";
                return;
            }
            var first = match.Groups[1].Value;
            var last = match.Groups[2].Value;
            if (first == "" && last == "")
            {
                response.Status = 416;
                response.Reason = "Range Not Satisfiable";
                response.Headers["Content-Range"] = "bytes */" + length;
                response.Headers["Content-Length"] = "0";
                return;
            }
            if (first == "")
            {
                var suffix = long.TryParse(last, out var s) ? s : 0;
                suffix = Math.Clamp(suffix, 0, length);
                start = length - suffix;
                end = length - 1;
            }
            else
            {
                start = long.TryParse(first, out var st) ? st : 0;
                end = last == "" ? length - 1 : (long.TryParse(last, out var en) ? en : length - 1);
                end = Math.Min(end, length - 1);
            }
            if (start < 0 || start >= length || start > end)
            {
                response.Status = 416;
                response.Reason = "Range Not Satisfiable";
                response.Headers["Content-Range"] = "bytes */" + length;
                response.Headers["Content-Length"] = "0";
                return;
            }
            partial = true;
        }

        response.Status = partial ? 206 : 200;
        response.Reason = partial ? "Partial Content" : "OK";
        response.FilePath = full;
        response.RangeStart = start;
        response.RangeEnd = end;
        response.Headers["Content-Type"] = ContentType(full);
        response.Headers["Accept-Ranges"] = "bytes";
        response.Headers["X-Content-Type-Options"] = "nosniff";
        response.Headers["ETag"] = $"\"{length:x}-{info.LastWriteTimeUtc.Ticks:x}\"";
        response.Headers["Last-Modified"] = info.LastWriteTimeUtc.ToString("R");
        response.Headers["Content-Length"] = (end - start + 1).ToString();
        if (partial) response.Headers["Content-Range"] = $"bytes {start}-{end}/{length}";
        response.Headers["Cache-Control"] = full.EndsWith(".pmtiles", StringComparison.OrdinalIgnoreCase)
            ? "no-store"
            : full.Contains(Path.DirectorySeparatorChar + "Fonts" + Path.DirectorySeparatorChar) ||
              full.Contains(Path.DirectorySeparatorChar + "Icons" + Path.DirectorySeparatorChar)
                ? "public, max-age=86400"
                : "no-cache";
    }

    private static string ContentType(string path)
    {
        return Path.GetExtension(path).ToLowerInvariant() switch
        {
            ".html" or ".htm" => "text/html; charset=utf-8",
            ".js" or ".mjs" => "text/javascript; charset=utf-8",
            ".css" => "text/css; charset=utf-8",
            ".json" => "application/json; charset=utf-8",
            ".pbf" => "application/x-protobuf",
            ".pmtiles" => "application/vnd.pmtiles",
            ".png" => "image/png",
            ".jpg" or ".jpeg" => "image/jpeg",
            ".webp" => "image/webp",
            ".svg" => "image/svg+xml",
            ".ico" => "image/x-icon",
            ".txt" or ".md" => "text/plain; charset=utf-8",
            ".woff2" => "font/woff2",
            ".wasm" => "application/wasm",
            _ => "application/octet-stream"
        };
    }

    private static async Task WriteResponseAsync(NetworkStream stream, HttpResponse response, CancellationToken token)
    {
        if (response.FilePath != null)
        {
            var length = response.RangeEnd - response.RangeStart + 1;
            response.Headers["Content-Length"] = length.ToString();
            var header = BuildHeader(response);
            await stream.WriteAsync(header, token);
            if (!response.HeadOnly && length > 0)
            {
                await using var file = new FileStream(response.FilePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                file.Position = response.RangeStart;
                var buffer = new byte[1024 * 1024];
                long remaining = length;
                while (remaining > 0)
                {
                    var want = (int)Math.Min(buffer.Length, remaining);
                    var read = await file.ReadAsync(buffer.AsMemory(0, want), token);
                    if (read <= 0) break;
                    await stream.WriteAsync(buffer.AsMemory(0, read), token);
                    remaining -= read;
                }
            }
            return;
        }

        var body = response.Body ?? Array.Empty<byte>();
        response.Headers["Content-Length"] = body.Length.ToString();
        var head = BuildHeader(response);
        await stream.WriteAsync(head, token);
        if (!response.HeadOnly && body.Length > 0) await stream.WriteAsync(body, token);
    }

    private static byte[] BuildHeader(HttpResponse response)
    {
        var sb = new StringBuilder();
        sb.Append("HTTP/1.1 ").Append(response.Status).Append(' ').Append(response.Reason).Append("\r\n");
        sb.Append("Connection: close\r\n");
        foreach (var pair in response.Headers)
        {
            sb.Append(pair.Key).Append(": ").Append(pair.Value).Append("\r\n");
        }
        sb.Append("\r\n");
        return Encoding.ASCII.GetBytes(sb.ToString());
    }

    public void Stop()
    {
        _cts.Cancel();
        try { _listener.Stop(); } catch { }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        Stop();
        _cts.Dispose();
    }
}
