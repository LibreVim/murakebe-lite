using System;
using System.Net;
using System.Threading;
using System.Windows.Forms;
using Murakebe.Lite.Core;
using Murakebe.Lite.UI;

namespace Murakebe.Lite
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            // Windows 7 ships with TLS 1.0 enabled by default. YouTube and the
            // telemetry worker require TLS 1.2, which .NET 4.8 supports once
            // asked for explicitly. Must run before any HTTPS request.
            try
            {
                ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                ServicePointManager.Expect100Continue = false;
            }
            catch
            {
                // Older runtime without Tls12; requests will report a network error.
            }

            if (args != null && args.Length >= 2 && string.Equals(args[0], "--selftest", StringComparison.OrdinalIgnoreCase))
            {
                return SelfTest.Run(args);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (sender, eventArgs) =>
            {
                MessageBox.Show(
                    Loc.T("errorGeneric") + Environment.NewLine + eventArgs.Exception.Message,
                    Loc.T("appTitle"),
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
            };
            AppDomain.CurrentDomain.UnhandledException += (sender, eventArgs) =>
            {
                var exception = eventArgs.ExceptionObject as Exception;
                try
                {
                    var log = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "murakebe-lite-crash.log");
                    System.IO.File.AppendAllText(
                        log,
                        DateTime.UtcNow.ToString("o") + " " + (exception != null ? exception.ToString() : "unknown") + Environment.NewLine);
                }
                catch
                {
                    // Nothing else to do while the process is going down.
                }
            };

            try
            {
                var state = AppState.Load();
                Loc.SetLanguage(state.Language);
                using (var form = new MainForm(state))
                {
                    Application.Run(form);
                }
                return 0;
            }
            catch (Exception exception)
            {
                MessageBox.Show(
                    Loc.T("errorGeneric") + Environment.NewLine + exception.Message,
                    Loc.T("appTitle"),
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                return 1;
            }
        }
    }
}
