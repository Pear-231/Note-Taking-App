using Microsoft.AspNetCore.SignalR;
using System.Threading.Channels;

namespace Backend.FileSystem
{
    public class FolderHub : Hub { }

    public class FolderNotifications(ActiveFolder folder, IHubContext<FolderHub> hub) : BackgroundService
    {
        private readonly Channel<(string? Parent, FileChange? File)> _changes = Channel.CreateUnbounded<(string?, FileChange?)>();

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            folder.Changed += Queue;
            try
            {
                while (await _changes.Reader.WaitToReadAsync(stoppingToken))
                {
                    await Task.Delay(300, stoppingToken);
                    var parents = new HashSet<string>();
                    var changes = new List<FileChange>();
                    while (_changes.Reader.TryRead(out var change))
                    {
                        if (change.Parent != null)
                            parents.Add(change.Parent);
                        if (change.File != null)
                            changes.Add(change.File);
                    }

                    var current = folder.Current;
                    await hub.Clients.All.SendAsync("FolderChanged", current,
                        parents.Contains("*") ? null : parents, changes.Where(change => change.RootId == current?.Id).ToArray(), stoppingToken);

                    if (current?.IsUnavailable == true)
                    {
                        await Task.Delay(1000, stoppingToken);
                        Queue("*", null);
                    }
                }
            }
            finally
            {
                folder.Changed -= Queue;
            }
        }

        private void Queue(string? parent, FileChange? file) => _changes.Writer.TryWrite((parent, file));
    }
}
