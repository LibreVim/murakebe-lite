using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Murakebe.Lite.Core
{
    /// <summary>
    /// One anonymous ping per install per UTC day: a random install id,
    /// platform, version and interface language. Nothing about what the user
    /// searched for, watched or downloaded is ever part of the payload.
    /// The ping can be switched off in Settings.
    /// </summary>
    public static class Telemetry
    {
        private const string Endpoint = "https://murakebe-telemetry.murakebe.workers.dev/v1/ping";
        private const string Platform = "windows-lite";
        private static int _started;

        public static void PingIfDue(AppState state)
        {
            if (state == null || !state.TelemetryEnabled) return;
            var today = DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            if (string.Equals(state.LastPingDayUtc, today, StringComparison.Ordinal)) return;
            if (Interlocked.Exchange(ref _started, 1) == 1) return;

            Task.Run(() =>
            {
                try
                {
                    if (!state.TelemetryEnabled) return;
                    var payload = BuildPayload(state, today);
                    if (payload == null) return;
                    if (Send(payload)) state.MarkTelemetryPinged(today);
                }
                catch
                {
                    // Telemetry is silent by design; the next launch may retry.
                }
            });
        }

        public static string PayloadPreview(AppState state)
        {
            return BuildPayload(state, DateTime.UtcNow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
        }

        private static string BuildPayload(AppState state, string day)
        {
            var install = state.InstallId ?? "";
            if (install.Length < 16) return null;
            return "{"
                + "\"install\":\"" + Escape(install) + "\","
                + "\"platform\":\"" + Platform + "\","
                + "\"version\":\"" + AppState.AppVersion + "\","
                + "\"locale\":\"" + (Loc.IsTurkish ? "tr" : "en") + "\""
                + "}";
        }

        private static string Escape(string value)
        {
            return (value ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"");
        }

        private static bool Send(string json)
        {
            try
            {
                var request = (HttpWebRequest)WebRequest.Create(Endpoint);
                request.Method = "POST";
                request.ContentType = "application/json; charset=utf-8";
                request.Accept = "application/json";
                request.UserAgent = "MurakebeLite/" + AppState.AppVersion;
                request.Timeout = 4000;
                request.ReadWriteTimeout = 4000;
                request.AllowAutoRedirect = false;
                request.ServicePoint.Expect100Continue = false;
                var bytes = Encoding.UTF8.GetBytes(json);
                request.ContentLength = bytes.Length;
                using (var stream = request.GetRequestStream())
                {
                    stream.Write(bytes, 0, bytes.Length);
                }
                using (var response = (HttpWebResponse)request.GetResponse())
                {
                    return (int)response.StatusCode >= 200 && (int)response.StatusCode < 300;
                }
            }
            catch
            {
                return false;
            }
        }
    }
}
