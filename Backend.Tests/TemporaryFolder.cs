namespace Backend.Tests
{
    internal sealed class TemporaryFolder : IDisposable
    {
        private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory();
        public string Path => _folder.FullName;
        public void Dispose() => _folder.Delete(true);
    }
}
