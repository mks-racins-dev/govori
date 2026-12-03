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
