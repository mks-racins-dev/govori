using System.Globalization;
using System.Text.RegularExpressions;

namespace Govori.Core;

/// <summary>A level on the speaker's path: passed by scoring at least <see cref="MinPoints"/> on a criterion
/// (or <see cref="MinScore"/> overall) in <see cref="Times"/> recordings, after the previous level is passed.</summary>
public record Level(string Id, string Chapter, string Title, string Hint, string? Criterion, int MinPoints, int MinScore, int Times)
{
    public bool IsMetBy(int score, Rubric? rubric) => Criterion is null
        ? score >= MinScore
        : rubric?.All().FirstOrDefault(c => c.Key == Criterion).Criterion?.Points >= MinPoints;
}

public record Chapter(string Id, string Title, string Description);

public static partial class Engagement
{
    public static readonly IReadOnlyList<Chapter> Chapters =
    [
        new("thought", "Главная мысль", "Учимся называть позицию в первой фразе."),
        new("support", "Довод и пример", "Подкрепляем мысль фактом, цифрой или историей."),
        new("conclusion", "Сильный вывод", "Возвращаемся к тезису и заканчиваем уверенно."),
        new("coherence", "Цельность", "Связываем мысли переходами, без скачков."),
        new("delivery", "Подача", "Ровный темп и меньше слов-паразитов."),
        new("master", "Мастер", "Высокие оценки за всё выступление."),
    ];

    public static readonly IReadOnlyList<Level> Levels =
    [
        new("thought-1", "thought", "Первая речь", "Сделайте любую запись", null, 0, 1, 1),
        new("thought-2", "thought", "Позиция с порога", "2 из 2 за «Главную мысль»", "thought", 2, 0, 1),
        new("thought-3", "thought", "Уверенный тезис", "2 из 2 за «Главную мысль» ещё 2 раза", "thought", 2, 0, 2),
        new("support-1", "support", "Хоть один довод", "1+ за «Довод и пример»", "support", 1, 0, 1),
        new("support-2", "support", "Пример с цифрой", "2 из 2 за «Довод и пример»", "support", 2, 0, 1),
        new("support-3", "support", "Убедительно", "2 из 2 за «Довод и пример» ещё 2 раза", "support", 2, 0, 2),
        new("conclusion-1", "conclusion", "Есть вывод", "1+ за «Вывод»", "conclusion", 1, 0, 1),
        new("conclusion-2", "conclusion", "Возврат к тезису", "2 из 2 за «Вывод»", "conclusion", 2, 0, 1),
        new("conclusion-3", "conclusion", "Призыв к действию", "2 из 2 за «Вывод» ещё 2 раза", "conclusion", 2, 0, 2),
        new("coherence-1", "coherence", "Без скачков", "1+ за «Цельность»", "coherence", 1, 0, 1),
        new("coherence-2", "coherence", "Связки", "2 из 2 за «Цельность»", "coherence", 2, 0, 1),
        new("coherence-3", "coherence", "Одна линия", "2 из 2 за «Цельность» ещё 2 раза", "coherence", 2, 0, 2),
        new("delivery-1", "delivery", "Ровный темп", "1+ за «Подачу»", "delivery", 1, 0, 1),
        new("delivery-2", "delivery", "Чистая речь", "2 из 2 за «Подачу»", "delivery", 2, 0, 1),
        new("delivery-3", "delivery", "Голос диктора", "2 из 2 за «Подачу» ещё 2 раза", "delivery", 2, 0, 2),
        new("master-1", "master", "Восьмёрка", "Оценка 8+", null, 0, 8, 1),
        new("master-2", "master", "Девятка", "Оценка 9+", null, 0, 9, 1),
        new("master-3", "master", "Идеал", "Оценка 10", null, 0, 10, 1),
    ];

    /// <summary>Levels passed and the progress on the current one, from evaluations in the order they were made.
    /// One recording moves at most one level forward.</summary>
    public static (int Passed, int Progress) LevelProgress(IEnumerable<(int Score, Rubric? Rubric)> evaluations)
    {
        int passed = 0, progress = 0;
        foreach (var (score, rubric) in evaluations)
        {
            if (passed == Levels.Count) break;
            if (!Levels[passed].IsMetBy(score, rubric)) continue;
            if (++progress < Levels[passed].Times) continue;
            passed++;
            progress = 0;
        }
        return (passed, progress);
    }

    // ── Leagues ──────────────────────────────────────────────────────────

    public static readonly IReadOnlyList<string> Leagues = ["Бронзовая", "Серебряная", "Золотая", "Платиновая", "Алмазная"];
    public const int GroupSize = 20;
    public const int Promoted = 5;
    public const int Demoted = 5;
    /// <summary>Only a week's best recordings count, so quality wins over quantity.</summary>
    public const int CountedPerWeek = 5;
    public const int DailyBonus = 20;

    public static int Points(int score, bool daily) => score * 10 + (daily ? DailyBonus : 0);

    public static int WeekPoints(IEnumerable<int> attemptPoints) =>
        attemptPoints.OrderDescending().Take(CountedPerWeek).Sum();

    /// <summary>Monday 00:00 UTC of the week a moment falls in.</summary>
    public static DateTime WeekStart(DateTime utc)
    {
        var day = utc.Date;
        return DateTime.SpecifyKind(day.AddDays(-(((int)day.DayOfWeek + 6) % 7)), DateTimeKind.Utc);
    }

    /// <summary>The league after a finished week: up from the top places, down from the bottom ones when the group
    /// was big enough for a bottom; a member with no points goes down too.</summary>
    public static int NextTier(int tier, int rank, int groupSize, int points)
    {
        if (points > 0 && rank <= Promoted) return Math.Min(tier + 1, Leagues.Count - 1);
        if (points == 0 || (groupSize > Promoted + Demoted && rank > groupSize - Demoted)) return Math.Max(tier - 1, 0);
        return tier;
    }

    /// <summary>Speaker rating: the average of recent scores ×100 plus 10 per level passed.</summary>
    public static int Rating(IReadOnlyCollection<int> recentScores, int levelsPassed) =>
        (recentScores.Count == 0 ? 0 : (int)Math.Round(recentScores.Average() * 100)) + levelsPassed * 10;

    public const int RatingWindow = 10;

    // ── Nicknames ────────────────────────────────────────────────────────

    [GeneratedRegex("^[A-Za-zА-Яа-яЁё0-9_]{3,20}$")]
    private static partial Regex NicknamePattern();

    /// <summary>Word roots a public nickname may not contain. A basic filter; abuse is also reportable by email.</summary>
    private static readonly string[] Banned =
    [
        "хуй", "хуе", "хуё", "пизд", "ебат", "ебан", "ебал", "еблан", "бляд", "блят", "сука", "суки", "мудак", "пидор", "пидар",
        "гандон", "шлюх", "залуп", "дроч", "нацист", "гитлер",
        "fuck", "shit", "bitch", "cunt", "dick", "pussy", "nigg", "fag", "whore", "slut", "nazi", "hitler",
        "admin", "govori", "говори", "модератор", "support",
    ];

    /// <summary>Null when the nickname may be used, otherwise why not.</summary>
    public static string? NicknameProblem(string nickname)
    {
        if (!NicknamePattern().IsMatch(nickname)) return "format";
        var key = NicknameKey(nickname).Replace("_", "");
        // Latin look-alikes are folded to Cyrillic, so "xyй" is caught as "хуй".
        var folded = new string(key.Select(c => c switch
        {
            'a' => 'а',
            'e' => 'е',
            'o' => 'о',
            'p' => 'р',
            'c' => 'с',
            'x' => 'х',
            'y' => 'у',
            'k' => 'к',
            'm' => 'м',
            't' => 'т',
            'b' => 'в',
            'h' => 'н',
            '3' => 'з',
            '0' => 'о',
            _ => c,
        }).ToArray());
        return Banned.Any(b => key.Contains(b) || folded.Contains(b)) ? "banned" : null;
    }

    /// <summary>The form uniqueness is checked on: case and ё/е don't make a different nickname.</summary>
    public static string NicknameKey(string nickname) =>
        nickname.Trim().ToLower(CultureInfo.InvariantCulture).Replace('ё', 'е');
}
