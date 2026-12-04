using System.Security.Claims;
using System.Text.Json;
using Govori.Core;
using Govori.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Govori.Api;

/// <summary>
/// The topic of the day, levels and weekly leagues. Everything is computed from attempts when asked for; the only
/// stored state is which topic each day had and who played in which league group each week.
/// </summary>
public class EngagementService(GovoriDbContext db)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private IQueryable<Attempt> Scored => db.Attempts.Where(a => a.Status == AttemptStatus.Done && a.Evaluation != null);

    /// <summary>Awards earned (newest first) and the next ones to aim for.</summary>
    public async Task<EngagementEndpoints.AchievementsDto> AchievementsAsync(Guid userId, CancellationToken ct)
    {
        var scored = await Scored.Where(a => a.UserId == userId).OrderBy(a => a.CreatedAt)
            .Select(a => new { a.CreatedAt, a.Evaluation!.Score }).ToListAsync(ct);
        var list = scored.Select(a => (a.CreatedAt, a.Score)).ToList();
        var tens = list.Count(a => a.Score >= 10);
        return new EngagementEndpoints.AchievementsDto(list.Count, tens,
            [.. Achievements.Earned(list).Select(e => EngagementEndpoints.AwardDto.Of(e.Award, e.EarnedAt, null))],
            [.. Achievements.Next(list.Count, tens).Select(n => EngagementEndpoints.AwardDto.Of(n.Award, null, n.Done))]);
    }

    /// <summary>Each user's rarest award, shown next to their nickname in rankings.</summary>
    public async Task<Dictionary<Guid, string>> BestAwardsAsync(ICollection<Guid> userIds, CancellationToken ct)
    {
        var counts = await Scored.Where(a => userIds.Contains(a.UserId)).GroupBy(a => a.UserId)
            .Select(g => new { g.Key, All = g.Count(), Tens = g.Count(a => a.Evaluation!.Score >= 10) }).ToListAsync(ct);
        return counts.Select(c => (c.Key, Best: Achievements.Best(c.All, c.Tens)))
            .Where(c => c.Best is not null).ToDictionary(c => c.Key, c => c.Best!.Id);
    }

    public static DateTime DayStart(DateOnly day) => day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

    /// <summary>The day's topic, picked on first request: a random active easy or medium topic not used in the
    /// last 60 days. Concurrent first requests agree, as only one insert wins.</summary>
    public async Task<Topic> DailyTopicAsync(DateOnly day, CancellationToken ct)
    {
        var stored = await db.DailyTopics.Include(d => d.Topic).ThenInclude(t => t!.Category)
            .FirstOrDefaultAsync(d => d.Date == day, ct);
        if (stored is not null) return stored.Topic!;

        var recent = await db.DailyTopics.Where(d => d.Date >= day.AddDays(-60)).Select(d => d.TopicId).ToListAsync(ct);
        var pool = db.Topics.Where(t => t.IsActive && t.Category!.IsActive && t.Difficulty <= 2);
        var candidates = pool.Where(t => !recent.Contains(t.Id));
        var count = await candidates.CountAsync(ct);
        if (count == 0) { candidates = pool; count = await pool.CountAsync(ct); }
        if (count == 0) throw new InvalidOperationException("No active topics");
        var topicId = await candidates.OrderBy(t => t.Id).Skip(Random.Shared.Next(count)).Select(t => t.Id).FirstAsync(ct);

        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""INSERT INTO "DailyTopics" ("Date", "TopicId") VALUES ({day}, {topicId}) ON CONFLICT DO NOTHING""", ct);
        return (await db.DailyTopics.Include(d => d.Topic).ThenInclude(t => t!.Category).FirstAsync(d => d.Date == day, ct)).Topic!;
    }

    /// <summary>Each participant's best evaluated attempt on the day's topic, best first: score, then fewer fillers,
    /// then who was first.</summary>
    public async Task<List<DailyEntry>> DailyEntriesAsync(DateOnly day, int topicId, CancellationToken ct)
    {
        var (from, to) = (DayStart(day), DayStart(day.AddDays(1)));
        var rows = await db.Attempts
            .Where(a => a.TopicId == topicId && a.CreatedAt >= from && a.CreatedAt < to && a.Evaluation != null)
            .Select(a => new { a.UserId, a.Evaluation!.Score, a.Evaluation.FillerCount, a.CreatedAt })
            .ToListAsync(ct);
        var best = rows.GroupBy(r => r.UserId)
            .Select(g => g.OrderByDescending(r => r.Score).ThenBy(r => r.FillerCount).ThenBy(r => r.CreatedAt).First())
            .OrderByDescending(r => r.Score).ThenBy(r => r.FillerCount).ThenBy(r => r.CreatedAt)
            .ToList();
        var ids = best.Select(b => b.UserId).ToList();
        var names = await db.Users.Where(u => ids.Contains(u.Id) && u.ShowInRankings && u.Nickname != null)
            .ToDictionaryAsync(u => u.Id, u => u.Nickname!, ct);
        return best.Select((b, i) => new DailyEntry(i + 1, b.UserId, names.GetValueOrDefault(b.UserId), b.Score)).ToList();
    }

    public record DailyEntry(int Rank, Guid UserId, string? Nickname, int Score);

    /// <summary>The user's evaluations in the order they were made.</summary>
    private async Task<List<(DateTime At, int Score, Rubric? Rubric)>> EvaluationsAsync(Guid userId, CancellationToken ct)
    {
        var rows = await db.Attempts.Where(a => a.UserId == userId && a.Evaluation != null).OrderBy(a => a.CreatedAt)
            .Select(a => new { a.CreatedAt, a.Evaluation!.Score, a.Evaluation.Json }).ToListAsync(ct);
        return rows.Select(r => (r.CreatedAt, r.Score, JsonSerializer.Deserialize<StoredEvaluation>(r.Json, Json)?.Result.Rubric)).ToList();
    }

    public async Task<LevelsDto> LevelsAsync(Guid userId, CancellationToken ct)
    {
        var evaluations = await EvaluationsAsync(userId, ct);
        var (passed, progress) = Engagement.LevelProgress(evaluations.Select(e => (e.Score, e.Rubric)));
        var chapters = Engagement.Chapters.Select(c => new ChapterDto(c.Id, c.Title, c.Description,
            Engagement.Levels.Select((l, i) => (l, i)).Where(x => x.l.Chapter == c.Id).Select(x => new LevelDto(
                x.l.Id, x.i + 1, x.l.Title, x.l.Hint, x.l.Times,
                x.i < passed ? x.l.Times : x.i == passed ? progress : 0,
                x.i < passed ? "passed" : x.i == passed ? "current" : "locked")).ToList())).ToList();
        return new LevelsDto(passed, Engagement.Levels.Count, chapters);
    }

    public record LevelDto(string Id, int Number, string Title, string Hint, int Required, int Progress, string State);
    public record ChapterDto(string Id, string Title, string Description, List<LevelDto> Levels);
    public record LevelsDto(int Passed, int Total, List<ChapterDto> Chapters);

    /// <summary>Speaker rating now and at the start of the week, so the app can show this week's change.</summary>
    public async Task<(int Now, int WeekAgo)> RatingAsync(Guid userId, DateTime weekStart, CancellationToken ct)
    {
        var all = await EvaluationsAsync(userId, ct);
        static int Rate(IReadOnlyList<(DateTime At, int Score, Rubric? Rubric)> e) => Engagement.Rating(
            e.TakeLast(Engagement.RatingWindow).Select(x => x.Score).ToList(),
            Engagement.LevelProgress(e.Select(x => (x.Score, x.Rubric))).Passed);
        return (Rate(all), Rate(all.Where(e => e.At < weekStart).ToList()));
    }

    // ── Leagues ──────────────────────────────────────────────────────────

    /// <summary>The user's membership in the week's league, joining them if they aren't in it yet. Null for users
    /// without a nickname or who stay out of rankings.</summary>
    public async Task<LeagueMember?> JoinAsync(Guid userId, DateTime weekStart, CancellationToken ct)
    {
        var member = await db.LeagueMembers.AsNoTracking().FirstOrDefaultAsync(m => m.WeekStart == weekStart && m.UserId == userId, ct);
        if (member is not null) return member;
        if (!await db.Users.AnyAsync(u => u.Id == userId && u.ShowInRankings && u.Nickname != null, ct)) return null;

        // The league follows from how the last week played ended; a newcomer starts in the lowest one.
        var tier = 0;
        var last = await db.LeagueMembers.AsNoTracking().Where(m => m.UserId == userId && m.WeekStart < weekStart)
            .OrderByDescending(m => m.WeekStart).FirstOrDefaultAsync(ct);
        if (last is not null)
        {
            var table = await StandingsAsync(last, ct);
            var me = table.First(s => s.UserId == userId);
            tier = Engagement.NextTier(last.Tier, me.Rank, table.Count, me.Points);
        }

        var groups = await db.LeagueMembers.Where(m => m.WeekStart == weekStart && m.Tier == tier)
            .GroupBy(m => m.Group).Select(g => new { Group = g.Key, Count = g.Count() }).ToListAsync(ct);
        var group = groups.Where(g => g.Count < Engagement.GroupSize).OrderBy(g => g.Group).Select(g => (int?)g.Group).FirstOrDefault()
            ?? (groups.Count == 0 ? 1 : groups.Max(g => g.Group) + 1);

        var now = DateTime.UtcNow;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "LeagueMembers" ("WeekStart", "UserId", "Tier", "Group", "JoinedAt")
            VALUES ({weekStart}, {userId}, {tier}, {group}, {now}) ON CONFLICT DO NOTHING
            """, ct);
        return await db.LeagueMembers.AsNoTracking().FirstAsync(m => m.WeekStart == weekStart && m.UserId == userId, ct);
    }

    public record Standing(int Rank, Guid UserId, string Nickname, int Points);

    /// <summary>A league group's table for its week: points from each member's best recordings, ties to who joined first.</summary>
    public async Task<List<Standing>> StandingsAsync(LeagueMember of, CancellationToken ct)
    {
        var (from, to) = (of.WeekStart, of.WeekStart.AddDays(7));
        var members = await db.LeagueMembers.Where(m => m.WeekStart == of.WeekStart && m.Tier == of.Tier && m.Group == of.Group)
            .Join(db.Users, m => m.UserId, u => u.Id, (m, u) => new { m.UserId, m.JoinedAt, u.Nickname })
            .ToListAsync(ct);
        var ids = members.Select(m => m.UserId).ToList();
        var fromDay = DateOnly.FromDateTime(from);
        var toDay = DateOnly.FromDateTime(to);
        var daily = await db.DailyTopics.Where(d => d.Date >= fromDay && d.Date < toDay).ToDictionaryAsync(d => d.Date, d => d.TopicId, ct);
        var attempts = await db.Attempts
            .Where(a => ids.Contains(a.UserId) && a.CreatedAt >= from && a.CreatedAt < to && a.Evaluation != null)
            .Select(a => new { a.UserId, a.TopicId, a.CreatedAt, a.Evaluation!.Score }).ToListAsync(ct);
        var points = attempts.GroupBy(a => a.UserId).ToDictionary(g => g.Key, g => Engagement.WeekPoints(g.Select(a =>
            Engagement.Points(a.Score, daily.GetValueOrDefault(DateOnly.FromDateTime(a.CreatedAt)) == a.TopicId))));
        return members
            .Select(m => (m.UserId, m.JoinedAt, Nickname: m.Nickname ?? "—", Points: points.GetValueOrDefault(m.UserId)))
            .OrderByDescending(m => m.Points).ThenBy(m => m.JoinedAt)
            .Select((m, i) => new Standing(i + 1, m.UserId, m.Nickname, m.Points)).ToList();
    }
}

public static class EngagementEndpoints
{
    /// <param name="Badge">"founder", the subscription product id, or null.</param>
    /// <param name="Award">The id of the user's rarest award, or null.</param>
    public record DailyLeader(int Rank, string Nickname, int Score, bool IsMe, string? Badge, string? Award);
    public record DailyMine(int Score, int Rank, int BetterThanPercent);
    public record DailyDto(
        DateOnly Date, DateTime EndsAt, Endpoints.TopicDto Topic, int Participants, double? Average,
        int[] Distribution, DailyMine? Mine, List<DailyLeader> Leaders, DailyLeader? Me);

    public record LeagueRow(int Rank, string Nickname, int Points, bool IsMe, string? Badge, string? Award);

    /// <param name="EarnedAt">Set for an award earned; <paramref name="Done"/> is set for one still ahead.</param>
    public record AwardDto(string Id, string Label, string Metal, string Kind, int Need, string Title, string Description,
        DateTime? EarnedAt, int? Done)
    {
        public static AwardDto Of(Achievements.Award a, DateTime? earnedAt, int? done) =>
            new(a.Id, a.Label, a.Metal, a.Kind == Achievements.Kind.Tens ? "tens" : "recordings", a.Need, a.Title,
                a.Description, earnedAt, done);
    }

    public record AchievementsDto(int Recordings, int Tens, List<AwardDto> Earned, List<AwardDto> Next);
    public record LeagueDto(
        bool NeedsNickname, DateTime WeekStart, DateTime EndsAt, int Tier, string TierName, IReadOnlyList<string> Tiers,
        int Rating, int RatingChange, int Rank, int GroupSize, int Promoted, int Demoted, List<LeagueRow> Members);

    public record NicknameDto(string Nickname, bool ShowInRankings);

    public static void MapEngagementEndpoints(this WebApplication app)
    {
        app.MapGet("/daily", async (ClaimsPrincipal user, EngagementService svc, BillingService billing, CancellationToken ct) =>
        {
            var userId = user.UserId();
            var day = DateOnly.FromDateTime(DateTime.UtcNow);
            var topic = await svc.DailyTopicAsync(day, ct);
            var entries = await svc.DailyEntriesAsync(day, topic.Id, ct);

            var distribution = new int[10];
            foreach (var e in entries) distribution[Math.Clamp(e.Score, 1, 10) - 1]++;
            var mine = entries.FirstOrDefault(e => e.UserId == userId);
            var top = entries.Where(e => e.Nickname is not null).Take(10).ToList();
            List<Guid> ids = [.. top.Select(e => e.UserId), userId];
            var badges = await billing.BadgesAsync(ids, ct);
            var awards = await svc.BestAwardsAsync(ids, ct);
            var leaders = top.Select(e => new DailyLeader(e.Rank, e.Nickname!, e.Score, e.UserId == userId,
                badges.GetValueOrDefault(e.UserId), awards.GetValueOrDefault(e.UserId))).ToList();
            var me = mine is null ? null : new DailyLeader(mine.Rank, mine.Nickname ?? "", mine.Score, true,
                badges.GetValueOrDefault(userId), awards.GetValueOrDefault(userId));
            return new DailyDto(day, EngagementService.DayStart(day.AddDays(1)), Endpoints.ToDtoCompiled(topic), entries.Count,
                entries.Count == 0 ? null : Math.Round(entries.Average(e => e.Score), 1), distribution,
                mine is null ? null : new DailyMine(mine.Score, mine.Rank,
                    (int)Math.Round(100.0 * entries.Count(e => e.Score < mine.Score) / entries.Count)),
                leaders, me);
        }).RequireAuthorization();

        app.MapGet("/achievements", (ClaimsPrincipal user, EngagementService svc, CancellationToken ct) =>
            svc.AchievementsAsync(user.UserId(), ct)).RequireAuthorization();

        app.MapGet("/levels", (ClaimsPrincipal user, EngagementService svc, CancellationToken ct) =>
            svc.LevelsAsync(user.UserId(), ct)).RequireAuthorization();

        app.MapGet("/league", async (ClaimsPrincipal user, EngagementService svc, BillingService billing, CancellationToken ct) =>
        {
            var userId = user.UserId();
            var week = Engagement.WeekStart(DateTime.UtcNow);
            var (rating, weekAgo) = await svc.RatingAsync(userId, week, ct);
            var member = await svc.JoinAsync(userId, week, ct);
            if (member is null)
                return new LeagueDto(true, week, week.AddDays(7), 0, Engagement.Leagues[0], Engagement.Leagues,
                    rating, rating - weekAgo, 0, 0, Engagement.Promoted, Engagement.Demoted, []);
            var table = await svc.StandingsAsync(member, ct);
            List<Guid> ids = [.. table.Select(s => s.UserId)];
            var badges = await billing.BadgesAsync(ids, ct);
            var awards = await svc.BestAwardsAsync(ids, ct);
            return new LeagueDto(false, week, week.AddDays(7), member.Tier, Engagement.Leagues[member.Tier], Engagement.Leagues,
                rating, rating - weekAgo, table.First(s => s.UserId == userId).Rank, table.Count,
                Engagement.Promoted, Engagement.Demoted,
                table.Select(s => new LeagueRow(s.Rank, s.Nickname, s.Points, s.UserId == userId, badges.GetValueOrDefault(s.UserId), awards.GetValueOrDefault(s.UserId))).ToList());
        }).RequireAuthorization();

        var me = app.MapGroup("/me/nickname").RequireAuthorization();

        me.MapGet("/check", async (string value, ClaimsPrincipal user, GovoriDbContext db) =>
        {
            var problem = Engagement.NicknameProblem(value.Trim());
            if (problem is not null) return new { available = false, problem };
            var key = Engagement.NicknameKey(value);
            var userId = user.UserId();
            var taken = await db.Users.AnyAsync(u => u.NicknameKey == key && u.Id != userId);
            return new { available = !taken, problem = taken ? "taken" : null as string };
        });

        me.MapPut("/", async (NicknameDto body, ClaimsPrincipal user, GovoriDbContext db, CancellationToken ct) =>
        {
            var nickname = body.Nickname.Trim();
            if (Engagement.NicknameProblem(nickname) is { } problem) return Results.BadRequest(new { problem });
            var key = Engagement.NicknameKey(nickname);
            var userId = user.UserId();
            try
            {
                await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s
                    .SetProperty(u => u.Nickname, nickname)
                    .SetProperty(u => u.NicknameKey, key)
                    .SetProperty(u => u.ShowInRankings, body.ShowInRankings), ct);
            }
            catch (Exception e) when ((e as Npgsql.PostgresException ?? e.InnerException as Npgsql.PostgresException)?.SqlState
                                      == Npgsql.PostgresErrorCodes.UniqueViolation)
            {
                return Results.Conflict(new { problem = "taken" });
            }
            return Results.NoContent();
        });
    }
}
