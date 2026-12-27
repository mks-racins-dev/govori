namespace Govori.Core;

/// <summary>
/// What each store product gives. Subscription limits are per calendar month (UTC); the yearly plan gets the same
/// monthly limit as Standard. Google Play reports subscriptions as "product:base-plan", so only the part before
/// the colon is matched.
/// </summary>
public static class Billing
{
    /// <summary>Recordings every account gets once, before any purchase.</summary>
    public const int FreeRecordings = 1;

    public const string PackProduct = "govori_pack10";
    public const int PackRecordings = 10;

    public static readonly IReadOnlyDictionary<string, int> MonthlyLimits = new Dictionary<string, int>
    {
        ["govori_start"] = 8,
        ["govori_stand"] = 30,
        ["govori_ye"] = 30,
        ["govori_prof"] = 70,
        [FounderPlan] = 70,
    };

    /// <summary>
    /// The plan of users who bought the app while it was paid: free for good, with the Pro quota. Not a store
    /// product; it comes from <see cref="User.IsFounder"/> or the Billing:FoundersBefore setting.
    /// </summary>
    public const string FounderPlan = "founder";

    public static string ProductKey(string productId) => productId.Split(':')[0];

    public static int? MonthlyLimit(string? productId) =>
        productId is not null && MonthlyLimits.TryGetValue(ProductKey(productId), out var limit) ? limit : null;

    /// <summary>The usage period a moment falls in, as yyyymm.</summary>
    public static int Month(DateTime utc) => utc.Year * 100 + utc.Month;

    public static DateTime NextMonthStart(DateTime utc) => new DateTime(utc.Year, utc.Month, 1, 0, 0, 0, DateTimeKind.Utc).AddMonths(1);
}

/// <summary>What an attempt took from the user's allowance. Stored as a number, so the values must not change.</summary>
public enum Charge
{
    /// <summary>Nothing: billing is off, the recording was given back, or the attempt is older than this record.</summary>
    None = 0,

    /// <summary>One recording of the subscription's monthly quota.</summary>
    Plan = 1,

    /// <summary>One recording from a bought pack.</summary>
    Pack = 2,

    /// <summary>The free recording.</summary>
    Free = 3,
}

/// <summary>A subscription the store knows of; it may have expired.</summary>
public record StoreSubscription(string ProductId, DateTime? ExpiresAt);

/// <summary>A one-time purchase, such as a pack of recordings.</summary>
public record StorePurchase(string TransactionId, string ProductId);

public record StoreCustomer(IReadOnlyList<StoreSubscription> Subscriptions, IReadOnlyList<StorePurchase> Purchases);

/// <summary>Reads a user's purchases from the store (RevenueCat). Not registered when billing is off.</summary>
public interface IStoreBilling
{
    Task<StoreCustomer> GetCustomerAsync(Guid userId, CancellationToken ct);
}
