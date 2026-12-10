using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace PortableMapViewer;

internal sealed class DownloadRequest
{
    public string Type { get; set; } = "map";
    public string? Preset { get; set; }
    public string[]? Sheets { get; set; }
}

internal static class ActivityLog
{
    private static readonly object Gate = new();

    public static void Write(string area, string message)
    {
        try
        {
            var directory = AppEnv.P("UserData/Logs");
            Directory.CreateDirectory(directory);
            var line = $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} [{area}] {message}{Environment.NewLine}";
            lock (Gate) File.AppendAllText(Path.Combine(directory, "activity.log"), line);
        }
        catch
        {
            // Logging must never break a download.
        }
    }
}

internal sealed class Job
{
    public string Id { get; } = Guid.NewGuid().ToString("N")[..10];
    public string Title { get; set; } = "";
    public string Type { get; set; } = "";
    public string State { get; set; } = "queued";
    public double Progress { get; set; }
    public string Message { get; set; } = "";
    public long BytesDone { get; set; }
    public long BytesTotal { get; set; }
    public string? Error { get; set; }
    public string? Output { get; set; }
    public DateTime CreatedAt { get; } = DateTime.UtcNow;
    public DateTime? FinishedAt { get; set; }
    public CancellationTokenSource Cts { get; } = new();
    private readonly object _lock = new();

    public void SetProgress(double value, string? message = null)
    {
        lock (_lock)
        {
            Progress = Math.Clamp(value, 0, 100);
            if (message != null) Message = message;
        }
    }

    public void SetBytes(long done, long total)
    {
        lock (_lock)
        {
            BytesDone = done;
            BytesTotal = total;
        }
    }

    public object ToDto()
    {
        lock (_lock)
        {
            return new
            {
                id = Id,
                title = Title,
                type = Type,
                state = State,
                progress = Math.Round(Progress, 1),
                message = Message,
                bytesDone = BytesDone,
                bytesTotal = BytesTotal,
                error = Error,
                output = Output,
                createdAt = CreatedAt.ToString("o"),
                finishedAt = FinishedAt?.ToString("o")
            };
        }
    }
}

internal sealed class JobManager
{
    private readonly string _root;
    private readonly CatalogService _catalog;
    private readonly GridPinManager _gridpin;
    private readonly MapCatalog _maps;
    private readonly ConcurrentDictionary<string, Job> _jobs = new();
    private readonly object _activeLock = new();
    private Job? _active;
    private static readonly HttpClient Http = CreateHttp();

    public JobManager(string root, CatalogService catalog, GridPinManager gridpin, MapCatalog maps)
    {
        _root = root;
        _catalog = catalog;
        _gridpin = gridpin;
        _maps = maps;
    }

    private static HttpClient CreateHttp()
    {
        var client = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
        // Some CDN edges reset HTTP/2 streams on very large transfers. The
        // launcher's own downloads use HTTP/1.1 for the same reason as the
        // bundled pmtiles extractor.
        client.DefaultRequestVersion = HttpVersion.Version11;
        client.DefaultVersionPolicy = HttpVersionPolicy.RequestVersionOrLower;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("PortableMapViewer/1.0");
        return client;
    }

    public IEnumerable<object> List() => _jobs.Values.OrderByDescending(j => j.CreatedAt).Select(j => j.ToDto());

    public object? Get(string id) => _jobs.TryGetValue(id, out var job) ? job.ToDto() : null;

    public bool Cancel(string id)
    {
        if (!_jobs.TryGetValue(id, out var job)) return false;
        try { job.Cts.Cancel(); } catch { }
        return true;
    }

    public Job Start(DownloadRequest request)
    {
        lock (_activeLock)
        {
            if (_active != null && (_active.State == "queued" || _active.State == "running"))
            {
                throw new InvalidOperationException("Another download is already running. Wait for it to finish or cancel it.");
            }

            var job = new Job
            {
                Title = request.Type switch
                {
                    "map" => CatalogService.GetPreset(request.Preset ?? "world-z13")?.Title ?? "Map download",
                    "search" => "Search data download",
                    "repeaters" => "Amateur repeater refresh",
                    _ => "Download"
                },
                Type = request.Type,
                State = "queued",
                Message = "Queued"
            };
            _jobs[job.Id] = job;
            _active = job;
            _ = Task.Run(() => RunAsync(job, request));
            return job;
        }
    }

    private async Task RunAsync(Job job, DownloadRequest request)
    {
        job.State = "running";
        job.SetProgress(0, "Starting…");
        ActivityLog.Write("download", $"{request.Type} started: {job.Title} ({job.Id})");
        try
        {
            switch (request.Type)
            {
                case "map":
                    await RunMapAsync(job, request);
                    break;
                case "search":
                    await RunSearchAsync(job, request);
                    break;
                case "repeaters":
                    await RunRepeatersAsync(job);
                    break;
                default:
                    throw new InvalidOperationException("Unknown download type.");
            }

            if (job.Cts.IsCancellationRequested)
            {
                job.State = "cancelled";
                job.Message = "Cancelled.";
            }
            else
            {
                job.State = "completed";
                job.SetProgress(100, "Complete.");
                ActivityLog.Write("download", $"{request.Type} completed: {job.Title} ({job.Id})");
            }
        }
        catch (OperationCanceledException)
        {
            job.State = "cancelled";
            job.Message = "Cancelled.";
            ActivityLog.Write("download", $"{request.Type} cancelled: {job.Title} ({job.Id})");
        }
        catch (Exception ex)
        {
            job.State = "failed";
            job.Error = ex.Message;
            job.Message = ex.Message;
            ActivityLog.Write("download", $"{request.Type} failed: {job.Title} ({job.Id}) — {ex.Message}");
        }
        finally
        {
            job.FinishedAt = DateTime.UtcNow;
            lock (_activeLock) _active = null;
        }
    }

    private async Task RunMapAsync(Job job, DownloadRequest request)
    {
        var presetId = request.Preset ?? "world-z13";
        var preset = CatalogService.GetPreset(presetId)
            ?? throw new InvalidOperationException("That map preset is not valid.");
        var parts = preset.Parts;

        var build = await _catalog.GetLatestBuildAsync();
        var destination = Path.Combine(_root, "Maps", preset.Output);
        var required = (long)((File.Exists(destination) ? preset.ApproxReplaceGiB : preset.ApproxRequiredGiB) * CatalogService.Gib);
        var free = CatalogService.GetFreeBytes(_root);
        if (free > 0 && free < required)
        {
            throw new InvalidOperationException(
                $"Not enough free space. Need about {FormatBytes(required)} including staging and reserve; " +
                $"only {FormatBytes(free)} is free.");
        }

        var exe = Path.Combine(_root, "Tools", "pmtiles.exe");
        if (!File.Exists(exe)) throw new InvalidOperationException("Tools/pmtiles.exe is missing.");

        var staging = Path.Combine(_root, "Downloads", "_staging_" + job.Id);
        Directory.CreateDirectory(staging);
        var merge = preset.Merge;
        string finalTemp;

        try
        {
            if (presetId == "world-z15" && !merge)
            {
                job.SetProgress(4, "Downloading the complete world archive…");
                finalTemp = Path.Combine(staging, "world-z15.pmtiles");
                await DownloadToFileAsync(job, build.Url, finalTemp, 4, 84, preset.Title);
            }
            else
            {
                var temps = new List<string>();
                for (int i = 0; i < parts.Length; i++)
                {
                    var part = parts[i];
                    var temp = Path.Combine(staging, $"part-{i}.pmtiles");
                    var start = 4 + (80.0 * i / parts.Length);
                    var end = 4 + (80.0 * (i + 1) / parts.Length);
                    job.SetProgress(start, $"Extracting {part.Bbox} (z{part.MinZoom}–{part.MaxZoom})…");
                    await RunExtractAsync(job, exe, build.Url, part, temp, start, end);
                    temps.Add(temp);
                }

                if (merge)
                {
                    job.SetProgress(85, "Merging regional and world archives…");
                    finalTemp = Path.Combine(staging, "merged.pmtiles");
                    await RunMergeAsync(job, exe, temps, finalTemp);
                    foreach (var temp in temps)
                    {
                        try { File.Delete(temp); } catch { }
                    }
                }
                else
                {
                    finalTemp = temps[0];
                }
            }

            job.SetProgress(90, "Verifying archive…");
            await RunVerifyAsync(job, exe, finalTemp);

            var outputName = preset.Output;

            job.SetProgress(97, "Installing into Maps…");
            InstallFile(finalTemp, Path.Combine(_root, "Maps", outputName), job);
            job.Output = "Maps/" + outputName;
            job.SetProgress(100, "Map installed: " + outputName);
        }
        finally
        {
            try { Directory.Delete(staging, true); } catch { }
        }
    }

    private async Task RunSearchAsync(Job job, DownloadRequest request)
    {
        var ids = request.Sheets ?? Array.Empty<string>();
        if (ids.Length == 0) throw new InvalidOperationException("Choose at least one search dataset.");
        var available = await _catalog.GetSheetsAsync();
        var selected = ids.Select(id => available.FirstOrDefault(s => s.Id == id)).Where(s => s != null).Cast<GridPinSheet>().ToArray();
        if (selected.Length == 0) throw new InvalidOperationException("None of those search datasets are recognised.");

        var free = CatalogService.GetFreeBytes(_root);
        var required = (long)(selected.Sum(s => s.Size) * 1.15) + 1024L * 1024 * 1024;
        if (free > 0 && free < required)
        {
            throw new InvalidOperationException($"Not enough free space for the search pack. Need about {FormatBytes(required)}; only {FormatBytes(free)} is free.");
        }

        var checksums = await _catalog.GetGridPinChecksumsAsync();
        var checksumMap = ParseChecksums(checksums);

        for (int i = 0; i < selected.Length; i++)
        {
            var sheet = selected[i];
            var start = 2 + (90.0 * i / selected.Length);
            var end = 2 + (90.0 * (i + 1) / selected.Length);
            var part = Path.Combine(_root, "Downloads", sheet.File + ".part");
            job.SetProgress(start, "Downloading " + sheet.Title + "…");
            await DownloadToFileAsync(job, sheet.Url, part, start, end - 5, sheet.Title);

            job.SetProgress(end - 4, "Verifying " + sheet.Title + "…");
            if (sheet.Size > 0 && new FileInfo(part).Length != sheet.Size)
            {
                try { File.Delete(part); } catch { }
                throw new InvalidOperationException($"{sheet.File} did not download to the expected size. The partial file was removed.");
            }
            if (!checksumMap.TryGetValue(sheet.File, out var expected))
            {
                try { File.Delete(part); } catch { }
                throw new InvalidOperationException($"No SHA-256 checksum was published for {sheet.File}; refusing to install it.");
            }
            var actual = await ComputeSha256Async(job, part, end - 4, end);
            if (!actual.Equals(expected, StringComparison.OrdinalIgnoreCase))
            {
                try { File.Delete(part); } catch { }
                throw new InvalidOperationException($"{sheet.File} failed its SHA-256 check. The bad partial file was removed and the existing dataset was left untouched.");
            }

            var folder = sheet.Category switch
            {
                "address" => Path.Combine(_root, "Search", "Addresses"),
                "places" => Path.Combine(_root, "Search", "Places"),
                _ => Path.Combine(_root, "Search")
            };
            Directory.CreateDirectory(folder);
            InstallFile(part, Path.Combine(folder, sheet.File), job);
        }

        job.SetProgress(96, "Restarting offline search…");
        await _gridpin.RestartAsync();
        job.SetProgress(100, "Search data installed.");
    }

    private async Task RunRepeatersAsync(Job job)
    {
        var script = Path.Combine(_root, "Tools", "Refresh-Repeaters.ps1");
        if (!File.Exists(script)) throw new InvalidOperationException("Tools/Refresh-Repeaters.ps1 is missing.");
        var output = Path.Combine(_root, "Search", "Repeaters", "repeaters.json");

        var psi = new ProcessStartInfo("powershell.exe")
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            WorkingDirectory = _root
        };
        psi.ArgumentList.Add("-NoProfile");
        psi.ArgumentList.Add("-ExecutionPolicy");
        psi.ArgumentList.Add("Bypass");
        psi.ArgumentList.Add("-File");
        psi.ArgumentList.Add(script);
        psi.ArgumentList.Add("-OutputPath");
        psi.ArgumentList.Add(output);

        using var process = new Process { StartInfo = psi };
        process.OutputDataReceived += (_, e) => { if (e.Data != null) job.SetProgress(job.Progress, e.Data); };
        process.ErrorDataReceived += (_, e) => { if (e.Data != null) job.SetProgress(job.Progress, e.Data); };
        process.Start();
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        try
        {
            await process.WaitForExitAsync(job.Cts.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(true); } catch { }
            throw;
        }
        if (process.ExitCode != 0) throw new InvalidOperationException("The repeater refresh failed. The previous snapshot was left in place.");
        job.SetProgress(100, "Repeater snapshot refreshed.");
    }

    private async Task RunExtractAsync(Job job, string exe, string inputUrl, MapPart part, string output, double startPct, double endPct)
    {
        const int maxAttempts = 3;
        Exception? lastFailure = null;
        for (var attempt = 1; attempt <= maxAttempts; attempt += 1)
        {
            ActivityLog.Write("download", $"extract z{part.MinZoom}–{part.MaxZoom} attempt {attempt}/{maxAttempts} over HTTP/1.1");
            try
            {
                await RunExtractOnceAsync(job, exe, inputUrl, part, output, startPct, endPct);
                if (attempt > 1)
                {
                    ActivityLog.Write("download", $"extract z{part.MinZoom}–{part.MaxZoom} recovered on attempt {attempt}");
                }
                return;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (InvalidOperationException ex) when (IsTransientExtractFailure(ex.Message))
            {
                lastFailure = ex;
                ActivityLog.Write("download", $"extract z{part.MinZoom}–{part.MaxZoom} attempt {attempt} failed: {Shorten(ex.Message)}");
                if (attempt >= maxAttempts) break;
                TryDelete(output);
                var seconds = 5 * (int)Math.Pow(2, attempt);
                job.SetProgress(job.Progress, $"The map server closed the connection. Retrying in {seconds} seconds (attempt {attempt + 1} of {maxAttempts})…");
                await Task.Delay(TimeSpan.FromSeconds(seconds), job.Cts.Token);
            }
            catch (InvalidOperationException ex)
            {
                TryDelete(output);
                throw new InvalidOperationException(
                    "The map segment download failed. The partial segment was removed and existing maps were not changed. " +
                    Shorten(ex.Message), ex);
            }
        }

        TryDelete(output);
        var detail = lastFailure == null ? "" : " Last error: " + Shorten(lastFailure.Message);
        throw new InvalidOperationException(
            "The map server closed the connection during the download. The partial segment was removed and existing maps were not changed. " +
            $"The download stopped after {maxAttempts} attempts. Check your internet connection, then press Download selected to try again.{detail}");
    }

    private async Task RunExtractOnceAsync(Job job, string exe, string inputUrl, MapPart part, string output, double startPct, double endPct)
    {
        var psi = new ProcessStartInfo(exe)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            WorkingDirectory = _root
        };
        // Cloudflare can reset HTTP/2 streams during a long extract. HTTP/1.1
        // is a little slower but does not hit the stream PROTOCOL_ERROR.
        psi.Environment["GODEBUG"] = "http2client=0";
        psi.ArgumentList.Add("extract");
        psi.ArgumentList.Add(inputUrl);
        psi.ArgumentList.Add(output);
        psi.ArgumentList.Add("--bbox=" + part.Bbox);
        psi.ArgumentList.Add("--minzoom=" + part.MinZoom);
        psi.ArgumentList.Add("--maxzoom=" + part.MaxZoom);
        psi.ArgumentList.Add("--download-threads=6");

        using var process = new Process { StartInfo = psi };
        process.Start();
        var log = new StringBuilder();
        var reader = new ProgressReader(job, startPct, endPct, log);
        var t1 = reader.ReadAsync(process.StandardOutput);
        var t2 = reader.ReadAsync(process.StandardError);
        try
        {
            await process.WaitForExitAsync(job.Cts.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(true); } catch { }
            throw;
        }
        await Task.WhenAll(t1, t2);
        if (process.ExitCode != 0)
        {
            throw new InvalidOperationException(reader.LastLine());
        }
    }

    private static bool IsTransientExtractFailure(string message) => IsTransientNetworkMessage(message);

    private static bool IsTransientNetworkFailure(Exception exception, Job job)
    {
        if (exception is OperationCanceledException) return !job.Cts.IsCancellationRequested;
        if (exception is HttpRequestException || exception is IOException || exception is System.Net.Sockets.SocketException)
        {
            return true;
        }
        return IsTransientNetworkMessage(exception.Message);
    }

    private static bool IsTransientNetworkMessage(string message)
    {
        var text = message.ToLowerInvariant();
        return text.Contains("protocol_error")
            || text.Contains("stream error")
            || text.Contains("connection reset")
            || text.Contains("unexpected eof")
            || text.Contains("timeout")
            || text.Contains("timed out")
            || text.Contains("temporarily")
            || text.Contains("connection refused")
            || text.Contains("no such host")
            || text.Contains("network is unreachable")
            || text.Contains("tls handshake")
            || text.Contains("http 408")
            || text.Contains("http 429")
            || text.Contains("http 500")
            || text.Contains("http 502")
            || text.Contains("http 503")
            || text.Contains("http 504");
    }

    private static string Shorten(string message)
    {
        var line = message.Replace("\r", " ").Replace("\n", " ").Trim();
        return line.Length <= 240 ? line : line[..237] + "…";
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch { }
    }

    private async Task RunMergeAsync(Job job, string exe, List<string> inputs, string output)
    {
        var psi = new ProcessStartInfo(exe)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            WorkingDirectory = _root
        };
        psi.ArgumentList.Add("merge");
        foreach (var input in inputs) psi.ArgumentList.Add(input);
        psi.ArgumentList.Add(output);

        using var process = new Process { StartInfo = psi };
        process.Start();
        var log = new StringBuilder();
        var reader = new ProgressReader(job, 85, 89, log);
        var t1 = reader.ReadAsync(process.StandardOutput);
        var t2 = reader.ReadAsync(process.StandardError);
        try
        {
            await process.WaitForExitAsync(job.Cts.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(true); } catch { }
            throw;
        }
        await Task.WhenAll(t1, t2);
        if (process.ExitCode != 0) throw new InvalidOperationException("pmtiles merge failed: " + reader.LastLine());
        job.SetProgress(89, "Merge complete.");
    }

    private async Task RunVerifyAsync(Job job, string exe, string file)
    {
        var psi = new ProcessStartInfo(exe)
        {
            UseShellExecute = false,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            WorkingDirectory = _root
        };
        psi.ArgumentList.Add("verify");
        psi.ArgumentList.Add(file);

        using var process = new Process { StartInfo = psi };
        process.Start();
        var log = new StringBuilder();
        var t1 = ReadLinesAsync(process.StandardOutput, log);
        var t2 = ReadLinesAsync(process.StandardError, log);
        try
        {
            await process.WaitForExitAsync(job.Cts.Token);
        }
        catch (OperationCanceledException)
        {
            try { process.Kill(true); } catch { }
            throw;
        }
        await Task.WhenAll(t1, t2);
        if (process.ExitCode != 0)
        {
            var last = log.ToString().Split('\n', StringSplitOptions.RemoveEmptyEntries).LastOrDefault() ?? "";
            throw new InvalidOperationException("The archive failed verification: " + last.Trim());
        }
        if (PmtilesReader.TryRead(file) == null) throw new InvalidOperationException("The archive header is not readable after verification.");
        job.SetProgress(96, "Archive verified.");
    }

    private async Task DownloadToFileAsync(Job job, string url, string path, double startPct, double endPct, string label)
    {
        const int maxAttempts = 3;
        Exception? lastFailure = null;
        for (var attempt = 1; attempt <= maxAttempts; attempt += 1)
        {
            ActivityLog.Write("download", $"{label} attempt {attempt}/{maxAttempts}");
            try
            {
                await DownloadToFileOnceAsync(job, url, path, startPct, endPct);
                if (attempt > 1)
                {
                    ActivityLog.Write("download", $"{label} recovered on attempt {attempt}");
                }
                return;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex) when (IsTransientNetworkFailure(ex, job))
            {
                lastFailure = ex;
                ActivityLog.Write("download", $"{label} attempt {attempt} failed: {Shorten(ex.Message)}");
                if (attempt >= maxAttempts) break;
                var seconds = 5 * (int)Math.Pow(2, attempt - 1);
                job.SetProgress(job.Progress, $"The download server closed the connection. Retrying in {seconds} seconds (attempt {attempt + 1} of {maxAttempts})…");
                await Task.Delay(TimeSpan.FromSeconds(seconds), job.Cts.Token);
            }
        }

        var kept = File.Exists(path) ? " The partial file was kept; press Download selected to resume." : "";
        var detail = lastFailure == null ? "" : " Last error: " + Shorten(lastFailure.Message);
        throw new InvalidOperationException(
            $"The download server closed the connection during {label}. Existing data was not changed.{kept}" +
            $" The download stopped after {maxAttempts} attempts. Check your internet connection, then try again.{detail}");
    }

    private async Task DownloadToFileOnceAsync(Job job, string url, string path, double startPct, double endPct)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        long existing = File.Exists(path) ? new FileInfo(path).Length : 0;
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (existing > 0) request.Headers.Range = new RangeHeaderValue(existing, null);
        using var response = await Http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, job.Cts.Token);

        bool append = existing > 0 && response.StatusCode == HttpStatusCode.PartialContent;
        if (!append) existing = 0;
        if (response.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable)
        {
            TryDelete(path);
            throw new IOException("The partial download was out of date; restarting from the beginning.");
        }
        if (response.StatusCode != HttpStatusCode.OK && response.StatusCode != HttpStatusCode.PartialContent)
        {
            throw new InvalidOperationException("Download failed with HTTP " + (int)response.StatusCode + ".");
        }

        var total = (response.Content.Headers.ContentLength ?? 0) + existing;
        job.SetBytes(existing, total);
        await using var source = await response.Content.ReadAsStreamAsync(job.Cts.Token);
        await using var target = new FileStream(path, append ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.Read);
        var buffer = new byte[1024 * 1024];
        long done = existing;
        var lastReport = DateTime.UtcNow;
        while (true)
        {
            var read = await source.ReadAsync(buffer, job.Cts.Token);
            if (read <= 0) break;
            await target.WriteAsync(buffer.AsMemory(0, read), job.Cts.Token);
            done += read;
            if ((DateTime.UtcNow - lastReport).TotalMilliseconds >= 250)
            {
                lastReport = DateTime.UtcNow;
                job.SetBytes(done, total);
                var fraction = total > 0 ? (double)done / total : 0;
                job.SetProgress(startPct + (endPct - startPct) * fraction, $"Downloading… {FormatBytes(done)} / {FormatBytes(total)}");
            }
        }
        await target.FlushAsync(job.Cts.Token);
        job.SetBytes(done, total);
        job.SetProgress(endPct > startPct ? endPct : job.Progress, "Download complete.");
    }

    private async Task<string> ComputeSha256Async(Job job, string path, double startPct, double endPct)
    {
        using var sha = SHA256.Create();
        await using var stream = File.OpenRead(path);
        var buffer = new byte[1024 * 1024];
        long total = stream.Length;
        long done = 0;
        while (true)
        {
            var read = await stream.ReadAsync(buffer, job.Cts.Token);
            if (read <= 0) break;
            sha.TransformBlock(buffer, 0, read, null, 0);
            done += read;
            if (total > 0)
            {
                job.SetProgress(startPct + (endPct - startPct) * ((double)done / total), $"Checking SHA-256… {FormatBytes(done)} / {FormatBytes(total)}");
            }
        }
        sha.TransformFinalBlock(Array.Empty<byte>(), 0, 0);
        return Convert.ToHexString(sha.Hash ?? Array.Empty<byte>()).ToLowerInvariant();
    }

    private void InstallFile(string temp, string destination, Job job)
    {
        var dir = Path.GetDirectoryName(destination)!;
        Directory.CreateDirectory(dir);
        string? backup = null;
        try
        {
            if (File.Exists(destination))
            {
                backup = destination + ".bak-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss");
                File.Move(destination, backup);
            }
            File.Move(temp, destination);
            job.Output = destination;
            job.SetProgress(job.Progress, "Installed " + Path.GetFileName(destination));
        }
        catch
        {
            if (backup != null && File.Exists(backup) && !File.Exists(destination))
            {
                try { File.Move(backup, destination); } catch { }
            }
            throw;
        }
    }

    private static Dictionary<string, string> ParseChecksums(string text)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in text.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = line.Trim().Split(new[] { ' ', '\t' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length >= 2)
            {
                var name = parts[^1].TrimStart('*');
                result[name] = parts[0];
            }
        }
        return result;
    }

    private static async Task ReadLinesAsync(StreamReader reader, StringBuilder log)
    {
        string? line;
        while ((line = await reader.ReadLineAsync()) != null)
        {
            log.AppendLine(line);
            if (log.Length > 20000) log.Remove(0, log.Length - 20000);
        }
    }

    public static string FormatBytes(long bytes)
    {
        if (bytes <= 0) return "0 B";
        string[] units = { "B", "KB", "MB", "GB", "TB" };
        double value = bytes;
        int unit = 0;
        while (value >= 1024 && unit < units.Length - 1) { value /= 1024; unit++; }
        return value.ToString(value >= 100 ? "0" : "0.0", CultureInfo.InvariantCulture) + " " + units[unit];
    }

    private sealed class ProgressReader
    {
        private readonly Job _job;
        private readonly double _start;
        private readonly double _end;
        private readonly StringBuilder _log;
        private readonly object _lock = new();
        private string _last = "";

        public ProgressReader(Job job, double start, double end, StringBuilder log)
        {
            _job = job;
            _start = start;
            _end = end;
            _log = log;
        }

        public string LastLine()
        {
            lock (_lock) return _last;
        }

        public async Task ReadAsync(StreamReader reader)
        {
            var buffer = new char[4096];
            var pending = new StringBuilder();
            while (true)
            {
                int read;
                try { read = await reader.ReadAsync(buffer, 0, buffer.Length); }
                catch { break; }
                if (read <= 0) break;
                pending.Append(buffer, 0, read);
                var text = pending.ToString();
                var lines = text.Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
                if (!text.EndsWith('\r') && !text.EndsWith('\n'))
                {
                    pending.Clear();
                    if (lines.Length > 0) pending.Append(lines[^1]);
                    lines = lines.Take(Math.Max(0, lines.Length - 1)).ToArray();
                }
                else
                {
                    pending.Clear();
                }

                foreach (var line in lines)
                {
                    var trimmed = line.Trim();
                    if (trimmed.Length == 0) continue;
                    lock (_lock)
                    {
                        _last = trimmed;
                        _log.AppendLine(trimmed);
                        if (_log.Length > 20000) _log.Remove(0, _log.Length - 20000);
                    }

                    var match = Regex.Match(trimmed, @"(\d{1,3})%");
                    if (match.Success && int.TryParse(match.Groups[1].Value, out var pct))
                    {
                        _job.SetProgress(_start + (_end - _start) * (pct / 100.0), trimmed);
                    }
                    else
                    {
                        _job.SetProgress(_job.Progress, trimmed);
                    }
                }
            }
        }
    }
}
