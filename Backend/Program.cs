using Backend.Data;
using Backend.FileSystem;
using Backend.Services;
using Microsoft.EntityFrameworkCore;
using System.Text.Json.Serialization;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddControllers()
    .AddJsonOptions(options =>
    {
        // Serialise enums so that the frontend can parse them
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseInMemoryDatabase("NotesDb"));

builder.Services.AddSingleton<ActiveFolder>();
builder.Services.AddSingleton<FileSystemService>();
builder.Services.AddSingleton<IFileDialogService, FileDialogService>();
builder.Services.AddEndpointsApiExplorer();

// https://localhost:7248/swagger/index.html
builder.Services.AddSwaggerGen();

var app = builder.Build();

app.Use(async (context, next) =>
{
    var request = context.Request;
    if (!request.Host.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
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
        error is IOException or UnauthorizedAccessException or ArgumentException or PlatformNotSupportedException)
    {
        context.Response.StatusCode = StatusCodes.Status400BadRequest;
        await context.Response.WriteAsJsonAsync(new { message = error.Message });
    }
});

app.UseDefaultFiles();
app.MapStaticAssets();

if (app.Environment.IsDevelopment())
{
    app.UseDeveloperExceptionPage();
    app.UseSwagger();
    app.UseSwaggerUI();
}

using (var scope = app.Services.CreateScope())
{
    var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    DummyDb.Initialise(dbContext);
}

app.UseHttpsRedirection();

app.UseAuthorization();

app.MapControllers();

app.MapGet("/api/health", () => Results.Ok());

app.MapFallbackToFile("/index.html");

app.Run();
