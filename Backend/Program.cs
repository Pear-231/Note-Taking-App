using Backend.FileSystem;
using Backend.Services;
using System.Text.Json.Serialization;

#if NOTES_RELEASE
using var reopen = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\PersonalNotes.Reopen", out var first);
if (args is ["--backup" or "--restore", ..])
{
    NotesTray.RunBackup(args, first);
    return;
}
if (!first)
{
    reopen.Set();
    return;
}
var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    ContentRootPath = AppContext.BaseDirectory,
    EnvironmentName = Environments.Production
});
builder.Configuration.Sources.Clear();
builder.Logging.ClearProviders();
builder.WebHost.ConfigureKestrel(options => options.Listen(System.Net.IPAddress.Loopback, NotesTray.Port));
#else
var builder = WebApplication.CreateBuilder(args);
#endif

builder.Services
    .AddControllers()
    .AddJsonOptions(options =>
    {
        // Serialise enums so that the frontend can parse them
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

var demoDirectory = builder.Environment.IsDevelopment() ? builder.Configuration["DemoDirectory"] : null;
var settingsDirectory = demoDirectory ?? Path.Combine(
    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Note-Taking-App");
#if NOTES_RELEASE
if (args is ["--settings-directory", var directory, ..])
    settingsDirectory = Path.GetFullPath(directory);
#endif
builder.Services.AddSingleton(new RecentFolders(Path.Combine(settingsDirectory, "folders.json")));
builder.Services.AddSingleton<ActiveFolder>();
builder.Services.AddSingleton<FileSystemService>();
builder.Services.AddSingleton<IRecycleBin, RecycleBin>();
builder.Services.AddSingleton<FileOperations>();
builder.Services.AddSingleton<DocumentReader>();
builder.Services.AddSingleton<FolderSearch>();
builder.Services.AddSignalR();
builder.Services.AddHostedService<FolderNotifications>();
builder.Services.AddSingleton<IFileDialogService, FileDialogService>();
builder.Services.AddEndpointsApiExplorer();

// https://localhost:7248/swagger/index.html
builder.Services.AddSwaggerGen();

var app = builder.Build();

app.Use(async (context, next) =>
{
    var request = context.Request;
    var localOrigin = Uri.TryCreate(request.Headers.Origin, UriKind.Absolute, out var origin) && origin.IsLoopback;
    if (request.Path.StartsWithSegments("/api/changes") && request.Headers.ContainsKey("Origin") && !localOrigin
        || !request.Host.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
        && request.Host.Host is not ("127.0.0.1" or "[::1]")
        || context.Connection.RemoteIpAddress is { } remote && !System.Net.IPAddress.IsLoopback(remote)
        || HttpMethods.IsPost(request.Method) && request.Headers["X-Notes-App"] != "1")
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        return;
    }

    try
    {
        await next();
    }
    catch (Exception error) when (!context.Response.HasStarted &&
        error is IOException or UnauthorizedAccessException or ArgumentException or PlatformNotSupportedException or System.Runtime.InteropServices.COMException)
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        await context.Response.WriteAsJsonAsync(new { message = error.Message });
    }
});

#if NOTES_RELEASE
Frontend.Map(app);
#else
app.UseDefaultFiles();
app.MapStaticAssets();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();
#endif

app.UseAuthorization();

app.MapControllers();
app.MapHub<FolderHub>("/api/changes");

app.MapGet("/api/health", () => Results.Ok());

app.MapFallback("/api/{**path}", () => Results.NotFound());

#if NOTES_RELEASE
NotesTray.Run(app, reopen, !args.Contains("--no-browser"));
#else
app.MapFallbackToFile("/index.html");
app.Run();
#endif
