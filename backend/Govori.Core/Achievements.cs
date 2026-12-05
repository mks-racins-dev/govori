namespace Govori.Core;

/// <summary>
/// Awards for scored recordings: one per milestone of recordings, and for scores of 10. Nothing is stored: they
/// follow from the user's attempts, so existing users get theirs at once.
/// </summary>
public static class Achievements
{
    public enum Kind { Recordings, Tens }

    /// <param name="Label">The short text on the medal.</param>
    /// <param name="Metal">Its colour: bronze, silver, gold, platinum or ruby.</param>
    public record Award(string Id, Kind Kind, int Need, string Label, string Metal, string Title, string Description);

    /// <summary>From the most common to the rarest: the last one a user has is the one shown next to their nickname.</summary>
    public static readonly IReadOnlyList<Award> All =
    [
        new("rec10", Kind.Recordings, 10, "10", "bronze", "10 выступлений", "Бронзовая медаль за 10 выступлений с оценкой."),
        new("first10", Kind.Tens, 1, "10/10", "ruby", "Идеальное выступление", "Первое выступление на 10 из 10."),
        new("rec50", Kind.Recordings, 50, "50", "silver", "50 выступлений", "Серебряная медаль за 50 выступлений с оценкой."),
        new("rec100", Kind.Recordings, 100, "100", "gold", "100 выступлений", "Золотая медаль за 100 выступлений с оценкой."),
        new("rec500", Kind.Recordings, 500, "500", "platinum", "500 выступлений", "Платиновая медаль за 500 выступлений с оценкой."),
        new("tens50", Kind.Tens, 50, "×50", "gold", "50 идеальных выступлений", "50 выступлений на 10 из 10."),
        new("rec1000", Kind.Recordings, 1000, "1000", "ruby", "1000 выступлений", "Высшая медаль: 1000 выступлений с оценкой."),
    ];

    public static Award? Find(string id) => All.FirstOrDefault(a => a.Id == id);

    private static int Count(Award a, int recordings, int tens) => a.Kind == Kind.Recordings ? recordings : tens;

    /// <summary>The rarest award for these counts, shown next to the nickname.</summary>
    public static Award? Best(int recordings, int tens) => All.LastOrDefault(a => Count(a, recordings, tens) >= a.Need);

    /// <summary>
    /// Awards earned, newest first, with the moment each was earned: when the recording that reached it was made.
    /// </summary>
    /// <param name="scored">The user's scored recordings, oldest first: when each was made and its score.</param>
    public static List<(Award Award, DateTime EarnedAt)> Earned(IReadOnlyList<(DateTime At, int Score)> scored)
    {
        var tens = scored.Where(s => s.Score >= 10).Select(s => s.At).ToList();
        return All
            .Select(a => (Award: a, Times: a.Kind == Kind.Recordings ? scored.Select(s => s.At).ToList() : tens))
            .Where(x => x.Times.Count >= x.Award.Need)
            .Select(x => (x.Award, EarnedAt: x.Times[x.Award.Need - 1]))
            .OrderByDescending(x => x.EarnedAt).ThenByDescending(x => IndexOf(x.Award))
            .ToList();
    }

    /// <summary>For each kind, the next award not yet earned and how far along the user is.</summary>
    public static List<(Award Award, int Done)> Next(int recordings, int tens) =>
        [.. Enum.GetValues<Kind>()
            .Select(k => All.FirstOrDefault(a => a.Kind == k && Count(a, recordings, tens) < a.Need))
            .OfType<Award>()
            .Select(a => (a, Count(a, recordings, tens)))];

    private static int IndexOf(Award a) => All.ToList().IndexOf(a);
}
