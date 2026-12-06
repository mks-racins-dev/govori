using Govori.Core;

namespace Govori.Tests;

public class EngagementTests
{
    private static Rubric R(int thought, int support = 0, int conclusion = 0, int coherence = 0, int delivery = 0) =>
        new(new(thought, "", ""), new(support, "", ""), new(conclusion, "", ""), new(coherence, "", ""), new(delivery, "", ""));

    [Fact]
    public void One_recording_moves_at_most_one_level()
    {
        // A perfect first speech passes "first speech" only; the next one passes "thought 2/2 once".
        var (passed, progress) = Engagement.LevelProgress([(10, R(2, 2, 2, 2, 2)), (10, R(2, 2, 2, 2, 2))]);
        Assert.Equal(2, passed);
        Assert.Equal(0, progress);
    }

    [Fact]
    public void Level_needing_two_recordings_counts_progress()
    {
        var (passed, progress) = Engagement.LevelProgress([(5, R(0)), (5, R(2)), (5, R(2)), (5, R(1))]);
        Assert.Equal(2, passed);
        Assert.Equal(1, progress); // one of two for "thought 2/2 twice"; the 1-point one doesn't count
    }

    [Fact]
    public void Recordings_that_miss_the_current_level_do_not_count()
    {
        var (passed, _) = Engagement.LevelProgress([(5, R(0)), (5, R(0)), (5, R(1))]);
        Assert.Equal(1, passed);
    }

    [Theory]
    [InlineData(1, 1, 20, 100, 2)]   // top 5 goes up
    [InlineData(1, 6, 20, 100, 1)]   // middle stays
    [InlineData(1, 16, 20, 10, 0)]   // bottom 5 goes down
    [InlineData(1, 8, 8, 10, 1)]     // a small group has no bottom zone
    [InlineData(1, 2, 8, 0, 0)]      // no points at all goes down
    [InlineData(4, 1, 20, 300, 4)]   // the top league is the ceiling
    [InlineData(0, 20, 20, 0, 0)]    // the lowest league is the floor
    public void League_changes_after_a_week(int tier, int rank, int size, int points, int expected) =>
        Assert.Equal(expected, Engagement.NextTier(tier, rank, size, points));

    [Fact]
    public void Only_the_best_five_recordings_of_a_week_count() =>
        Assert.Equal(100 + 90 + 80 + 70 + 60, Engagement.WeekPoints([10, 20, 100, 90, 80, 70, 60, 30]));

    [Fact]
    public void Week_starts_on_monday_utc()
    {
        var thursday = new DateTime(2026, 12, 3, 22, 0, 0, DateTimeKind.Utc);
        Assert.Equal(new DateTime(2026, 11, 30, 0, 0, 0, DateTimeKind.Utc), Engagement.WeekStart(thursday));
        var sunday = new DateTime(2026, 12, 6, 23, 59, 0, DateTimeKind.Utc);
        Assert.Equal(new DateTime(2026, 11, 30, 0, 0, 0, DateTimeKind.Utc), Engagement.WeekStart(sunday));
    }

    [Theory]
    [InlineData("Максим_оратор", null)]
    [InlineData("speaker7", null)]
    [InlineData("ab", "format")]
    [InlineData("Очень_длинный_ник", "format")]
    [InlineData("with space", "format")]
    [InlineData("emoji🙂x", "format")]
    [InlineData("Сука_злая", "banned")]
    [InlineData("xyйня", "banned")]   // Latin look-alikes
    [InlineData("FuckThis", "banned")]
    [InlineData("Govori_admin", "banned")]
    public void Nicknames_are_checked(string nickname, string? problem) =>
        Assert.Equal(problem, Engagement.NicknameProblem(nickname));

    [Fact]
    public void Nickname_key_ignores_case_and_yo() =>
        Assert.Equal(Engagement.NicknameKey("Ёжик_Тут"), Engagement.NicknameKey("ежик_тут"));
}

public class AchievementTests
{
    private static readonly DateTime T0 = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    private static List<(DateTime, int)> Recordings(int count, int tensAt = -1) =>
        [.. Enumerable.Range(0, count).Select(i => (T0.AddDays(i), i == tensAt ? 10 : 7))];

    [Fact]
    public void Milestones_are_earned_when_the_recording_reaching_them_was_made()
    {
        var earned = Achievements.Earned(Recordings(55, tensAt: 3));
        Assert.Equal(["rec50", "rec10", "first10"], earned.Select(e => e.Award.Id));
        Assert.Equal(T0.AddDays(49), earned[0].EarnedAt);
        Assert.Equal(T0.AddDays(3), earned[2].EarnedAt);
    }

    [Fact]
    public void Next_awards_show_progress_per_kind()
    {
        var next = Achievements.Next(63, 2);
        Assert.Equal([("rec100", 63), ("tens50", 2)], next.Select(n => (n.Award.Id, n.Done)));
    }

    [Theory]
    [InlineData(5, 0, null)]
    [InlineData(12, 0, "rec10")]
    [InlineData(12, 1, "first10")]
    [InlineData(600, 1, "rec500")]
    [InlineData(600, 50, "tens50")]
    public void The_rarest_award_is_shown(int recordings, int tens, string? expected) =>
        Assert.Equal(expected, Achievements.Best(recordings, tens)?.Id);
}
