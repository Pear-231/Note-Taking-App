#if WINDOWS
using System.Windows.Forms;
#endif

namespace Backend.Services
{
    public interface IFileDialogService
    {
        Task<string?> SelectFolder(string description);
        Task<string?> SelectFile();
    }

    public class FileDialogService : IFileDialogService
    {
#if WINDOWS
        public Task<string?> SelectFolder(string description) => Show(() =>
        {
            using var dialog = new FolderBrowserDialog { Description = description, UseDescriptionForTitle = true };
            return dialog.ShowDialog() == DialogResult.OK ? dialog.SelectedPath : null;
        });

        public Task<string?> SelectFile() => Show(() =>
        {
            using var dialog = new OpenFileDialog { Filter = "Markdown files (*.md)|*.md|All files (*.*)|*.*" };
            return dialog.ShowDialog() == DialogResult.OK ? dialog.FileName : null;
        });

        private static Task<string?> Show(Func<string?> select)
        {
            var result = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
            var thread = new Thread(() =>
            {
                try
                {
                    result.SetResult(select());
                }
                catch (Exception error)
                {
                    result.SetException(error);
                }
            }) { IsBackground = true };
            thread.SetApartmentState(ApartmentState.STA);
            thread.Start();
            return result.Task;
        }
#else
        public Task<string?> SelectFolder(string description) => throw new PlatformNotSupportedException();
        public Task<string?> SelectFile() => throw new PlatformNotSupportedException();
#endif
    }
}
