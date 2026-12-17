#if WINDOWS
using System.Windows.Forms;
#endif

namespace Backend.Services
{
    public interface IFileDialogService
    {
        Task<string?> SelectFolder(string description);
        Task<string[]> SelectFiles();
        Task<string?> SelectImage();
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

        public Task<string[]> SelectFiles() => Show<string[]>(() =>
        {
            using var dialog = new OpenFileDialog
            {
                Title = "Add files",
                Filter = "All files (*.*)|*.*",
                Multiselect = true,
                DereferenceLinks = false,
                RestoreDirectory = true
            };
            return dialog.ShowDialog() == DialogResult.OK ? dialog.FileNames : [];
        });

        public Task<string?> SelectImage() => Show(() =>
        {
            using var dialog = new OpenFileDialog
            {
                Title = "Insert image",
                Filter = "Images (*.png, *.jpg, *.jpeg, *.gif)|*.png;*.jpg;*.jpeg;*.gif",
                RestoreDirectory = true
            };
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

        private static Task<T> Show<T>(Func<T> select)
        {
            var result = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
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
        public Task<string?> SelectImage() => throw new PlatformNotSupportedException();
        public Task<string?> SaveFile(string name) => throw new PlatformNotSupportedException();
        public Task<string?> SelectFolder(string description) => throw new PlatformNotSupportedException();
        public Task<string[]> SelectFiles() => throw new PlatformNotSupportedException();
#endif
    }
}
