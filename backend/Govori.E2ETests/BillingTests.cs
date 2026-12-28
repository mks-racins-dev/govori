using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Govori.Core;
using Govori.Infrastructure;

namespace Govori.E2ETests;

/// <summary>How recordings are counted against the free recording, packs and subscriptions.</summary>
[Collection(ApiTestGroup.Name)]
public class BillingTests(ApiFixture api)
{
    private static readonly StoreCustomer Nothing = new([], []);

    [Fact]
    public async Task Free_user_gets_one_recording_then_402()
    {
        var (http, userId) = await NewUser(Nothing);
        var status = await Status(http);
        Assert.True(status.GetProperty("enabled").GetBoolean());
        Assert.Equal(1, status.GetProperty("remaining").GetInt32());

        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        Assert.Equal(HttpStatusCode.PaymentRequired, await Upload(http));

        status = await Status(http);
        Assert.Equal(0, status.GetProperty("remaining").GetInt32());
        Assert.Equal(0, status.GetProperty("freeLeft").GetInt32());
    }

    [Fact]
    public async Task Deleting_the_free_attempt_does_not_give_it_back()
    {
        var (http, _) = await NewUser(Nothing);
        var res = await http.PostAsync("/attempts", Form(await TopicId(http)));
        var id = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        await WaitUntilDone(http, id);
        Assert.Equal(HttpStatusCode.NoContent, (await http.DeleteAsync($"/attempts/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.PaymentRequired, await Upload(http));
    }

    [Fact]
    public async Task Free_recording_comes_back_once_when_no_speech_was_heard()
    {
        var (http, _) = await NewUser(Nothing);
        api.Transcriber.Next = "";
        try
        {
            var id = await UploadId(http);
            await WaitUntilDone(http, id);
            Assert.Equal(1, (await Status(http)).GetProperty("freeLeft").GetInt32());

            // The free recording is taken again; retrying the silent attempt must not bring back this one too.
            api.Transcriber.Next = null;
            var second = await UploadId(http);
            await WaitUntilDone(http, second);
            Assert.Equal(HttpStatusCode.NoContent, (await http.PostAsync($"/attempts/{id}/retry", null)).StatusCode);
            await WaitUntilDone(http, id);
            Assert.Equal(0, (await Status(http)).GetProperty("freeLeft").GetInt32());
            Assert.Equal(HttpStatusCode.PaymentRequired, await Upload(http));
        }
        finally { api.Transcriber.Next = null; }
    }

    [Fact]
    public async Task Plan_and_pack_recordings_come_back_where_they_came_from_when_no_speech_was_heard()
    {
        var (http, userId) = await NewUser(Nothing);
        api.Store.Set(userId, new([new StoreSubscription("govori_start:monthly", DateTime.UtcNow.AddDays(20))],
            [new StorePurchase("tx-" + userId, Billing.PackProduct)]));
        await http.PostAsync("/billing/sync", null);
        for (var i = 0; i < 7; i++) Assert.Equal(HttpStatusCode.OK, await Upload(http));

        // The plan's eighth and last recording is silent, and so is its retry: one comes back, not two.
        var silent = await SilentUpload(http);
        await http.PostAsync($"/attempts/{silent}/retry", null);
        await WaitUntilDone(http, silent);
        await AssertAllowance(http, usedThisMonth: 7, extra: 10);

        // With the plan used up, a silent recording is taken from the pack and goes back to it.
        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        await SilentUpload(http);
        await AssertAllowance(http, usedThisMonth: 8, extra: 10);
    }

    private async Task<Guid> SilentUpload(HttpClient http)
    {
        // Let earlier uploads finish first: the fake transcriber's answer is shared.
        var attempts = await http.GetFromJsonAsync<JsonElement>("/attempts?take=50");
        foreach (var a in attempts.EnumerateArray()) await WaitUntilDone(http, a.GetProperty("id").GetGuid());
        api.Transcriber.Next = "";
        try
        {
            var id = await UploadId(http);
            await WaitUntilDone(http, id);
            return id;
        }
        finally { api.Transcriber.Next = null; }
    }

    private static async Task AssertAllowance(HttpClient http, int usedThisMonth, int extra)
    {
        var status = await Status(http);
        Assert.Equal(usedThisMonth, status.GetProperty("usedThisMonth").GetInt32());
        Assert.Equal(extra, status.GetProperty("extraRecordings").GetInt32());
        Assert.Equal(1, status.GetProperty("freeLeft").GetInt32());
    }

    [Fact]
    public async Task Free_recording_is_kept_when_the_ai_fails_because_retrying_costs_nothing()
    {
        var (http, _) = await NewUser(Nothing);
        api.Evaluator.FailNext(1);
        var id = await UploadId(http);
        await WaitUntilDone(http, id);
        Assert.Equal(0, (await Status(http)).GetProperty("freeLeft").GetInt32());

        await http.PostAsync($"/attempts/{id}/retry", null);
        await WaitUntilDone(http, id);
        var detail = await http.GetFromJsonAsync<JsonElement>($"/attempts/{id}");
        Assert.Equal("Done", detail.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Free_recording_comes_back_when_the_upload_cannot_be_stored()
    {
        var (http, userId) = await NewUser(Nothing);
        // A file where the user's folder should be makes storing the audio fail.
        Directory.CreateDirectory(api.StoragePath);
        var blocker = Path.Combine(api.StoragePath, userId.ToString());
        await File.WriteAllTextAsync(blocker, "");
        try
        {
            var failed = false;
            try { failed = await Upload(http) == HttpStatusCode.InternalServerError; }
            catch (IOException) { failed = true; } // the test server passes the exception through
            Assert.True(failed);
        }
        finally { File.Delete(blocker); }

        Assert.Equal(1, (await Status(http)).GetProperty("freeLeft").GetInt32());
        Assert.Equal(HttpStatusCode.OK, await Upload(http));
    }

    [Fact]
    public async Task A_pack_is_credited_once_however_often_it_is_synced()
    {
        var (http, userId) = await NewUser(Nothing);
        Assert.Equal(HttpStatusCode.OK, await Upload(http)); // the free one
        api.Store.Set(userId, new([], [new StorePurchase("tx-" + userId, Billing.PackProduct)]));

        await http.PostAsync("/billing/sync", null);
        var status = await (await http.PostAsync("/billing/sync", null)).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(10, status.GetProperty("extraRecordings").GetInt32());

        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        Assert.Equal(9, (await Status(http)).GetProperty("extraRecordings").GetInt32());
    }

    [Fact]
    public async Task Start_plan_gives_its_monthly_quota_then_the_free_recording()
    {
        var (http, userId) = await NewUser(Nothing);
        api.Store.Set(userId, new([new StoreSubscription("govori_start:monthly", DateTime.UtcNow.AddDays(20))], []));
        var status = await (await http.PostAsync("/billing/sync", null)).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("govori_start", status.GetProperty("plan").GetString());
        Assert.Equal(9, status.GetProperty("remaining").GetInt32());

        for (var i = 0; i < 9; i++) Assert.Equal(HttpStatusCode.OK, await Upload(http));
        Assert.Equal(HttpStatusCode.PaymentRequired, await Upload(http));
        Assert.Equal(8, (await Status(http)).GetProperty("usedThisMonth").GetInt32());
    }

    [Fact]
    public async Task A_purchase_the_app_never_synced_is_found_at_upload()
    {
        var (http, userId) = await NewUser(Nothing);
        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        api.Store.Set(userId, new([new StoreSubscription("govori_stand", DateTime.UtcNow.AddDays(30))], []));
        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        Assert.Equal("govori_stand", (await Status(http)).GetProperty("plan").GetString());
    }

    [Fact]
    public async Task An_expired_plan_stops_counting_after_the_store_says_so()
    {
        var (http, userId) = await NewUser(Nothing);
        api.Store.Set(userId, new([new StoreSubscription("govori_prof", DateTime.UtcNow.AddSeconds(2))], []));
        await http.PostAsync("/billing/sync", null);
        await Task.Delay(2500);
        var status = await Status(http);
        Assert.Equal(JsonValueKind.Null, status.GetProperty("plan").ValueKind);
        Assert.Equal(1, status.GetProperty("remaining").GetInt32());
    }

    [Fact]
    public async Task Founders_record_with_the_pro_quota_without_any_purchase()
    {
        var (http, userId) = await NewUser(Nothing);
        await api.MakeFounder(userId);

        var status = await Status(http);
        Assert.Equal(Billing.FounderPlan, status.GetProperty("plan").GetString());
        Assert.Equal(70, status.GetProperty("monthlyLimit").GetInt32());
        Assert.Equal(JsonValueKind.Null, status.GetProperty("planExpiresAt").ValueKind);

        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        Assert.Equal(HttpStatusCode.OK, await Upload(http));
        status = await Status(http);
        Assert.Equal(2, status.GetProperty("usedThisMonth").GetInt32());
        Assert.Equal(1, status.GetProperty("freeLeft").GetInt32()); // the quota is used before the free recording
    }

    [Fact]
    public void RevenueCat_answer_is_read()
    {
        var customer = RevenueCatBilling.Parse("""
            {"subscriber":{
              "subscriptions":{
                "govori_stand:monthly":{"expires_date":"2027-01-02T10:00:00Z","refunded_at":null},
                "govori_prof:monthly":{"expires_date":"2027-01-02T10:00:00Z","refunded_at":"2026-12-01T00:00:00Z"}},
              "non_subscriptions":{"govori_pack10":[{"id":"abc","purchase_date":"2026-12-01T00:00:00Z"}]}}}
            """);
        var sub = Assert.Single(customer.Subscriptions);
        Assert.Equal("govori_stand:monthly", sub.ProductId);
        Assert.Equal(new DateTime(2027, 1, 2, 10, 0, 0, DateTimeKind.Utc), sub.ExpiresAt);
        Assert.Equal(new StorePurchase("abc", "govori_pack10"), Assert.Single(customer.Purchases));
    }

    private async Task<(HttpClient Http, Guid UserId)> NewUser(StoreCustomer customer)
    {
        var http = await api.SignIn();
        var userId = (await Status(http)).GetProperty("userId").GetGuid();
        api.Store.Set(userId, customer);
        return (http, userId);
    }

    private static async Task<JsonElement> Status(HttpClient http) => await http.GetFromJsonAsync<JsonElement>("/billing");

    private static async Task<HttpStatusCode> Upload(HttpClient http) =>
        (await http.PostAsync("/attempts", Form(await TopicId(http)))).StatusCode;

    private static async Task<Guid> UploadId(HttpClient http)
    {
        var res = await http.PostAsync("/attempts", Form(await TopicId(http)));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
    }

    private static async Task<int> TopicId(HttpClient http) =>
        (await http.GetFromJsonAsync<JsonElement>("/topics/random")).GetProperty("id").GetInt32();

    private static async Task WaitUntilDone(HttpClient http, Guid id)
    {
        for (var i = 0; i < 100; i++)
        {
            var status = (await http.GetFromJsonAsync<JsonElement>($"/attempts/{id}")).GetProperty("status").GetString();
            if (status != "Processing") return;
            await Task.Delay(100);
        }
    }

    private static MultipartFormDataContent Form(int topicId)
    {
        var file = new ByteArrayContent(Enumerable.Range(0, 4096).Select(i => (byte)i).ToArray());
        file.Headers.ContentType = new("audio/mp4");
        return new MultipartFormDataContent
        {
            { file, "audio", "recording.m4a" },
            { new StringContent(topicId.ToString(CultureInfo.InvariantCulture)), "topicId" },
            { new StringContent("60"), "durationSec" },
        };
    }
}
