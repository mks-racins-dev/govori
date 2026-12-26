using System.Security.Claims;
using System.Text.Json;
using Govori.Core;
using Govori.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Govori.Api;

public static class Endpoints
{
    private const int DailyAttemptLimit = 20;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    // Serializes voicing and deleting one attempt's review audio. Entries are dropped once released.
    private static readonly KeyedLock<Guid> ReviewLocks = new();

    public record TopicDto(int Id, string Text, string Category, string Genre, string Technique, string Hint, int Difficulty);
    public record AttemptSummary(Guid Id, string Topic, string Category, AttemptStatus Status, int? Score, int DurationSec, DateTime CreatedAt);
    public record AttemptDetail(
        Guid Id, TopicDto Topic, AttemptStatus Status, int DurationSec, DateTime CreatedAt,
        string? Transcript, string? FailureReason, EvaluationResult? Evaluation, SpeechMetrics? Metrics,
        string? ReviewText, bool HasReviewAudio);
    /// <param name="Criteria">Average points (0–2) per rubric criterion over the last rubric-scored attempts; null before any.</param>
    public record MeDto(int Attempts, double? AverageScore, int? BestScore, int StreakDays, Dictionary<string, double>? Criteria,
        string? Nickname = null, bool ShowInRankings = true);
    private const int CriteriaWindow = 10;

    /// <param name="Hidden">The user turned this category off.</param>
    public record CategoryDto(string Name, string Description, string? Badge, int TopicCount, bool Hidden);
    public record HiddenCategoriesDto(List<string> Categories);
    public record GenreDto(string Name, int TopicCount);
    public record UiTextsDto(string Locale, DateTime UpdatedAt, Dictionary<string, string> Texts);

    public static void MapContentEndpoints(this WebApplication app)
    {
        // Anonymous: the app needs its texts before the user signs in.
        app.MapGet("/content/texts", async (string? locale, GovoriDbContext db) =>
        {
            locale ??= "ru";
            var rows = await db.UiTexts.Where(t => t.Locale == locale).ToListAsync();
            return new UiTextsDto(locale,
                rows.Count == 0 ? DateTime.MinValue : rows.Max(r => r.UpdatedAt),
                rows.ToDictionary(r => r.Key, r => r.Value));
        });

        // With a genre, counts only that genre's topics and hides categories that have none.
        app.MapGet("/categories", async (string? genre, ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var userId = user.UserId();
            var topics = ActiveTopics(db, genre);
            var hidden = db.HiddenCategories.Where(h => h.UserId == userId).Select(h => h.CategoryId);
            return await db.Categories.Where(c => c.IsActive).OrderBy(c => c.SortOrder)
                .Select(c => new
                {
                    c.Name,
                    c.Description,
                    c.Badge,
                    Count = topics.Count(t => t.CategoryId == c.Id),
                    Hidden = hidden.Contains(c.Id),
                })
                .Where(c => genre == null || c.Count > 0)
                .Select(c => new CategoryDto(c.Name, c.Description, c.Badge, c.Count, c.Hidden))
                .ToListAsync();
        }).RequireAuthorization();

        // Ordered as in the topic bank.
        app.MapGet("/genres", async (GovoriDbContext db) =>
            await ActiveTopics(db, null).Where(t => t.Genre != "")
                .GroupBy(t => t.Genre)
                .OrderBy(g => g.Min(t => t.Id))
                .Select(g => new GenreDto(g.Key, g.Count()))
                .ToListAsync())
            .RequireAuthorization();
    }

    public static void MapTopicEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/topics").RequireAuthorization();

        g.MapGet("/random", async (string? category, string? genre, int? exclude, ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var userId = user.UserId();
            var query = ActiveTopics(db, genre);
            if (!string.IsNullOrWhiteSpace(category)) query = query.Where(t => t.Category!.Name == category);
            else
            {
                // A random pick skips categories the user turned off; picking one explicitly still works.
                var hidden = db.HiddenCategories.Where(h => h.UserId == userId).Select(h => h.CategoryId);
                query = query.Where(t => !hidden.Contains(t.CategoryId));
            }
            if (exclude is not null) query = query.Where(t => t.Id != exclude);

            var used = db.Attempts.Where(a => a.UserId == userId).Select(a => a.TopicId);
            var topic = await query.Where(t => !used.Contains(t.Id)).OrderBy(_ => EF.Functions.Random())
                            .Select(ToDto).FirstOrDefaultAsync()
                        ?? await query.OrderBy(_ => EF.Functions.Random())
                            .Select(ToDto).FirstOrDefaultAsync();

            return topic is null ? Results.NotFound() : Results.Ok(topic);
        });
    }

    private static IQueryable<Topic> ActiveTopics(GovoriDbContext db, string? genre)
    {
        var query = db.Topics.Where(t => t.IsActive && t.Category!.IsActive);
        return string.IsNullOrWhiteSpace(genre) ? query : query.Where(t => t.Genre == genre);
    }

    private static readonly System.Linq.Expressions.Expression<Func<Topic, TopicDto>> ToDto =
        t => new TopicDto(t.Id, t.Text, t.Category!.Name, t.Genre, t.Technique, t.Hint, t.Difficulty);
    internal static readonly Func<Topic, TopicDto> ToDtoCompiled = ToDto.Compile();

    public static void MapAttemptEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/attempts").RequireAuthorization();

        g.MapPost("/", async (HttpRequest req, ClaimsPrincipal user, GovoriDbContext db, IAudioStorage storage,
            BillingService billing, ILogger<AttemptLog> log, CancellationToken ct) =>
        {
            var userId = user.UserId();
            if (!req.HasFormContentType)
                return Reject(log, $"expected multipart form, got '{req.ContentType}'");

            var form = await req.ReadFormAsync(ct);
            var audio = form.Files["audio"];
            if (audio is null || audio.Length == 0)
                return Reject(log, $"missing or empty audio (files: {string.Join(", ", form.Files.Select(f => $"{f.Name}={f.Length}b"))})");
            if (!int.TryParse(form["topicId"], out var topicId) || !int.TryParse(form["durationSec"], out var durationSec))
                return Reject(log, $"bad fields topicId='{form["topicId"]}' durationSec='{form["durationSec"]}'");
            if (!await db.Topics.AnyAsync(t => t.Id == topicId, ct))
                return Reject(log, $"unknown topic {topicId}");

            var since = DateTime.UtcNow.AddDays(-1);
            if (await db.Attempts.CountAsync(a => a.UserId == userId && a.CreatedAt > since, ct) >= DailyAttemptLimit)
                return Results.StatusCode(StatusCodes.Status429TooManyRequests);
            // No recordings left: the app opens the paywall. Charged last, once the upload is known to be valid.
            var charge = await billing.ChargeAsync(userId, ct);
            if (charge == Charge.Refused)
                return Results.StatusCode(StatusCodes.Status402PaymentRequired);

            var attempt = new Attempt
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                TopicId = topicId,
                DurationSec = Math.Clamp(durationSec, 0, 120),
                UsedFreeRecording = charge == Charge.Free,
                Status = AttemptStatus.Processing,
                CreatedAt = DateTime.UtcNow,
            };
            attempt.AudioKey = $"{userId}/{attempt.Id}.m4a";

            try
            {
                await using (var stream = audio.OpenReadStream())
                    await storage.SaveAsync(attempt.AudioKey, stream, ct);

                db.Attempts.Add(attempt);
                await db.SaveChangesAsync(ct);
            }
            catch when (charge == Charge.Free)
            {
                // The app offers to send the recording again, which needs the free one back. Not cancelled with
                // the request: a dropped connection is one of the ways to get here.
                await billing.RefundUnsavedFreeAsync(userId, CancellationToken.None);
                throw;
            }
            EvaluationWorker.Wake();
            return Results.Ok(new { id = attempt.Id });
        }).DisableAntiforgery();

        g.MapGet("/", async (int? skip, int? take, ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var userId = user.UserId();
            return await db.Attempts
                .Where(a => a.UserId == userId)
                .OrderByDescending(a => a.CreatedAt)
                .Skip(skip ?? 0).Take(Math.Clamp(take ?? 50, 1, 100))
                .Select(a => new AttemptSummary(a.Id, a.Topic!.Text, a.Topic.Category!.Name, a.Status,
                    a.Evaluation == null ? null : a.Evaluation.Score, a.DurationSec, a.CreatedAt))
                .ToListAsync();
        });

        g.MapGet("/{id:guid}", async (Guid id, ClaimsPrincipal user, GovoriDbContext db, IServiceProvider services) =>
        {
            var a = await db.Attempts.Include(x => x.Topic).ThenInclude(t => t!.Category).Include(x => x.Evaluation)
                .FirstOrDefaultAsync(x => x.Id == id && x.UserId == user.UserId());
            if (a is null) return Results.NotFound();

            var stored = a.Evaluation is null ? null : JsonSerializer.Deserialize<StoredEvaluation>(a.Evaluation.Json, Json);
            return Results.Ok(new AttemptDetail(a.Id, ToDtoCompiled(a.Topic!), a.Status,
                a.DurationSec, a.CreatedAt, a.Transcript, a.FailureReason, stored?.Result, stored?.Metrics,
                // Audio is voiced on first play, so it is "available" whenever there is text to voice.
                a.ReviewText, a.ReviewAudioKey != null || (a.ReviewText != null && services.GetService<ISpeechSynthesizer>() != null)));
        });

        g.MapGet("/{id:guid}/audio", async (Guid id, ClaimsPrincipal user, GovoriDbContext db, IAudioStorage storage, CancellationToken ct) =>
        {
            var a = await db.Attempts.FirstOrDefaultAsync(x => x.Id == id && x.UserId == user.UserId(), ct);
            return a is null ? Results.NotFound() : Results.Stream(await storage.OpenReadAsync(a.AudioKey, ct), "audio/mp4", enableRangeProcessing: true);
        });

        g.MapGet("/{id:guid}/review-audio", async (Guid id, ClaimsPrincipal user, GovoriDbContext db, IAudioStorage storage,
            IServiceProvider services, ILogger<EvaluationWorker> log, CancellationToken ct) =>
        {
            var userId = user.UserId();
            var reviewLock = await ReviewLocks.AcquireAsync(id, ct);
            try
            {
                var a = await db.Attempts.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
                if (a is null) return Results.NotFound();
                if (a.ReviewAudioKey is not null)
                    return Results.Stream(await storage.OpenReadAsync(a.ReviewAudioKey, ct), "audio/mpeg", enableRangeProcessing: true);
                if (a.ReviewText is null || services.GetService<ISpeechSynthesizer>() is not { } synthesizer) return Results.NotFound();

                // Voiced on first play only, to avoid paying for reviews nobody listens to. The lock keeps two
                // requests from voicing it twice and a deletion from leaving the new file behind.
                db.ChangeTracker.Clear();
                a = await db.Attempts.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
                if (a?.ReviewText is null) return Results.NotFound();
                if (a.ReviewAudioKey is not null)
                    return Results.Stream(await storage.OpenReadAsync(a.ReviewAudioKey, ct), "audio/mpeg", enableRangeProcessing: true);

                byte[] mp3;
                try
                {
                    mp3 = await synthesizer.SynthesizeAsync(a.ReviewText, ct);
                }
                catch (Exception ex) when (!ct.IsCancellationRequested)
                {
                    log.LogWarning(ex, "Review voice-over failed for attempt {AttemptId}", a.Id);
                    return Results.StatusCode(StatusCodes.Status503ServiceUnavailable);
                }

                var key = $"{a.UserId}/{a.Id}.review.mp3";
                using (var stream = new MemoryStream(mp3)) await storage.SaveAsync(key, stream, ct);
                a.ReviewAudioKey = key;
                try
                {
                    await db.SaveChangesAsync(ct);
                }
                catch
                {
                    try
                    {
                        await storage.DeleteAsync(key, CancellationToken.None);
                    }
                    catch (Exception cleanupEx)
                    {
                        log.LogError(cleanupEx, "Review voice-over cleanup failed for attempt {AttemptId}", a.Id);
                    }
                    throw;
                }
                return Results.File(mp3, "audio/mpeg", enableRangeProcessing: true);
            }
            finally
            {
                reviewLock.Dispose();
            }
        });

        g.MapPost("/{id:guid}/retry", async (Guid id, ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var a = await db.Attempts.FirstOrDefaultAsync(x => x.Id == id && x.UserId == user.UserId());
            if (a is null) return Results.NotFound();
            if (a.Status != AttemptStatus.Failed) return Results.Conflict();

            a.Status = AttemptStatus.Processing;
            a.FailureReason = null;
            await db.SaveChangesAsync();
            EvaluationWorker.Wake();
            return Results.NoContent();
        });

        g.MapDelete("/{id:guid}", async (Guid id, ClaimsPrincipal user, GovoriDbContext db, IAudioStorage storage, CancellationToken ct) =>
        {
            var userId = user.UserId();
            using var userLock = await EvaluationWorker.UserLocks.AcquireAsync(userId, ct);
            using var reviewLock = await ReviewLocks.AcquireAsync(id, ct);
            var a = await db.Attempts.Include(x => x.Evaluation).FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
            if (a is null) return Results.NotFound();

            await storage.DeleteAsync(a.AudioKey, ct);
            if (a.ReviewAudioKey is not null) await storage.DeleteAsync(a.ReviewAudioKey, ct);
            db.Attempts.Remove(a);
            await db.SaveChangesAsync(ct);
            return Results.NoContent();
        });
    }

    public static void MapMeEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/me").RequireAuthorization();

        g.MapGet("/", async (ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var userId = user.UserId();
            await db.Users.Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.LastSeenAt, DateTime.UtcNow));
            var profile = await db.Users.Where(u => u.Id == userId)
                .Select(u => new { u.Nickname, u.ShowInRankings }).FirstOrDefaultAsync();
            var scores = await db.Evaluations.Where(e => db.Attempts.Any(a => a.Id == e.AttemptId && a.UserId == userId))
                .Select(e => e.Score).ToListAsync();
            var days = await db.Attempts.Where(a => a.UserId == userId)
                .Select(a => a.CreatedAt.Date).Distinct().ToListAsync();

            var recentJson = await db.Attempts.Where(a => a.UserId == userId && a.Evaluation != null)
                .OrderByDescending(a => a.CreatedAt).Select(a => a.Evaluation!.Json).Take(CriteriaWindow * 3).ToListAsync();
            var rubrics = recentJson.Select(j => JsonSerializer.Deserialize<StoredEvaluation>(j, Json)?.Result.Rubric)
                .OfType<Rubric>().Take(CriteriaWindow).ToList();
            var criteria = rubrics.Count == 0 ? null : rubrics.SelectMany(r => r.All())
                .GroupBy(c => c.Key)
                .ToDictionary(g => g.Key, g => Math.Round(g.Average(c => c.Criterion.Points), 1));

            return new MeDto(
                await db.Attempts.CountAsync(a => a.UserId == userId),
                scores.Count == 0 ? null : Math.Round(scores.Average(), 1),
                scores.Count == 0 ? null : scores.Max(),
                StreakDays(days),
                criteria,
                profile?.Nickname,
                profile?.ShowInRankings ?? true);
        });

        // Replaces the set of categories the user turned off. At least one active category must stay on.
        g.MapPut("/hidden-categories", async (HiddenCategoriesDto body, ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var userId = user.UserId();
            var names = body.Categories.ToHashSet();
            var active = await db.Categories.Where(c => c.IsActive).Select(c => new { c.Id, c.Name }).ToListAsync();
            var ids = active.Where(c => names.Contains(c.Name)).Select(c => c.Id).ToList();
            if (ids.Count >= active.Count) return Results.BadRequest(new { error = "At least one category must stay on." });

            await db.HiddenCategories.Where(h => h.UserId == userId).ExecuteDeleteAsync();
            db.HiddenCategories.AddRange(ids.Select(id => new HiddenCategory { UserId = userId, CategoryId = id }));
            await db.SaveChangesAsync();
            return Results.NoContent();
        });

        // Required by App Store guideline 5.1.1(v): users must be able to delete their account in-app.
        g.MapDelete("/", async (ClaimsPrincipal user, GovoriDbContext db, IAudioStorage storage, CancellationToken ct) =>
        {
            var userId = user.UserId();
            var userLock = await EvaluationWorker.UserLocks.AcquireAsync(userId, ct);
            try
            {
                var attempts = await db.Attempts.Include(a => a.Evaluation).Where(a => a.UserId == userId).ToListAsync(ct);
                foreach (var a in attempts)
                {
                    var reviewLock = await ReviewLocks.AcquireAsync(a.Id, ct);
                    try
                    {
                        await storage.DeleteAsync(a.AudioKey, ct);
                        // Re-read under the lock: a voice-over that finished while we waited has saved a key
                        // the list loaded above doesn't have yet.
                        var reviewKey = await db.Attempts.Where(x => x.Id == a.Id)
                            .Select(x => x.ReviewAudioKey).FirstOrDefaultAsync(ct);
                        if (reviewKey is not null) await storage.DeleteAsync(reviewKey, ct);
                    }
                    finally
                    {
                        reviewLock.Dispose();
                    }
                }
                db.Attempts.RemoveRange(attempts);
                await db.Users.Where(u => u.Id == userId).ExecuteDeleteAsync(ct);
                await db.SaveChangesAsync(ct);
                return Results.NoContent();
            }
            finally
            {
                userLock.Dispose();
            }
        });
    }

    public class AttemptLog;

    private static IResult Reject(ILogger log, string reason)
    {
        var safeReason = new string(
            reason
                .Replace('\r', ' ')
                .Replace('\n', ' ')
                .Select(c => char.IsControl(c) ? ' ' : c)
                .ToArray());

        log.LogWarning("Upload rejected: {Reason}", safeReason);
        return Results.BadRequest(new { error = reason });
    }

    public static int StreakDays(IEnumerable<DateTime> activeDays)
    {
        var set = activeDays.Select(d => d.Date).ToHashSet();
        var day = DateTime.UtcNow.Date;
        if (!set.Contains(day)) day = day.AddDays(-1); // streak still counts if today isn't done yet
        var streak = 0;
        while (set.Contains(day)) { streak++; day = day.AddDays(-1); }
        return streak;
    }
}
