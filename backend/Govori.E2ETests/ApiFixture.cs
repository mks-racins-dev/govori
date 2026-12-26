using System.Diagnostics;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Govori.Core;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Govori.E2ETests;

/// <summary>
/// Runs the real API (all endpoints, auth, EF migrations, background evaluation worker) against a throwaway
/// Postgres container. Only the external AI providers are replaced with fakes, so tests are free and deterministic.
/// Requires Docker.
/// </summary>
public sealed class ApiFixture : IAsyncLifetime
{
    private readonly string _container = "govori-e2e-" + Guid.NewGuid().ToString("N")[..8];
    private readonly string _storage = Path.Combine(Path.GetTempPath(), "govori-e2e-" + Guid.NewGuid().ToString("N"));
    private WebApplicationFactory<Program>? _factory;

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };
    public FakeEvaluator Evaluator { get; } = new();
    public FakeTranscriber Transcriber { get; } = new();
    public FakeSynthesizer Synthesizer { get; } = new();
    public FakeStore Store { get; } = new();
    public string StoragePath => _storage;

    public async Task InitializeAsync()
    {
        await Docker($"run -d --rm --name {_container} -e POSTGRES_USER=govori -e POSTGRES_PASSWORD=govori -e POSTGRES_DB=govori -p 127.0.0.1::5432 postgres:17");
        var port = (await Docker($"port {_container} 5432")).Trim().Split('\n')[0].Split(':').Last();
        await WaitForPostgres();

        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(b =>
        {
            b.UseEnvironment("E2E");
            b.UseSetting("ConnectionStrings:Db", $"Host=127.0.0.1;Port={port};Database=govori;Username=govori;Password=govori");
            b.UseSetting("Jwt:Key", "e2e-signing-key-0123456789-0123456789-0123456789");
            b.UseSetting("Auth:AllowDevLogin", "true");
            b.UseSetting("Storage:Path", _storage);
            b.UseSetting("OpenAI:ApiKey", "");
            b.UseSetting("Anthropic:ApiKey", "");
            b.UseSetting("Supabase:Url", "");
            b.ConfigureTestServices(s =>
            {
                s.AddSingleton<ITranscriber>(Transcriber);
                s.AddSingleton<ISpeechEvaluator>(Evaluator);
                s.AddSingleton<ISpeechSynthesizer>(Synthesizer);
                s.AddSingleton<IStoreBilling>(Store);
            });
        });
        _ = _factory.Server; // start host: runs migrations and seeding
    }

    public async Task DisposeAsync()
    {
        if (_factory is not null) await _factory.DisposeAsync();
        await Docker($"rm -f {_container}", throwOnError: false);
        try { Directory.Delete(_storage, true); } catch { /* best effort */ }
    }

    public HttpClient Anonymous() => _factory!.CreateClient();

    /// <summary>Marks an account as created while the app was paid, as the Founders migration does.</summary>
    public async Task MakeFounder(Guid userId)
    {
        using var scope = _factory!.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<Govori.Infrastructure.GovoriDbContext>();
        await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.IsFounder, true));
    }

    /// <summary>A client signed in as a fresh user (dev device login, as the app does before Sign in with Apple).</summary>
    public async Task<HttpClient> SignIn(string? deviceId = null)
    {
        var http = _factory!.CreateClient();
        var res = await http.PostAsJsonAsync("/auth/dev", new { deviceId = deviceId ?? Guid.NewGuid().ToString() });
        res.EnsureSuccessStatusCode();
        var token = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return http;
    }

    private async Task WaitForPostgres()
    {
        for (var i = 0; i < 60; i++)
        {
            if ((await Run("docker", $"exec {_container} pg_isready -U govori -d govori", false)).ok) return;
            await Task.Delay(1000);
        }
        throw new TimeoutException("Postgres container did not become ready");
    }

    private static async Task<string> Docker(string args, bool throwOnError = true)
    {
        var (ok, output) = await Run("docker", args, throwOnError);
        return output;
    }

    private static async Task<(bool ok, string output)> Run(string file, string args, bool throwOnError)
    {
        var p = Process.Start(new ProcessStartInfo(file, args) { RedirectStandardOutput = true, RedirectStandardError = true })!;
        var stdout = await p.StandardOutput.ReadToEndAsync();
        var stderr = await p.StandardError.ReadToEndAsync();
        await p.WaitForExitAsync();
        if (p.ExitCode != 0 && throwOnError) throw new InvalidOperationException($"{file} {args} failed: {stderr}");
        return (p.ExitCode == 0, stdout);
    }
}

[CollectionDefinition(Name)]
public class ApiTestGroup : ICollectionFixture<ApiFixture>
{
    public const string Name = "api";
}

public sealed class FakeTranscriber : ITranscriber
{
    public const string DefaultText =
        "Ну, если бы я стал президентом на час, я бы, как бы, первым делом отменил пробки. " +
        "Ну то есть сделал все светофоры зелёными. Типа для всех сразу. А потом выступил бы с короткой речью.";

    /// <summary>Text returned for the next transcriptions; null means <see cref="DefaultText"/>.</summary>
    public string? Next { get; set; }

    public Task<Transcription> TranscribeAsync(Stream audio, string fileName, CancellationToken ct) =>
        Task.FromResult(new Transcription(Next ?? DefaultText, 0.95, ["светофоры"]));
}

/// <summary>Writes the review as "review#N prev=S recent=[ids]" so tests can see what context it was given.</summary>
public sealed class FakeEvaluator : ISpeechEvaluator
{
    private int _failuresLeft;
    private int _missingReviewsLeft;
    private int _reviews;
    public int Score { get; set; } = 8;
    private int _calls;
    public int Calls => Volatile.Read(ref _calls);

    private int _running;
    private TaskCompletionSource? _hold;

    /// <summary>Evaluations waiting for <see cref="Release"/> right now.</summary>
    public int Running => Volatile.Read(ref _running);

    /// <summary>Makes evaluations wait until <see cref="Release"/>, so tests can see how many run at once.</summary>
    public void Hold() => _hold = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    public void Release() => Interlocked.Exchange(ref _hold, null)?.TrySetResult();

    public void FailNext(int times) => _failuresLeft = times;

    /// <summary>The next evaluations come back without review text, as when the model leaves it empty.</summary>
    public void OmitReviewNext(int times) => _missingReviewsLeft = times;

    public async Task<Evaluated> EvaluateAsync(EvaluationRequest request, CancellationToken ct)
    {
        Interlocked.Increment(ref _calls);
        if (Volatile.Read(ref _hold) is { } hold)
        {
            Interlocked.Increment(ref _running);
            try { await hold.Task.WaitAsync(ct); }
            finally { Interlocked.Decrement(ref _running); }
        }
        if (Interlocked.Decrement(ref _failuresLeft) >= 0) throw new HttpRequestException("AI provider is down (simulated)");
        var result = new EvaluationResult(Score, null, "Хорошее выступление.",
            ["Чёткий старт"], ["Меньше «ну»"], ["Начинайте с главной мысли"],
            new Rubric(new Criterion(2, "e", ""), new Criterion(2, "e", ""), new Criterion(2, "e", ""),
                new Criterion(1, "e", "fix"), new Criterion(1, "e", "fix")),
            new Skeleton("p", "r", null, "c"));
        if (Interlocked.Decrement(ref _missingReviewsLeft) >= 0) return new Evaluated(result, null);

        var n = Interlocked.Increment(ref _reviews);
        var prev = request.Previous?.Score.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "none";
        var recent = string.Join(",", request.RecentReviews.Select(r => r.Split(' ')[0]));
        return new Evaluated(result, $"review#{n} prev={prev} recent=[{recent}]");
    }
}

/// <summary>"Synthesizes" speech by returning the UTF-8 text, so tests can read back what was voiced.</summary>
public sealed class FakeSynthesizer : ISpeechSynthesizer
{
    private int _failuresLeft;
    private int _timeoutsLeft;
    private SynthesisGate? _nextGate;
    private int _calls;
    public int Calls => Volatile.Read(ref _calls);

    public void FailNext(int times) => _failuresLeft = times;
    public void TimeoutNext(int times) => _timeoutsLeft = times;
    public SynthesisGate BlockNext()
    {
        var gate = new SynthesisGate();
        if (Interlocked.CompareExchange(ref _nextGate, gate, null) is not null)
            throw new InvalidOperationException("A synthesis is already blocked");
        return gate;
    }

    public async Task<byte[]> SynthesizeAsync(string text, CancellationToken ct)
    {
        Interlocked.Increment(ref _calls);
        var gate = Interlocked.Exchange(ref _nextGate, null);
        if (gate is not null)
        {
            gate.Started.TrySetResult(true);
            await gate.Continue.Task.WaitAsync(ct);
        }
        if (Interlocked.Decrement(ref _timeoutsLeft) >= 0) throw new TaskCanceledException("OpenAI timed out (simulated)");
        if (Interlocked.Decrement(ref _failuresLeft) >= 0) throw new HttpRequestException("TTS is down (simulated)");
        return System.Text.Encoding.UTF8.GetBytes(text);
    }
}

/// <summary>
/// The store, as RevenueCat would answer. Users the test hasn't set up hold a Pro subscription, so the other tests
/// are not limited by billing.
/// </summary>
public sealed class FakeStore : IStoreBilling
{
    private readonly System.Collections.Concurrent.ConcurrentDictionary<Guid, StoreCustomer> _customers = new();

    public static readonly StoreCustomer Unlimited =
        new([new StoreSubscription("govori_prof:monthly", DateTime.UtcNow.AddYears(10))], []);

    public void Set(Guid userId, StoreCustomer customer) => _customers[userId] = customer;

    public Task<StoreCustomer> GetCustomerAsync(Guid userId, CancellationToken ct) =>
        Task.FromResult(_customers.GetValueOrDefault(userId, Unlimited));
}

public sealed class SynthesisGate
{
    public TaskCompletionSource<bool> Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public TaskCompletionSource<bool> Continue { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public void Release() => Continue.TrySetResult(true);
}
