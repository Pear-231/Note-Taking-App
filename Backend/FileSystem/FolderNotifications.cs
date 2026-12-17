using Microsoft.AspNetCore.SignalR;
using System.Threading.Channels;

namespace Backend.FileSystem
{
    public class FolderHub : Hub { }

    public class FolderNotifications(ActiveFolder folder, IHubContext<FolderHub> hub) : BackgroundService
    {
        private readonly Channel<string> _changes = Channel.CreateUnbounded<string>();

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            folder.Changed += Queue;
            try
            {
                while (await _changes.Reader.WaitToReadAsync(stoppingToken))
                {
                    await Task.Delay(300, stoppingToken);
                    var parents = new HashSet<string>();
                    while (_changes.Reader.TryRead(out var parent))
                        parents.Add(parent);

                    var current = folder.Current;
                    await hub.Clients.All.SendAsync("FolderChanged", current,
                        parents.Contains("*") ? null : parents, stoppingToken);

                    if (current?.IsUnavailable == true)
                    {
                        await Task.Delay(1000, stoppingToken);
                        Queue("*");
                    }
                }
            }
            finally
            {
                folder.Changed -= Queue;
            }
        }

        private void Queue(string parent) => _changes.Writer.TryWrite(parent);
    }
}
