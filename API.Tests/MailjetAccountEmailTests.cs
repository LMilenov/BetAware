using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using API.Services.Accounts;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace API.Tests;

public class MailjetAccountEmailTests
{
    private const string ApiKey = "fixture-key";
    private const string SecretKey = "fixture-secret";
    private const string Sender = "sender@example.test";
    private const string Recipient = "recipient@example.test";
    private const string RecoveryRecipient = "recovery@example.test";
    private const string Success = """{"Messages":[{"Status":"success","To":[{"MessageID":4321}]}]}""";
    private static readonly AccountEmailSettings Settings = new(AccountEmailMode.Mailjet,
        "https://client.example.test", null, Sender, null, "BetAware Test", ApiKey, SecretKey);

    [Theory]
    [InlineData(null)]
    [InlineData("<p>Test body</p>")]
    public async Task MapsSingleMessageAndDisablesTracking(string? html)
    {
        const string text = "Keep the exact link:\nhttps://client.example.test/verify-email#userId=a%26b&token=test-token";
        var logger = new RecordingLogger<MailjetAccountEmailTransport>();
        using var client = Client(async (request, ct) =>
        {
            Assert.Equal(HttpMethod.Post, request.Method);
            Assert.Equal("https://api.mailjet.com/v3.1/send", request.RequestUri!.AbsoluteUri);
            Assert.Equal("Basic", request.Headers.Authorization?.Scheme);
            Assert.Equal($"{ApiKey}:{SecretKey}",
                Encoding.ASCII.GetString(Convert.FromBase64String(request.Headers.Authorization!.Parameter!)));
            Assert.Equal("application/json", request.Content!.Headers.ContentType?.MediaType);
            using var json = JsonDocument.Parse(await request.Content.ReadAsStringAsync(ct));
            var message = Assert.Single(json.RootElement.GetProperty("Messages").EnumerateArray());
            Assert.Equal(Sender, message.GetProperty("From").GetProperty("Email").GetString());
            Assert.Equal(Settings.SenderName, message.GetProperty("From").GetProperty("Name").GetString());
            Assert.Equal(Recipient, Assert.Single(message.GetProperty("To").EnumerateArray()).GetProperty("Email").GetString());
            Assert.Equal("Test subject", message.GetProperty("Subject").GetString());
            Assert.Equal(text, message.GetProperty("TextPart").GetString());
            Assert.Equal(html is not null, message.TryGetProperty("HTMLPart", out var htmlPart));
            if (html is not null)
            {
                Assert.Equal(html, htmlPart.GetString());
            }
            Assert.Equal("disabled", message.GetProperty("TrackClicks").GetString());
            Assert.Equal("disabled", message.GetProperty("TrackOpens").GetString());
            return Response(HttpStatusCode.OK, Success);
        });

        await new MailjetAccountEmailTransport(client, Settings, logger)
            .SendAsync(new AccountEmail(Recipient, "Test subject", text, html), CancellationToken.None);
        var logged = await logger.Messages.Reader.ReadAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Contains("HTTP 200, message ID 4321", logged);
        Assert.DoesNotContain("test-token", logged);
        Assert.DoesNotContain(Recipient, logged);
    }

    [Theory]
    [InlineData(400, "mj-0002", "Invalid message payload.")]
    [InlineData(401, "mj-0015", "API credentials rejected.")]
    [InlineData(403, "send-0008", "Sender not authorized.")]
    [InlineData(429, "mj-9999", "Provider rate limit reached.")]
    [InlineData(503, "mj-9999", "Provider service error.")]
    public async Task ReportsHttpErrorsWithoutRetryOrProviderFreeText(int status, string code, string reason)
    {
        const string errorId = "06df1144-c6f3-4ca7-8885-7ec5d4344113";
        var count = 0;
        using var client = Client((_, _) =>
        {
            count++;
            return Task.FromResult(Response((HttpStatusCode)status, JsonSerializer.Serialize(new
            {
                ErrorCode = code, ErrorIdentifier = errorId, ErrorMessage = $"{SecretKey} {Recipient}"
            })));
        });

        var failure = await Assert.ThrowsAsync<MailjetDeliveryException>(() => Send(client));
        Assert.Equal((HttpStatusCode)status, failure.StatusCode);
        Assert.Equal(code, failure.ProviderCode);
        Assert.Equal(Guid.Parse(errorId), failure.ErrorId);
        Assert.Equal(reason, failure.Message);
        Assert.Equal(1, count);
    }

    [Theory]
    [InlineData("""{"Messages":[{"Status":"error","Errors":[{"ErrorCode":"send-0008"}]}]}""", "send-0008")]
    [InlineData("""{"Messages":[{"Status":"error","Errors":[{"ErrorCode":"secret@example.test","ErrorIdentifier":"private"}]}]}""", null)]
    [InlineData("""{"Messages":[{"Status":"unknown"}]}""", null)]
    [InlineData("""{"Messages":[{"Status":"success"},{"Status":"error"}]}""", null)]
    [InlineData("""{"Messages":[null]}""", null)]
    [InlineData("""{"Messages":[]}""", null)]
    [InlineData("""{"Messages":{}}""", null)]
    [InlineData("not json", null)]
    public async Task RejectsHttp200WithoutOneSuccessfulMessage(string body, string? code)
    {
        using var client = Client((_, _) => Task.FromResult(Response(HttpStatusCode.OK, body)));
        var failure = await Assert.ThrowsAsync<MailjetDeliveryException>(() => Send(client));
        Assert.Equal(HttpStatusCode.OK, failure.StatusCode);
        Assert.Equal(code, failure.ProviderCode);
        Assert.Null(failure.ErrorId);
        Assert.DoesNotContain("secret@example.test", failure.ToString());
    }

    [Fact]
    public async Task TimeoutCancelsTheRequestWithoutRetry()
    {
        var calls = 0;
        using var client = Client(async (_, ct) =>
        {
            calls++;
            await Task.Delay(Timeout.InfiniteTimeSpan, ct);
            throw new InvalidOperationException("Request was expected to be cancelled.");
        });
        client.Timeout = TimeSpan.FromMilliseconds(100);

        var failure = await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Send(client));
        Assert.IsType<TimeoutException>(failure.InnerException);
        Assert.Equal(1, calls);
    }

    [Theory]
    [InlineData("Sender", null)]
    [InlineData("Sender", "invalid sender")]
    [InlineData("SenderName", "Invalid\nSender")]
    [InlineData("MailjetApiKey", null)]
    [InlineData("MailjetApiKey", "separated:key")]
    [InlineData("MailjetSecretKey", null)]
    [InlineData("MailjetSecretKey", "bad key")]
    public void InvalidConfigurationFailsWithSafeStartupError(string property, string? value)
    {
        var builder = MailjetBuilder("Production");
        builder.Configuration[$"AccountEmail:{property}"] = value;
        var failure = Assert.Throws<InvalidOperationException>(() => AccountEmailSettings.Configure(builder));
        Assert.Equal("Mailjet sender, API key and secret key must be configured.", failure.Message);
    }

    [Theory]
    [InlineData("Production", "Production transactional email requires persistent encrypted account keys.")]
    [InlineData("Testing", "AccountEmail:Mode is unsupported in this environment.")]
    [InlineData("Development", "AccountEmail:Mode is unsupported in this environment.")]
    public void MailjetRequiresEncryptedPersistenceAndCannotSendInLocalTestModes(string environment, string message)
    {
        var builder = MailjetBuilder(environment);
        Assert.Equal(message, Assert.Throws<InvalidOperationException>(() => AccountEmailSettings.Configure(builder)).Message);
    }

    [Fact]
    public async Task QueuePreservesIdentityLinksAndContinuesAfterSafeProviderWarning()
    {
        var requests = Channel.CreateUnbounded<JsonElement>();
        var workerLogs = new RecordingLogger<AccountEmailWorker>();
        var calls = 0;
        using var transportClient = Client(async (request, ct) =>
        {
            using var json = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(ct));
            var first = ++calls == 1;
            await requests.Writer.WriteAsync(json.RootElement.GetProperty("Messages")[0].Clone(), ct);
            return first
                ? Response(HttpStatusCode.Forbidden, JsonSerializer.Serialize(new
                {
                    ErrorCode = "send-0008",
                    ErrorMessage = $"{SecretKey} {Recipient} https://client.example.test/#token=private-fragment"
                }))
                : Response(HttpStatusCode.OK, Success);
        });
        await using var app = await AccountLockoutTests.StartAsync(builder =>
        {
            builder.Configuration["AccountEmail:Mode"] = "Pickup";
            builder.Configuration["AccountEmail:PickupDirectory"] = Path.GetTempPath();
            builder.Configuration["AccountEmail:FrontendOrigin"] = Settings.Origin;
            builder.Services.AddSingleton<ILogger<AccountEmailWorker>>(workerLogs);
            builder.Services.AddSingleton<IAccountEmailTransport>(
                new MailjetAccountEmailTransport(transportClient, Settings, NullLogger<MailjetAccountEmailTransport>.Instance));
        });
        var verified = await AccountLockoutTests.CreateUserAsync(app, RecoveryRecipient);
        verified.EmailConfirmed = true;
        using var client = app.GetTestClient();
        using var registration = await client.PostAsJsonAsync("/api/account/register",
            new { email = Recipient, password = AccountLockoutTests.Password, displayName = "Mailjet Test" });
        Assert.Equal(HttpStatusCode.OK, registration.StatusCode);

        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var verification = await requests.Reader.ReadAsync(deadline.Token);
        AssertIdentityLink(verification, Recipient, "/verify-email");
        var warning = await workerLogs.Messages.Reader.ReadAsync(deadline.Token);
        Assert.Contains("HTTP 403, code send-0008", warning);
        Assert.DoesNotContain(Recipient, warning);
        Assert.DoesNotContain(SecretKey, warning);
        Assert.DoesNotContain("private-fragment", warning);

        using var forgot = await client.PostAsJsonAsync("/api/account/forgot-password", new { email = RecoveryRecipient });
        Assert.Equal(HttpStatusCode.Accepted, forgot.StatusCode);
        var recovery = await requests.Reader.ReadAsync(deadline.Token);
        AssertIdentityLink(recovery, RecoveryRecipient, "/reset-password");
        Assert.Equal(2, calls);
    }

    private static void AssertIdentityLink(JsonElement message, string recipient, string path)
    {
        Assert.Equal(recipient, message.GetProperty("To")[0].GetProperty("Email").GetString());
        var line = Assert.Single(message.GetProperty("TextPart").GetString()!.Split('\n'),
            value => value.StartsWith("https://", StringComparison.Ordinal));
        var link = new Uri(line);
        Assert.Equal("client.example.test", link.Host);
        Assert.Equal(path, link.AbsolutePath);
        Assert.Empty(link.Query);
        Assert.Matches(@"^#userId=[^&]+&token=[A-Za-z0-9_-]+$", link.Fragment);
        Assert.Equal("disabled", message.GetProperty("TrackClicks").GetString());
    }

    private static WebApplicationBuilder MailjetBuilder(string environment)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["AccountEmail:Mode"] = "Mailjet",
            ["AccountEmail:FrontendOrigin"] = Settings.Origin,
            ["AccountEmail:Sender"] = Sender,
            ["AccountEmail:MailjetApiKey"] = ApiKey,
            ["AccountEmail:MailjetSecretKey"] = SecretKey
        });
        return builder;
    }

    private static Task Send(HttpClient client) =>
        new MailjetAccountEmailTransport(client, Settings, NullLogger<MailjetAccountEmailTransport>.Instance)
            .SendAsync(new AccountEmail(Recipient, "Test", "Test message"), CancellationToken.None);

    private static HttpResponseMessage Response(HttpStatusCode code, string body) =>
        new(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static HttpClient Client(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) =>
        new(new StubHandler(send));

    private sealed class StubHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            send(request, cancellationToken);
    }

    private sealed class RecordingLogger<T> : ILogger<T>
    {
        internal Channel<string> Messages { get; } = Channel.CreateUnbounded<string>();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Messages.Writer.TryWrite(formatter(state, exception));
    }
}
