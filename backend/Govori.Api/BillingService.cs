using System.Security.Claims;
using Govori.Core;
using Govori.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Govori.Api;

/// <param name="Enabled">False when no store is configured: recordings are then not limited and the app shows no paywall.</param>
/// <param name="Remaining">Recordings the user can make now: the month's subscription quota left, packs and the free one.</param>
public record BillingStatus(
    bool Enabled, Guid UserId, string? Plan, DateTime? PlanExpiresAt, int? MonthlyLimit, int UsedThisMonth,
    int ExtraRecordings, int FreeLeft, int Remaining, DateTime ResetsAt);

/// <summary>
/// Counts recordings against the user's subscription, packs and free recording. The store is read on demand:
/// after a purchase (the app asks for a sync) and when the stored subscription has run out (a renewal or a
/// cancellation), so no webhook is needed.
/// </summary>
public class BillingService(GovoriDbContext db, ILogger<BillingService> log, IConfiguration config, IStoreBilling? store = null)
{
    /// <summary>Accounts created before this moment bought the paid app and are founders. Set it to when the app
    /// became free; the migration that added founders also marks every account that existed then.</summary>
    private readonly DateTime? _foundersBefore = DateTime.TryParse(config["Billing:FoundersBefore"],
        System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.AdjustToUniversal | System.Globalization.DateTimeStyles.AssumeUniversal, out var d) ? d : null;

    private bool IsFounder(User u) => u.IsFounder || u.CreatedAt < _foundersBefore;

    /// <summary>The plan that counts now and its monthly quota: founder, an active subscription, or none.</summary>
    private (string? Plan, int? Limit) ActivePlan(User u, DateTime now)
    {
        if (IsFounder(u)) return (Billing.FounderPlan, Billing.MonthlyLimit(Billing.FounderPlan));
        var product = u.PlanExpiresAt > now ? u.PlanProduct : null;
        return (product, Billing.MonthlyLimit(product));
    }

    /// <summary>Stored for a subscription the store gives no expiry for.</summary>
    private static readonly DateTime Forever = new(9999, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    public bool Enabled => store is not null;

    /// <summary>The badge shown next to each user's nickname: "founder", their active plan, or none.</summary>
    public async Task<Dictionary<Guid, string>> BadgesAsync(ICollection<Guid> userIds, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var users = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToListAsync(ct);
        return users.Select(u => (u.Id, Badge: ActivePlan(u, now).Plan))
            .Where(b => b.Badge is not null).ToDictionary(b => b.Id, b => b.Badge!);
    }

    public async Task<BillingStatus> StatusAsync(Guid userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct);
        if (Enabled && user.PlanExpiresAt is { } expires && expires <= DateTime.UtcNow)
        {
            await TrySyncAsync(userId, ct);
            user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct);
        }
        return ToStatus(user);
    }

    /// <summary>Reads the user's purchases from the store and stores the active plan and any new packs.</summary>
    public async Task<BillingStatus> SyncAsync(Guid userId, CancellationToken ct)
    {
        if (store is null) return await StatusAsync(userId, ct);
        var customer = await store.GetCustomerAsync(userId, ct);
        var now = DateTime.UtcNow;

        // Of several active subscriptions (an upgrade mid-period), the biggest quota wins.
        var plan = customer.Subscriptions
            .Where(s => Billing.MonthlyLimit(s.ProductId) is not null && (s.ExpiresAt is null || s.ExpiresAt > now))
            .OrderByDescending(s => Billing.MonthlyLimit(s.ProductId))
            .FirstOrDefault();
        await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s
            .SetProperty(u => u.PlanProduct, plan == null ? null : Billing.ProductKey(plan.ProductId))
            .SetProperty(u => u.PlanExpiresAt, plan == null ? null : plan.ExpiresAt ?? Forever), ct);

        var packs = customer.Purchases.Where(p => Billing.ProductKey(p.ProductId) == Billing.PackProduct).ToList();
        if (packs.Count > 0)
        {
            var ids = packs.Select(p => p.TransactionId).ToList();
            var credited = await db.CreditPurchases.Where(c => ids.Contains(c.TransactionId)).Select(c => c.TransactionId).ToListAsync(ct);
            // One statement records the purchase and adds its recordings, so they can't come apart; a purchase
            // already recorded (another sync at the same moment) adds nothing.
            foreach (var pack in packs.Where(p => !credited.Contains(p.TransactionId)))
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    WITH ins AS (
                        INSERT INTO "CreditPurchases" ("TransactionId", "UserId", "ProductId", "Recordings", "CreatedAt")
                        VALUES ({pack.TransactionId}, {userId}, {pack.ProductId}, {Billing.PackRecordings}, {now})
                        ON CONFLICT DO NOTHING RETURNING 1)
                    UPDATE "Users" SET "ExtraRecordings" = "ExtraRecordings" + {Billing.PackRecordings}
                    WHERE "Id" = {userId} AND EXISTS (SELECT 1 FROM ins)
                    """, ct);
        }
        return ToStatus(await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct));
    }

    /// <summary>
    /// Takes one recording from the user's allowance: the subscription's monthly quota first, then packs, then
    /// the free recording. Each step is one conditional update, so two uploads at once can't both take the last one.
    /// Returns what it was taken from, or null when nothing is left.
    /// </summary>
    public async Task<Charge?> ChargeAsync(Guid userId, CancellationToken ct)
    {
        if (store is null) return Charge.None;
        var user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct);
        var now = DateTime.UtcNow;
        // No active plan stored: the store is asked first, which also catches a purchase whose sync from the
        // app never arrived. Founders need no store.
        if (!IsFounder(user) && (user.PlanExpiresAt is not { } expires || expires <= now))
        {
            await TrySyncAsync(userId, ct);
            user = await db.Users.AsNoTracking().FirstAsync(u => u.Id == userId, ct);
        }

        var month = Billing.Month(now);
        if (ActivePlan(user, now).Limit is { } limit)
        {
            var taken = await db.Users
                .Where(u => u.Id == userId && u.UsageMonth != month)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.UsageMonth, month).SetProperty(u => u.UsedThisMonth, 1), ct);
            if (taken == 0)
                taken = await db.Users
                    .Where(u => u.Id == userId && u.UsageMonth == month && u.UsedThisMonth < limit)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.UsedThisMonth, u => u.UsedThisMonth + 1), ct);
            if (taken > 0) return Charge.Plan;
        }

        if (await db.Users.Where(u => u.Id == userId && u.ExtraRecordings > 0)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.ExtraRecordings, u => u.ExtraRecordings - 1), ct) > 0)
            return Charge.Pack;

        return await db.Users.Where(u => u.Id == userId && u.FreeUsed < Billing.FreeRecordings)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.FreeUsed, u => u.FreeUsed + 1), ct) > 0
            ? Charge.Free
            : null;
    }

    /// <summary>
    /// Gives the attempt's recording back to where it was taken from. Clearing the attempt's mark and changing the
    /// allowance are one transaction, so processing the attempt again never gives it back twice.
    /// </summary>
    public async Task RefundAsync(Attempt attempt, CancellationToken ct)
    {
        var charge = attempt.ChargedTo;
        if (charge == Charge.None) return;
        // A transaction of our own has to run inside the retry strategy the context is set up with.
        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var cleared = await db.Attempts.Where(a => a.Id == attempt.Id && a.ChargedTo == charge)
                .ExecuteUpdateAsync(s => s.SetProperty(a => a.ChargedTo, Charge.None), ct);
            if (cleared > 0) await GiveBackAsync(attempt.UserId, charge, attempt.CreatedAt, ct);
            await tx.CommitAsync(ct);
        });
    }

    /// <summary>Returns one recording to the allowance. Call it directly only when no attempt was saved.</summary>
    /// <param name="chargedAt">When it was taken: a quota that has started a new month since then is left alone.</param>
    public async Task GiveBackAsync(Guid userId, Charge charge, DateTime chargedAt, CancellationToken ct)
    {
        var user = db.Users.Where(u => u.Id == userId);
        var month = Billing.Month(chargedAt);
        switch (charge)
        {
            case Charge.Plan:
                await user.Where(u => u.UsageMonth == month && u.UsedThisMonth > 0)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.UsedThisMonth, u => u.UsedThisMonth - 1), ct);
                break;
            case Charge.Pack:
                await user.ExecuteUpdateAsync(s => s.SetProperty(u => u.ExtraRecordings, u => u.ExtraRecordings + 1), ct);
                break;
            case Charge.Free:
                await user.Where(u => u.FreeUsed > 0)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.FreeUsed, u => u.FreeUsed - 1), ct);
                break;
        }
    }

    /// <summary>A store outage must not lock the user out: the stored state is kept and used.</summary>
    private async Task TrySyncAsync(Guid userId, CancellationToken ct)
    {
        try
        {
            await SyncAsync(userId, ct);
        }
        catch (Exception e) when (e is HttpRequestException or System.Text.Json.JsonException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            log.LogWarning(e, "Could not read purchases of {UserId} from the store", userId);
        }
    }

    private BillingStatus ToStatus(User u)
    {
        var now = DateTime.UtcNow;
        var (active, limit) = ActivePlan(u, now);
        var used = u.UsageMonth == Billing.Month(now) ? u.UsedThisMonth : 0;
        var freeLeft = Math.Max(Billing.FreeRecordings - u.FreeUsed, 0);
        var remaining = Math.Max((limit ?? 0) - used, 0) + u.ExtraRecordings + freeLeft;
        var expires = active is null || active == Billing.FounderPlan ? null : u.PlanExpiresAt;
        return new BillingStatus(Enabled, u.Id, active, expires, limit, used,
            u.ExtraRecordings, freeLeft, remaining, Billing.NextMonthStart(now));
    }
}

public static class BillingEndpoints
{
    public static void MapBillingEndpoints(this WebApplication app)
    {
        var g = app.MapGroup("/billing").RequireAuthorization();
        g.MapGet("/", (ClaimsPrincipal user, BillingService billing, CancellationToken ct) => billing.StatusAsync(user.UserId(), ct));

        // Called by the app after a purchase or "restore purchases".
        g.MapPost("/sync", async (ClaimsPrincipal user, BillingService billing, ILogger<BillingService> log, CancellationToken ct) =>
        {
            try
            {
                return Results.Ok(await billing.SyncAsync(user.UserId(), ct));
            }
            catch (HttpRequestException e)
            {
                log.LogError(e, "Store sync failed");
                return Results.StatusCode(StatusCodes.Status502BadGateway);
            }
        });
    }
}
