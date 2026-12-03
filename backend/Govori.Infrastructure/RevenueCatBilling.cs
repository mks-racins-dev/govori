using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using Govori.Core;

namespace Govori.Infrastructure;

/// <summary>
/// Reads a user's purchases with RevenueCat's REST API (v1 subscriber endpoint). The app signs in to RevenueCat
/// with our user id, so that id is the RevenueCat app user id. Needs the project's secret API key.
/// </summary>
public class RevenueCatBilling(HttpClient http, string secretKey) : IStoreBilling
{
    public async Task<StoreCustomer> GetCustomerAsync(Guid userId, CancellationToken ct)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, $"https://api.revenuecat.com/v1/subscribers/{userId}");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);
        using var res = await http.SendAsync(req, ct);
        var json = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
            throw new HttpRequestException($"RevenueCat {(int)res.StatusCode}: {json}");
        return Parse(json);
    }

    public static StoreCustomer Parse(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var subscriber = doc.RootElement.GetProperty("subscriber");

        var subscriptions = new List<StoreSubscription>();
        if (subscriber.TryGetProperty("subscriptions", out var subs) && subs.ValueKind == JsonValueKind.Object)
            foreach (var sub in subs.EnumerateObject())
            {
                // A refunded subscription gives nothing, whatever its expiry says.
                if (sub.Value.TryGetProperty("refunded_at", out var refunded) && refunded.ValueKind == JsonValueKind.String)
                    continue;
                subscriptions.Add(new StoreSubscription(sub.Name, Date(sub.Value, "expires_date")));
            }

        var purchases = new List<StorePurchase>();
        if (subscriber.TryGetProperty("non_subscriptions", out var once) && once.ValueKind == JsonValueKind.Object)
            foreach (var product in once.EnumerateObject())
                foreach (var p in product.Value.EnumerateArray())
                    if (p.TryGetProperty("id", out var id) && id.GetString() is { Length: > 0 } transaction)
                        purchases.Add(new StorePurchase(transaction, product.Name));

        return new StoreCustomer(subscriptions, purchases);
    }

    private static DateTime? Date(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String
            ? DateTime.Parse(v.GetString()!, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal)
            : null;
}
