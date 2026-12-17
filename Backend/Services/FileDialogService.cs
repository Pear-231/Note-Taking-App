#if WINDOWS
using System.Windows.Forms;
#endif

namespace Backend.Services
{
    public interface IFileDialogService
    {
        Task<string?> SelectFolder(string description);
        Task<string?> SelectFile();
        Task<string?> SaveFile(string name);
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

        public Task<string?> SaveFile(string name) => Show(() =>
        {
            using var dialog = new SaveFileDialog
            {
                FileName = Path.GetFileName(name),
                Filter = "Markdown (*.md)|*.md|Plain text (*.txt)|*.txt",
                FilterIndex = name.EndsWith(".txt", StringComparison.OrdinalIgnoreCase) ? 2 : 1,
                OverwritePrompt = true,
                RestoreDirectory = true
            };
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
        public Task<string?> SaveFile(string name) => throw new PlatformNotSupportedException();
        public Task<string?> SelectFolder(string description) => throw new PlatformNotSupportedException();
        public Task<string?> SelectFile() => throw new PlatformNotSupportedException();
#endif
    }
}
