namespace Govori.Core;

public enum AttemptStatus { Recording, Processing, Done, Failed }

public class User
{
    public Guid Id { get; set; }
    public string AppleSub { get; set; } = "";
    public DateTime CreatedAt { get; set; }

    /// <summary>When the user last opened the app (asked for their profile); null before this was tracked.</summary>
    public DateTime? LastSeenAt { get; set; }

    /// <summary>The store product of the active subscription, as last read from the store; null without one.</summary>
    public string? PlanProduct { get; set; }
    public DateTime? PlanExpiresAt { get; set; }

    /// <summary>The month (yyyymm) <see cref="UsedThisMonth"/> counts.</summary>
    public int UsageMonth { get; set; }
    public int UsedThisMonth { get; set; }

    /// <summary>
    /// Free recordings used. Given back only when no speech was heard or the upload failed, never when the
    /// attempt is deleted.
    /// </summary>
    public int FreeUsed { get; set; }

    /// <summary>The account existed while the app was paid: recordings are free for good (<see cref="Billing.FounderPlan"/>).</summary>
    public bool IsFounder { get; set; }

    /// <summary>Recordings bought in packs and not yet used. They don't expire.</summary>
    public int ExtraRecordings { get; set; }

    /// <summary>The public name in rankings; null until the user picks one.</summary>
    public string? Nickname { get; set; }

    /// <summary><see cref="Engagement.NicknameKey"/> of the nickname, unique across users.</summary>
    public string? NicknameKey { get; set; }

    /// <summary>False when the user chose to stay out of the daily leaderboard and leagues.</summary>
    public bool ShowInRankings { get; set; } = true;
}

/// <summary>The topic everyone gets on one UTC day. Stored, so it stays the same if topics change.</summary>
public class DailyTopic
{
    public DateOnly Date { get; set; }
    public int TopicId { get; set; }
    public Topic? Topic { get; set; }
}

/// <summary>
/// A user's place in one week's league: the tier they played in and their group of up to
/// <see cref="Engagement.GroupSize"/>. Created when they first open the league or score in that week.
/// </summary>
public class LeagueMember
{
    public DateTime WeekStart { get; set; }
    public Guid UserId { get; set; }
    public int Tier { get; set; }
    public int Group { get; set; }
    public DateTime JoinedAt { get; set; }
}

/// <summary>A pack purchase already credited, so reading the store again never credits it twice.</summary>
public class CreditPurchase
{
    public string TransactionId { get; set; } = "";
    public Guid UserId { get; set; }
    public string ProductId { get; set; } = "";
    public int Recordings { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class Category
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Description { get; set; } = "";
    public string? Badge { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
}

public class Topic
{
    public int Id { get; set; }
    public string Text { get; set; } = "";
    public int CategoryId { get; set; }
    public Category? Category { get; set; }
    /// <summary>1 easy, 2 medium, 3 hard. Also sets the prep time.</summary>
    public int Difficulty { get; set; }

    /// <summary>Format of the task, e.g. "Если бы…" or "Продайте предмет". Empty for legacy topics.</summary>
    public string Genre { get; set; } = "";

    /// <summary>A speaking technique suggested for this topic, e.g. "Правило трёх". Not scored.</summary>
    public string Technique { get; set; } = "";

    /// <summary>A one-line hint shown during preparation.</summary>
    public string Hint { get; set; } = "";
    public bool IsActive { get; set; } = true;
}

/// <summary>A category the user turned off: its topics are left out of random picks and hidden in lists.</summary>
public class HiddenCategory
{
    public Guid UserId { get; set; }
    public int CategoryId { get; set; }
}

/// <summary>A UI string shown in the app, editable without an app release.</summary>
public class UiText
{
    public string Locale { get; set; } = "ru";
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
    public DateTime UpdatedAt { get; set; }
}

/// <summary>Server-side text such as AI prompts and filler-word lists.</summary>
public class AppSetting
{
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
}

public class Attempt
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public int TopicId { get; set; }
    public Topic? Topic { get; set; }
    public string AudioKey { get; set; } = "";
    public int DurationSec { get; set; }

    /// <summary>The attempt took the user's free recording. Cleared when it is given back, so that happens once.</summary>
    public bool UsedFreeRecording { get; set; }
    public AttemptStatus Status { get; set; }
    public string? Transcript { get; set; }
    public string? FailureReason { get; set; }

    /// <summary>Share of words the transcriber heard confidently (0–1); null when it gave no confidence data.</summary>
    public double? Clarity { get; set; }

    /// <summary>Words heard least confidently, newline-separated.</summary>
    public string? UnclearWords { get; set; }

    /// <summary>Storage key of the spoken AI review; null when it was not generated.</summary>
    public string? ReviewAudioKey { get; set; }

    /// <summary>The text of the spoken review, kept so later reviews can avoid repeating its phrasing.</summary>
    public string? ReviewText { get; set; }
    public DateTime CreatedAt { get; set; }
    public Evaluation? Evaluation { get; set; }
}

public class Evaluation
{
    public Guid AttemptId { get; set; }
    public int Score { get; set; }

    /// <summary>Filler words said; breaks ties on the daily leaderboard. 0 on evaluations made before it was kept.</summary>
    public int FillerCount { get; set; }
    public string Json { get; set; } = "";
}
