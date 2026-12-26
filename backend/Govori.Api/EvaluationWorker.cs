using System.Collections.Concurrent;
using System.Text.Json;
using Govori.Core;
using Govori.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Govori.Api;

/// <summary>
/// Processes attempts in the Processing state: transcribe, analyze, evaluate (with the review text), save.
/// Several workers run side by side (Evaluation:Workers), each taking one attempt at a time; one user's attempts
/// still go one by one, because a review looks back at the previous result.
/// The database is the queue, so pending work survives restarts. Single-instance by design: which users are
/// being processed is kept in memory.
/// </summary>
public class EvaluationWorker(IServiceScopeFactory scopes, IConfiguration config, ILogger<EvaluationWorker> log) : BackgroundService
{
    private const int DefaultWorkers = 5;

    private sealed record Job(Guid AttemptId, Guid UserId);

    /// <summary>Wakes one idle worker per new attempt.</summary>
    private static readonly SemaphoreSlim Signal = new(0);

    /// <summary>Held while a user's attempt is processed or their recordings are deleted, so the two never overlap.</summary>
    internal static readonly KeyedLock<Guid> UserLocks = new();
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Lets one worker at a time choose an attempt, so two never choose the same one.</summary>
    private readonly SemaphoreSlim _claimGate = new(1, 1);

    /// <summary>Users whose attempt a worker has now. A set; the values mean nothing.</summary>
    private readonly ConcurrentDictionary<Guid, byte> _busyUsers = new();

    public static void Wake() => Signal.Release();

    public override void Dispose()
    {
        _claimGate.Dispose();
        base.Dispose();
        GC.SuppressFinalize(this);
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var workers = Math.Max(config.GetValue("Evaluation:Workers", DefaultWorkers), 1);
        return Task.WhenAll(Enumerable.Range(0, workers).Select(_ => WorkAsync(stoppingToken)));
    }

    /// <summary>One worker: takes the next attempt, processes it, and looks for another.</summary>
    private async Task WorkAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            Job? job = null;
            // An exception escaping ExecuteAsync stops the whole host, so a database blip must not leave this loop.
            try
            {
                job = await ClaimNextAsync(ct);
                if (job is null)
                {
                    await Signal.WaitAsync(TimeSpan.FromSeconds(10), ct);
                    continue;
                }

                await ProcessAsync(job, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                // The user stays claimed during the pause, so another worker doesn't retry the same attempt at once.
                log.LogError(ex, "Evaluation worker loop failed; retrying shortly");
                await Task.Delay(TimeSpan.FromSeconds(10), ct);
            }
            finally
            {
                if (job is not null) _busyUsers.TryRemove(job.UserId, out _);
            }
        }
    }

    /// <summary>The oldest pending attempt of a user nobody is working for, now marked as taken; null when there is none.</summary>
    private async Task<Job?> ClaimNextAsync(CancellationToken ct)
    {
        await _claimGate.WaitAsync(ct);
        try
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<GovoriDbContext>();
            // Read before the query: a user released after this is only skipped once, never taken twice.
            var busy = _busyUsers.Keys.ToList();
            var job = await db.Attempts.Where(a => a.Status == AttemptStatus.Processing && !busy.Contains(a.UserId))
                .OrderBy(a => a.CreatedAt).Select(a => new Job(a.Id, a.UserId)).FirstOrDefaultAsync(ct);
            if (job is not null) _busyUsers.TryAdd(job.UserId, 0);
            return job;
        }
        finally
        {
            _claimGate.Release();
        }
    }

    private async Task ProcessAsync(Job job, CancellationToken ct)
    {
        using var userLock = await UserLocks.AcquireAsync(job.UserId, ct);
        using var scope = scopes.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<GovoriDbContext>();
        var attempt = await db.Attempts.Include(a => a.Topic).Include(a => a.Evaluation)
            .FirstOrDefaultAsync(a => a.Id == job.AttemptId, ct);
        if (attempt is null) return; // deleted while we waited for the lock

        try
        {
            if (attempt.Transcript is null)
            {
                await using var audio = await sp.GetRequiredService<IAudioStorage>().OpenReadAsync(attempt.AudioKey, ct);
                var transcription = await sp.GetRequiredService<ITranscriber>().TranscribeAsync(audio, $"{attempt.Id}.m4a", ct);
                attempt.Transcript = transcription.Text;
                attempt.Clarity = transcription.Clarity;
                attempt.UnclearWords = transcription.UnclearWords is { Count: > 0 } w ? string.Join('\n', w) : null;
                await db.SaveChangesAsync(ct);
            }

            var content = sp.GetRequiredService<IContentProvider>();
            if (SpeechAnalyzer.IsNoSpeech(attempt.Transcript, await content.GetAsync(SettingKeys.TranscriptionPrompt, ct)))
            {
                // Nothing to evaluate: don't send silence to the AI. Retrying the same audio won't help,
                // so a free recording is given back for another try.
                await sp.GetRequiredService<BillingService>().RefundFreeAsync(attempt.Id, ct);
                attempt.Transcript = "";
                attempt.Status = AttemptStatus.Failed;
                attempt.FailureReason = await content.GetAsync(SettingKeys.NoSpeech, ct);
                await db.SaveChangesAsync(ct);
                return;
            }

            var singleFillers = SettingDefaults.Lines(await content.GetAsync(SettingKeys.FillersSingle, ct)).ToHashSet();
            var metrics = SpeechAnalyzer.Analyze(attempt.Transcript, attempt.DurationSec, singleFillers,
                SettingDefaults.Lines(await content.GetAsync(SettingKeys.FillersPhrases, ct))) with
            {
                Vocabulary = Vocabulary.Analyze(attempt.Transcript, attempt.Topic!.Text, singleFillers),
                Clarity = attempt.Clarity,
                UnclearWords = attempt.UnclearWords?.Split('\n').ToList(),
            };

            // The previous result and recent reviews let the spoken review talk about progress without repeating itself.
            var earlier = db.Attempts.Where(a => a.UserId == attempt.UserId && a.Id != attempt.Id && a.CreatedAt < attempt.CreatedAt);
            var previousJson = await earlier.Where(a => a.Status == AttemptStatus.Done && a.Evaluation != null)
                .OrderByDescending(a => a.CreatedAt).Select(a => a.Evaluation!.Json).FirstOrDefaultAsync(ct);
            var recent = await earlier.Where(a => a.ReviewText != null)
                .OrderByDescending(a => a.CreatedAt).Select(a => a.ReviewText!).Take(3).ToListAsync(ct);
            var previous = previousJson is null ? null : JsonSerializer.Deserialize<StoredEvaluation>(previousJson, Json)?.Result;

            var (result, review) = await sp.GetRequiredService<ISpeechEvaluator>()
                .EvaluateAsync(new EvaluationRequest(attempt.Topic!.Text, attempt.Transcript, metrics, previous, recent), ct);

            var json = JsonSerializer.Serialize(new StoredEvaluation(result, metrics), Json);
            var fillers = metrics.FillerWords.Values.Sum();
            if (attempt.Evaluation is null)
                db.Evaluations.Add(new Evaluation { AttemptId = attempt.Id, Score = result.Score, FillerCount = fillers, Json = json });
            else
                (attempt.Evaluation.Score, attempt.Evaluation.FillerCount, attempt.Evaluation.Json) = (result.Score, fillers, json);

            // The text is voiced later, only if the user presses play (see the review-audio endpoint).
            attempt.ReviewText = review ?? ReviewScript.Build(result, previous);
            attempt.Status = AttemptStatus.Done;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            log.LogError(ex, "Evaluation failed for attempt {AttemptId}", attempt.Id);
            attempt.Status = AttemptStatus.Failed;
            attempt.FailureReason = await sp.GetRequiredService<IContentProvider>().GetAsync(SettingKeys.EvaluationFailed, ct);
        }

        await db.SaveChangesAsync(ct);

        // A scored recording puts the user in this week's league, even if they haven't opened it yet.
        if (attempt.Status == AttemptStatus.Done)
        {
            try
            {
                await sp.GetRequiredService<EngagementService>().JoinAsync(attempt.UserId, Engagement.WeekStart(attempt.CreatedAt), ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                log.LogWarning(ex, "Could not add {UserId} to the league", attempt.UserId);
            }
        }
    }
}
