using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace Govori.E2ETests;

/// <summary>Nicknames, the topic of the day, levels and leagues, over real HTTP.</summary>
[Collection(ApiTestGroup.Name)]
public class EngagementApiTests(ApiFixture api)
{
    [Fact]
    public async Task Nickname_is_validated_and_unique()
    {
        var a = await api.SignIn();
        var b = await api.SignIn();
        var name = "Tester_" + Guid.NewGuid().ToString("N")[..6];

        Assert.Equal(HttpStatusCode.BadRequest, (await a.PutAsJsonAsync("/me/nickname", new { nickname = "x", showInRankings = true })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await a.PutAsJsonAsync("/me/nickname", new { nickname = name, showInRankings = true })).StatusCode);
        Assert.Equal(name, (await a.GetFromJsonAsync<JsonElement>("/me")).GetProperty("nickname").GetString());

        var check = await b.GetFromJsonAsync<JsonElement>($"/me/nickname/check?value={name.ToUpperInvariant()}");
        Assert.False(check.GetProperty("available").GetBoolean());
        Assert.Equal("taken", check.GetProperty("problem").GetString());
        Assert.Equal(HttpStatusCode.Conflict, (await b.PutAsJsonAsync("/me/nickname", new { nickname = name.ToLowerInvariant(), showInRankings = true })).StatusCode);

        // Saving your own nickname again (e.g. to change the rankings switch) is fine.
        Assert.Equal(HttpStatusCode.NoContent, (await a.PutAsJsonAsync("/me/nickname", new { nickname = name, showInRankings = false })).StatusCode);
    }

    [Fact]
    public async Task Daily_leaderboard_ranks_by_score_and_hides_users_without_nickname()
    {
        var strong = await Named(api, "Strong");
        var weak = await Named(api, "Weak");
        var anonymous = await api.SignIn();

        var daily = await strong.GetFromJsonAsync<JsonElement>("/daily");
        var topicId = daily.GetProperty("topic").GetProperty("id").GetInt32();
        Assert.Equal(topicId, (await weak.GetFromJsonAsync<JsonElement>("/daily")).GetProperty("topic").GetProperty("id").GetInt32());

        api.Evaluator.Score = 10;
        await RecordAndWait(strong, topicId);
        api.Evaluator.Score = 3;
        await RecordAndWait(weak, topicId);
        await RecordAndWait(anonymous, topicId);
        api.Evaluator.Score = 8;

        var view = await weak.GetFromJsonAsync<JsonElement>("/daily");
        Assert.True(view.GetProperty("participants").GetInt32() >= 3);
        var leaders = view.GetProperty("leaders").EnumerateArray().Select(l => l.GetProperty("nickname").GetString()).ToList();
        var strongName = (await strong.GetFromJsonAsync<JsonElement>("/me")).GetProperty("nickname").GetString();
        var weakName = (await weak.GetFromJsonAsync<JsonElement>("/me")).GetProperty("nickname").GetString();
        if (leaders.Contains(weakName)) Assert.True(leaders.IndexOf(strongName) < leaders.IndexOf(weakName));
        Assert.Equal(3, view.GetProperty("mine").GetProperty("score").GetInt32());
        Assert.True(view.GetProperty("me").GetProperty("isMe").GetBoolean());

        var anonView = await anonymous.GetFromJsonAsync<JsonElement>("/daily");
        Assert.Equal(3, anonView.GetProperty("mine").GetProperty("score").GetInt32());
    }

    [Fact]
    public async Task Levels_follow_recordings()
    {
        var http = await api.SignIn();
        var before = await http.GetFromJsonAsync<JsonElement>("/levels");
        Assert.Equal(0, before.GetProperty("passed").GetInt32());
        Assert.Equal(18, before.GetProperty("total").GetInt32());

        await RecordAndWait(http, await TopicId(http)); // passes "first speech"
        await RecordAndWait(http, await TopicId(http)); // the fake gives thought 2/2: passes the next one

        var after = await http.GetFromJsonAsync<JsonElement>("/levels");
        Assert.Equal(2, after.GetProperty("passed").GetInt32());
        var first = after.GetProperty("chapters")[0].GetProperty("levels");
        Assert.Equal("passed", first[1].GetProperty("state").GetString());
        Assert.Equal("current", first[2].GetProperty("state").GetString());
    }

    [Fact]
    public async Task League_needs_a_nickname_and_counts_points()
    {
        var http = await api.SignIn();
        Assert.True((await http.GetFromJsonAsync<JsonElement>("/league")).GetProperty("needsNickname").GetBoolean());

        await SetName(http, "League");
        await RecordAndWait(http, await TopicId(http));

        var league = await http.GetFromJsonAsync<JsonElement>("/league");
        Assert.False(league.GetProperty("needsNickname").GetBoolean());
        Assert.Equal(0, league.GetProperty("tier").GetInt32());
        var me = league.GetProperty("members").EnumerateArray().Single(m => m.GetProperty("isMe").GetBoolean());
        Assert.Equal(80, me.GetProperty("points").GetInt32()); // score 8 × 10
        Assert.True(league.GetProperty("rating").GetInt32() > 0);
        Assert.True(league.GetProperty("groupSize").GetInt32() <= 20);
    }

    [Fact]
    public async Task Founders_carry_their_badge_in_the_league()
    {
        var http = await api.SignIn();
        await SetName(http, "Founder");
        var userId = (await http.GetFromJsonAsync<JsonElement>("/billing")).GetProperty("userId").GetGuid();
        await api.MakeFounder(userId);
        await RecordAndWait(http, await TopicId(http));

        var league = await http.GetFromJsonAsync<JsonElement>("/league");
        var me = league.GetProperty("members").EnumerateArray().Single(m => m.GetProperty("isMe").GetBoolean());
        Assert.Equal("founder", me.GetProperty("badge").GetString());
    }

    [Fact]
    public async Task Achievements_follow_scored_recordings()
    {
        var http = await api.SignIn();
        var before = await http.GetFromJsonAsync<JsonElement>("/achievements");
        Assert.Equal(0, before.GetProperty("earned").GetArrayLength());
        Assert.Equal("rec10", before.GetProperty("next")[0].GetProperty("id").GetString());

        api.Evaluator.Score = 10;
        await RecordAndWait(http, await TopicId(http));
        api.Evaluator.Score = 8;

        var after = await http.GetFromJsonAsync<JsonElement>("/achievements");
        Assert.Equal("first10", after.GetProperty("earned")[0].GetProperty("id").GetString());
        Assert.Equal(1, after.GetProperty("next")[0].GetProperty("done").GetInt32());
    }

    private static async Task<HttpClient> Named(ApiFixture api, string prefix)
    {
        var http = await api.SignIn();
        await SetName(http, prefix);
        return http;
    }

    private static async Task SetName(HttpClient http, string prefix)
    {
        var res = await http.PutAsJsonAsync("/me/nickname", new { nickname = prefix + "_" + Guid.NewGuid().ToString("N")[..6], showInRankings = true });
        Assert.Equal(HttpStatusCode.NoContent, res.StatusCode);
    }

    private static async Task<int> TopicId(HttpClient http) =>
        (await http.GetFromJsonAsync<JsonElement>("/topics/random")).GetProperty("id").GetInt32();

    private static async Task RecordAndWait(HttpClient http, int topicId)
    {
        var file = new ByteArrayContent(Enumerable.Range(0, 4096).Select(i => (byte)i).ToArray());
        file.Headers.ContentType = new("audio/mp4");
        var form = new MultipartFormDataContent
        {
            { file, "audio", "recording.m4a" },
            { new StringContent(topicId.ToString(CultureInfo.InvariantCulture)), "topicId" },
            { new StringContent("60"), "durationSec" },
        };
        var res = await http.PostAsync("/attempts", form);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var id = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        for (var i = 0; i < 100; i++)
        {
            var status = (await http.GetFromJsonAsync<JsonElement>($"/attempts/{id}")).GetProperty("status").GetString();
            if (status == "Done") return;
            Assert.NotEqual("Failed", status);
            await Task.Delay(100);
        }
        throw new TimeoutException("Evaluation did not finish");
    }
}
