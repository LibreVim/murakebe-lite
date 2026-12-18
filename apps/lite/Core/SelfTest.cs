using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using LibVLCSharp.Shared;

namespace Murakebe.Lite.Core
{
    /// <summary>
    /// Diagnostic used by the build scripts and by hand on an old machine:
    ///   MurakebeLite.exe --selftest report.txt [query] [download]
    /// It runs the same search, stream resolution and LibVLC playback as the
    /// UI (plus an optional download check), then writes a plain report and
    /// exits. It never sends telemetry and never writes the query anywhere
    /// else.
    /// </summary>
    internal static class SelfTest
    {
        public static int Run(string[] args)
        {
            var reportPath = args[1];
            var query = args.Length >= 3 && !string.IsNullOrWhiteSpace(args[2]) ? args[2] : "lofi";
            var downloadCheck = args.Length >= 4 && string.Equals(args[3], "download", StringComparison.OrdinalIgnoreCase);
            var report = new StringBuilder();
            var exitCode = 0;
            LibVLC libVlc = null;
            try
            {
                report.AppendLine("Murakebe Lite " + AppState.AppVersion + " self-test");
                report.AppendLine("UTC: " + DateTime.UtcNow.ToString("o"));
                report.AppendLine("OS: " + Environment.OSVersion.VersionString + " (" + (Environment.Is64BitProcess ? "x64" : "x86") + ")");
                report.AppendLine("CLR: " + Environment.Version);
                report.AppendLine("TLS protocols: " + System.Net.ServicePointManager.SecurityProtocol);
                Save(reportPath, report);

                try
                {
                    var arch = Environment.Is64BitProcess ? "win-x64" : "win-x86";
                    var libDirectory = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "libvlc", arch);
                    if (Directory.Exists(libDirectory) && File.Exists(Path.Combine(libDirectory, "libvlc.dll")))
                    {
                        LibVLCSharp.Shared.Core.Initialize(libDirectory);
                    }
                    else
                    {
                        LibVLCSharp.Shared.Core.Initialize();
                    }
                    libVlc = new LibVLC("--no-video-title-show", "--aout=dummy", "--vout=dummy", "--verbose=2");
                    var logs = new System.Collections.Generic.List<string>();
                    libVlc.Log += (sender, args) =>
                    {
                        try
                        {
                            if (logs.Count < 200) logs.Add(args.Level + " " + args.Module + ": " + args.Message);
                        }
                        catch
                        {
                            // Logging is best-effort.
                        }
                    };
                    AppDomain.CurrentDomain.SetData("MurakebeLite.SelfTest.Logs", logs);
                    try
                    {
                        libVlc.SetUserAgent("MurakebeLite/" + AppState.AppVersion, YouTubeService.MediaUserAgent);
                    }
                    catch
                    {
                        // Optional; the media option carries the user agent as well.
                    }
                    report.AppendLine("LibVLC: " + libVlc.Version + " (" + libVlc.Changeset + ")");
                }
                catch (Exception exception)
                {
                    report.AppendLine("LibVLC FAILED: " + exception.GetType().Name + ": " + exception.Message);
                    exitCode = 1;
                }

                using (var youtube = new YouTubeService())
                {
                    var watch = Stopwatch.StartNew();
                    System.Collections.Generic.List<SearchResultItem> results;
                    using (var searchCts = new CancellationTokenSource(30000))
                    {
                        results = youtube.SearchAsync(query, 5, searchCts.Token).GetAwaiter().GetResult();
                    }
                    watch.Stop();
                    report.AppendLine("Search: " + results.Count + " results in " + watch.ElapsedMilliseconds + " ms");
                    Save(reportPath, report);
                    if (results.Count == 0)
                    {
                        report.AppendLine("Search returned no results.");
                        exitCode = 1;
                    }
                    else
                    {
                        var first = results[0];
                        report.AppendLine("First result id: " + first.Id);
                        report.AppendLine("First result title: " + first.Title);
                        report.AppendLine("First result channel: " + first.Channel);
                        report.AppendLine("First result duration: " + first.DurationText);

                        ResolvedVideo resolved = null;
                        Exception lastError = null;
                        foreach (var candidate in results)
                        {
                            watch.Restart();
                            report.AppendLine("Resolving " + candidate.Id + " ...");
                            Save(reportPath, report);
                            try
                            {
                                using (var resolveCts = new CancellationTokenSource(15000))
                                {
                                    resolved = youtube.ResolveAsync(candidate.Id, resolveCts.Token).GetAwaiter().GetResult();
                                }
                                watch.Stop();
                                report.AppendLine("Resolve id: " + candidate.Id + " in " + watch.ElapsedMilliseconds + " ms");
                            }
                            catch (Exception exception)
                            {
                                watch.Stop();
                                lastError = exception;
                                report.AppendLine("Resolve skip " + candidate.Id + ": " + exception.GetType().Name + ": " + exception.Message);
                            }
                            Save(reportPath, report);
                            if (resolved != null) break;
                        }
                        if (resolved == null)
                        {
                            report.AppendLine("Resolve FAILED: " + (lastError != null ? lastError.Message : "no candidates"));
                            exitCode = 1;
                        }
                        else
                        {
                            report.AppendLine("Title: " + resolved.Title);
                            report.AppendLine("Channel: " + resolved.Author);
                            report.AppendLine("Duration: " + VideoFormat.Duration(resolved.Duration));
                            report.AppendLine("Stream: " + resolved.ContainerName + " " + resolved.QualityLabel + " " + VideoFormat.Size(resolved.SizeBytes));
                            report.AppendLine("Stream kind: " + (resolved.CanDownload ? "muxed MP4" : "adaptive MP4/AAC pair"));
                            Uri uri;
                            report.AppendLine("Stream URL: " + (Uri.TryCreate(resolved.StreamUrl, UriKind.Absolute, out uri) ? uri.Scheme + "://" + uri.Host + uri.AbsolutePath : "invalid"));
                            if (!string.IsNullOrEmpty(resolved.AudioStreamUrl))
                            {
                                report.AppendLine("Audio URL: " + (Uri.TryCreate(resolved.AudioStreamUrl, UriKind.Absolute, out uri) ? uri.Scheme + "://" + uri.Host + uri.AbsolutePath : "invalid"));
                            }
                            if (string.IsNullOrEmpty(resolved.StreamUrl))
                            {
                                exitCode = 1;
                            }
                            else if (libVlc != null)
                            {
                                if (!PlaybackCheck(libVlc, resolved, report)) exitCode = 1;
                            }
                            else
                            {
                                report.AppendLine("Playback FAILED: LibVLC not initialized.");
                                exitCode = 1;
                            }

                            if (downloadCheck && exitCode == 0 && !resolved.CanDownload)
                            {
                                report.AppendLine("Download skipped: adaptive-only stream cannot be saved as one file.");
                            }
                            else if (downloadCheck && exitCode == 0)
                            {
                                var temp = Path.Combine(Path.GetTempPath(), "murakebe-lite-selftest-" + Guid.NewGuid().ToString("N") + ".mp4");
                                try
                                {
                                    watch.Restart();
                                    using (var downloadCts = new CancellationTokenSource(60000))
                                    {
                                        youtube.DownloadAsync(resolved, temp, new Progress<double>(), downloadCts.Token).GetAwaiter().GetResult();
                                    }
                                    watch.Stop();
                                    var info = new FileInfo(temp);
                                    report.AppendLine("Download: " + info.Length + " bytes in " + watch.ElapsedMilliseconds + " ms");
                                    if (info.Length <= 0) exitCode = 1;
                                }
                                catch (Exception exception)
                                {
                                    report.AppendLine("Download FAILED: " + exception.GetType().Name + ": " + exception.Message);
                                    exitCode = 1;
                                }
                                finally
                                {
                                    try { if (File.Exists(temp)) File.Delete(temp); } catch { }
                                }
                            }
                        }
                    }
                }
                report.AppendLine("RESULT: " + (exitCode == 0 ? "OK" : "FAILED"));
                Save(reportPath, report);
            }
            catch (Exception exception)
            {
                exitCode = 1;
                report.AppendLine("FAILED: " + exception.GetType().FullName + ": " + exception.Message);
                report.AppendLine(exception.ToString());
            }
            finally
            {
                if (libVlc != null)
                {
                    try { libVlc.Dispose(); } catch { }
                }
            }

            try
            {
                File.WriteAllText(reportPath, report.ToString(), new UTF8Encoding(false));
            }
            catch
            {
                exitCode = 1;
            }
            return exitCode;
        }

        private static void Save(string reportPath, StringBuilder report)
        {
            try
            {
                File.WriteAllText(reportPath, report.ToString(), new UTF8Encoding(false));
            }
            catch
            {
                // The final save reports failure; intermediate saves are best-effort.
            }
        }

        private static bool PlaybackCheck(LibVLC libVlc, ResolvedVideo resolved, StringBuilder report)
        {
            Media media = null;
            MediaPlayer player = null;
            try
            {
                var options = new System.Collections.Generic.List<string>
                {
                    ":http-referrer=https://www.youtube.com/",
                    ":network-caching=1500",
                    ":http-user-agent=" + YouTubeService.MediaUserAgent,
                };
                if (!string.IsNullOrEmpty(resolved.AudioStreamUrl))
                {
                    options.Add(":input-slave=" + resolved.AudioStreamUrl);
                }
                media = new Media(libVlc, new Uri(resolved.StreamUrl), options.ToArray());
                player = new MediaPlayer(libVlc);
                player.Volume = 0;
                var watch = Stopwatch.StartNew();
                if (!player.Play(media))
                {
                    report.AppendLine("Playback FAILED: Play() returned false.");
                    return false;
                }
                var sawPlaying = false;
                long bestTime = 0;
                VLCState lastState = VLCState.NothingSpecial;
                while (watch.ElapsedMilliseconds < 12000)
                {
                    Thread.Sleep(200);
                    lastState = player.State;
                    if (lastState == VLCState.Error) break;
                    var time = player.Time;
                    if (time > bestTime) bestTime = time;
                    if (lastState == VLCState.Playing && time > 500)
                    {
                        sawPlaying = true;
                        break;
                    }
                }
                watch.Stop();
                report.AppendLine("Playback: " + (sawPlaying ? "OK" : "FAILED")
                    + " state=" + lastState
                    + " timeMs=" + bestTime
                    + " lengthMs=" + player.Length
                    + " after=" + watch.ElapsedMilliseconds + " ms");
                if (!sawPlaying)
                {
                    var logs = AppDomain.CurrentDomain.GetData("MurakebeLite.SelfTest.Logs") as System.Collections.Generic.List<string>;
                    if (logs != null)
                    {
                        var start = Math.Max(0, logs.Count - 24);
                        for (var index = start; index < logs.Count; index++)
                        {
                            report.AppendLine("  log: " + logs[index]);
                        }
                    }
                }
                return sawPlaying;
            }
            catch (Exception exception)
            {
                report.AppendLine("Playback FAILED: " + exception.GetType().Name + ": " + exception.Message);
                return false;
            }
            finally
            {
                try { if (player != null) { player.Stop(); player.Dispose(); } } catch { }
                try { if (media != null) media.Dispose(); } catch { }
            }
        }
    }
}
