#if NOTES_RELEASE
using Backend.FileSystem;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;

namespace Backend.Services
{
    internal static class NotesTray
    {
        internal const int Port = 5202;
        private static readonly string Address = $"http://127.0.0.1:{Port}/";

        internal static void Run(WebApplication app, EventWaitHandle reopen, bool openBrowser)
        {
            try
            {
                app.Start();
            }
            catch (Exception error)
            {
                MessageBox.Show($"Could not start Notes at {Address}\n{error.Message}", "Notes", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            var thread = new Thread(() =>
            {
                Application.EnableVisualStyles();
                using var icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
                using var menu = new ContextMenuStrip();
                menu.Items.Add("Open Notes", null, (_, _) => Open());
                menu.Items.Add("Exit Notes", null, (_, _) => Application.ExitThread());
                using var tray = new NotifyIcon { Icon = icon, Text = "Notes", ContextMenuStrip = menu, Visible = true };
                tray.DoubleClick += (_, _) => Open();
                using var timer = new System.Windows.Forms.Timer { Interval = 300 };
                timer.Tick += (_, _) =>
                {
                    if (app.Lifetime.ApplicationStopping.IsCancellationRequested)
                        Application.ExitThread();
                    else if (reopen.WaitOne(0))
                        Open();
                };
                timer.Start();
                if (openBrowser)
                    Open();
                Application.Run();
            });
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
            thread.Join();
            app.StopAsync().GetAwaiter().GetResult();
            app.DisposeAsync().AsTask().GetAwaiter().GetResult();
        }

        internal static void RunBackup(string[] args, bool first)
        {
            string message;
            try
            {
                if (!first)
                    throw new InvalidOperationException("Save your work and exit Notes before copying files.");
                if (args.Length != 3)
                    throw new ArgumentException("Supply the source folder and a new destination folder.");
                if (args[0] == "--backup")
                    NotesBackup.Create(args[1], args[2]);
                else
                    NotesBackup.Restore(args[1], args[2]);
                message = $"Verified the copy in {args[2]}.";
            }
            catch (Exception error)
            {
                Environment.ExitCode = 1;
                message = error.Message;
            }
            MessageBox.Show(message, "Notes", MessageBoxButtons.OK,
                Environment.ExitCode == 0 ? MessageBoxIcon.Information : MessageBoxIcon.Error);
        }

        private static void Open()
        {
            try
            {
                Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true });
            }
            catch (System.ComponentModel.Win32Exception)
            {
                MessageBox.Show($"Open {Address} in your browser.", "Notes");
            }
        }
    }
}
#endif
