using System.Text.Json;
using Govori.Core;
using Govori.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Govori.Api;

/// <summary>
/// Processes attempts in the Processing state: transcribe, analyze, evaluate (with the review text), save.
/// The database is the queue, so pending work survives restarts. Single-instance by design.
/// </summary>
public class EvaluationWorker(IServiceScopeFactory scopes, ILogger<EvaluationWorker> log) : BackgroundService
{
    private static readonly SemaphoreSlim Signal = new(0);
    internal static readonly SemaphoreSlim ProcessingLock = new(1, 1);
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static void Wake() => Signal.Release();

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            // An exception escaping ExecuteAsync stops the whole host, so a database blip must not leave this loop.
            try
            {
                Guid? next;
                using (var scope = scopes.CreateScope())
                {
                    var db = scope.ServiceProvider.GetRequiredService<GovoriDbContext>();
                    next = await db.Attempts.Where(a => a.Status == AttemptStatus.Processing)
                        .OrderBy(a => a.CreatedAt).Select(a => (Guid?)a.Id).FirstOrDefaultAsync(stoppingToken);
                }

                if (next is null)
                {
                    await Signal.WaitAsync(TimeSpan.FromSeconds(10), stoppingToken);
                    continue;
                }

                await ProcessAsync(next.Value, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                log.LogError(ex, "Evaluation worker loop failed; retrying shortly");
                await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
            }
        }
    }

    private async Task ProcessAsync(Guid attemptId, CancellationToken ct)
    {
        await ProcessingLock.WaitAsync(ct);
        try
        {
            await ProcessLockedAsync(attemptId, ct);
        }
        finally
        {
            ProcessingLock.Release();
        }
    }

    private async Task ProcessLockedAsync(Guid attemptId, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var sp = scope.ServiceProvider;
        var db = sp.GetRequiredService<GovoriDbContext>();
        var attempt = await db.Attempts.Include(a => a.Topic).Include(a => a.Evaluation).FirstAsync(a => a.Id == attemptId, ct);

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
                // Nothing to evaluate: don't send silence to the AI. Retrying the same audio won't help.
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
