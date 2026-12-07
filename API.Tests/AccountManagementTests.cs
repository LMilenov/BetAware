using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using API.Data;
using API.Entities;
using API.Security;
using API.Services.Accounts;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace API.Tests;

public class AccountManagementTests
{
    private const string OriginalPassword = AccountLockoutTests.Password;
    private const string NextPassword = "Synthetic-next-2!";
    private const string Endpoint = "/api/account/";
    private const string Email = "account@example.test";

    [Fact]
    public async Task RecoveryAcceptanceIsIdenticalAndOnlyVerifiedUsersReceiveEmail()
    {
        var mail = new TestEmailTransport();
        await using var app = await StartAsync(mail);
        await AccountLockoutTests.CreateUserAsync(app, "historical@example.test");
        var verified = await AccountLockoutTests.CreateUserAsync(app, Email);
        verified.EmailConfirmed = true;
        using var client = app.GetTestClient();

        var replies = new List<string>();
        foreach (var address in new[] { "unknown@example.test", "historical@example.test", Email })
        {
            using var response = await PostAsync(client, "forgot-password", new { email = address }, HttpStatusCode.Accepted);
            Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
            replies.Add(await response.Content.ReadAsStringAsync());
        }

        Assert.Single(replies.Distinct());
        var message = await mail.ReadAsync();
        Assert.Equal(Email, message.Recipient);
        Assert.Contains("30 minutes", message.Text);
        Assert.Contains("https://client.example.test/reset-password#", message.Text);
        Assert.False(mail.HasMessage);
    }

    [Fact]
    public async Task RegistrationAndResendUseIdentityConfirmationAndCurrentPasswordProof()
    {
        var clock = new TestClock();
        var mail = new TestEmailTransport();
        await using var app = await StartAsync(mail, builder => builder.Services.AddSingleton<TimeProvider>(clock));
        using var client = app.GetTestClient();
        var registration = new { email = Email, password = OriginalPassword, displayName = "Initial name" };
        using var first = await PostAsync(client, "register", registration, HttpStatusCode.OK);
        using var duplicate = await PostAsync(client, "register", registration, HttpStatusCode.OK);
        Assert.Equal(await first.Content.ReadAsStringAsync(), await duplicate.Content.ReadAsStringAsync());

        var firstLink = Link(await mail.ReadAsync());
        // Unverified users retain normal sign-in and ownership. Only recovery is withheld.
        using var session = await SignInAsync(app, Email);
        Assert.False((await ProfileAsync(session)).GetProperty("emailVerified").GetBoolean());
        using var initialResend = await PostAsync(client, "resend-verification", new { email = Email.ToUpperInvariant() }, HttpStatusCode.Accepted);
        Assert.False(mail.HasMessage);
        clock.Now += TimeSpan.FromMinutes(2);
        using var secondResend = await PostAsync(client, "resend-verification", new { email = Email }, HttpStatusCode.Accepted);
        var resent = Link(await mail.ReadAsync());
        var wrong = new { resent.UserId, resent.Token, currentPassword = "Other-password-8!" };
        using var wrongPassword = await PostAsync(client, "confirm-email", wrong, HttpStatusCode.BadRequest);
        Assert.False((await ProfileAsync(session)).GetProperty("emailVerified").GetBoolean());

        using var valid = await PostAsync(client, "confirm-email",
            new { resent.UserId, resent.Token, currentPassword = OriginalPassword }, HttpStatusCode.NoContent);
        Assert.True((await ProfileAsync(session)).GetProperty("emailVerified").GetBoolean());
        using var replay = await PostAsync(client, "confirm-email",
            new { firstLink.UserId, firstLink.Token, currentPassword = OriginalPassword }, HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task ResetRejectsCrossAccountPurposeModificationAndReplayAndRevokesOtherDevices()
    {
        var mail = new TestEmailTransport();
        await using var app = await StartAsync(mail);
        var user = await AccountLockoutTests.CreateUserAsync(app, Email);
        user.EmailConfirmed = true;
        var other = await AccountLockoutTests.CreateUserAsync(app, "other@example.test");
        other.EmailConfirmed = true;
        using var anonymous = app.GetTestClient();
        using var deviceA = await SignInAsync(app, Email);
        using var deviceB = await SignInAsync(app, Email);
        Assert.NotEqual(deviceA.DefaultRequestHeaders.Authorization, deviceB.DefaultRequestHeaders.Authorization);
        using var otherSession = await SignInAsync(app, other.Email!);
        using var accepted = await PostAsync(anonymous, "forgot-password", new { email = Email }, HttpStatusCode.Accepted);
        var link = Link(await mail.ReadAsync());

        using var wrongUser = await PostAsync(anonymous, "reset-password",
            new { userId = other.Id, link.Token, newPassword = NextPassword }, HttpStatusCode.BadRequest);
        using var damaged = await PostAsync(anonymous, "reset-password",
            new { link.UserId, token = (link.Token[0] == 'A' ? "B" : "A") + link.Token[1..], newPassword = NextPassword }, HttpStatusCode.BadRequest);
        using var wrongPurpose = await PostAsync(anonymous, "reset-password",
            new { link.UserId, token = await GenerateAsync(app, user, verify: true), newPassword = NextPassword }, HttpStatusCode.BadRequest);
        using var unchanged = await PostAsync(anonymous, "reset-password",
            new { link.UserId, link.Token, newPassword = OriginalPassword }, HttpStatusCode.BadRequest);
        using var invalidPolicy = await PostAsync(anonymous, "reset-password",
            new { link.UserId, link.Token, newPassword = "short" }, HttpStatusCode.BadRequest);

        var operation = new { link.UserId, link.Token, newPassword = NextPassword };
        using var valid = await PostAsync(anonymous, "reset-password", operation, HttpStatusCode.NoContent);
        Assert.Equal("", await valid.Content.ReadAsStringAsync());
        Assert.False(valid.Headers.Contains("Set-Cookie"));
        Assert.Contains("password was changed", (await mail.ReadAsync()).Subject);
        using var replay = await PostAsync(anonymous, "reset-password", operation, HttpStatusCode.BadRequest);
        await AssertProfileStatusAsync(deviceA, HttpStatusCode.Unauthorized);
        await AssertProfileStatusAsync(deviceB, HttpStatusCode.Unauthorized);
        await AssertProfileStatusAsync(otherSession, HttpStatusCode.OK);
        using var oldLogin = await PostAsync(anonymous, "login", new { email = Email, password = OriginalPassword }, HttpStatusCode.Unauthorized);
        using var newSession = await SignInAsync(app, Email, NextPassword);
        await AssertProfileStatusAsync(newSession, HttpStatusCode.OK);
    }

    [Theory]
    [InlineData(false, 29, HttpStatusCode.NoContent)]
    [InlineData(false, 31, HttpStatusCode.BadRequest)]
    [InlineData(true, 59, HttpStatusCode.NoContent)]
    [InlineData(true, 61, HttpStatusCode.BadRequest)]
    public async Task ActualIdentityProvidersEnforceIndependentTokenLifetimes(bool verification, int minutes, HttpStatusCode expected)
    {
        await using var app = await StartAsync(new TestEmailTransport(), builder =>
            builder.Configuration["AccountEmail:VerificationLifetimeHours"] = "1");
        var user = await AccountLockoutTests.CreateUserAsync(app, Email);
        user.EmailConfirmed = !verification;
        using var client = app.GetTestClient();

        var issued = await GenerateAsync(app, user, verification);
        var purpose = verification ? "BetAware.EmailVerification.v1" : "BetAware.PasswordRecovery.v1";
        var protection = app.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector(purpose);
        var payload = protection.Unprotect(Convert.FromBase64String(Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(issued))));
        var issuedAt = BinaryPrimitives.ReadInt64LittleEndian(payload);
        BinaryPrimitives.WriteInt64LittleEndian(payload, issuedAt - TimeSpan.FromMinutes(minutes).Ticks);
        var aged = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(Convert.ToBase64String(protection.Protect(payload))));

        using var response = await PostAsync(client, verification ? "confirm-email" : "reset-password",
            new { userId = user.Id, token = aged, currentPassword = OriginalPassword, newPassword = NextPassword }, expected);
    }

    [Fact]
    public async Task ProfileWritesAreScopedToTheCallerAndValidateDisplayName()
    {
        await using var app = await StartAsync(new TestEmailTransport());
        var other = await AccountLockoutTests.CreateUserAsync(app, "other@example.test");
        var user = await AccountLockoutTests.CreateUserAsync(app, Email);
        using var anonymous = app.GetTestClient();
        using var client = await SignInAsync(app, Email);
        await AssertProfileStatusAsync(anonymous, HttpStatusCode.Unauthorized);

        foreach (var name in new[] { "  ", new string('x', 81), "bad\nname" })
        {
            using var result = await client.PutAsJsonAsync(Endpoint + "profile", new { displayName = name });
            Assert.Equal(HttpStatusCode.BadRequest, result.StatusCode);
        }
        using var update = await client.PutAsJsonAsync(Endpoint + "profile", new
        {
            displayName = "  <strong>New name</strong>  ", other.Id, email = other.Email, emailVerified = true, role = "Admin"
        });
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        var profile = await ProfileAsync(client);
        Assert.Equal("<strong>New name</strong>", profile.GetProperty("displayName").GetString());
        Assert.Equal(Email, profile.GetProperty("email").GetString());
        Assert.False(profile.GetProperty("emailVerified").GetBoolean());
        Assert.Equal("Test User", other.DisplayName);
        Assert.NotEqual(other.DisplayName, user.DisplayName);
    }

    [Fact]
    public async Task PasswordChangeRequiresOldPasswordAndRevokesBothSignedInSessions()
    {
        await using var app = await StartAsync(new TestEmailTransport());
        await AccountLockoutTests.CreateUserAsync(app, Email);
        using var anonymous = app.GetTestClient();
        using var first = await SignInAsync(app, Email);
        using var second = await SignInAsync(app, Email);
        var valid = new { currentPassword = OriginalPassword, newPassword = NextPassword };
        using var unauthenticated = await PostAsync(anonymous, "change-password", valid, HttpStatusCode.Unauthorized);
        using var wrong = await PostAsync(first, "change-password",
            new { currentPassword = "Wrong-current-2!", newPassword = NextPassword }, HttpStatusCode.BadRequest);
        await AssertProfileStatusAsync(second, HttpStatusCode.OK);

        using var changed = await PostAsync(first, "change-password", valid, HttpStatusCode.NoContent);
        await AssertProfileStatusAsync(first, HttpStatusCode.Unauthorized);
        await AssertProfileStatusAsync(second, HttpStatusCode.Unauthorized);
        using var old = await PostAsync(anonymous, "login", new { email = Email, password = OriginalPassword }, HttpStatusCode.Unauthorized);
        using var fresh = await SignInAsync(app, Email, NextPassword);
        await AssertProfileStatusAsync(fresh, HttpStatusCode.OK);
    }

    [Fact]
    public async Task PublicQuotaAndPasswordGuessBudgetAreEnforced()
    {
        await using var app = await StartAsync(new TestEmailTransport());
        await AccountLockoutTests.CreateUserAsync(app, Email);
        using var client = app.GetTestClient();
        for (var index = 0; index < 10; index++)
        {
            using var response = await PostAsync(client, "forgot-password",
                new { email = $"{index}@example.test" }, HttpStatusCode.Accepted);
        }
        using var limited = await PostAsync(client, "resend-verification", new { email = Email }, HttpStatusCode.TooManyRequests);
        Assert.Equal("application/problem+json", limited.Content.Headers.ContentType?.MediaType);

        using var session = await SignInAsync(app, Email);
        var change = new { currentPassword = "Incorrect-2!", newPassword = NextPassword };
        for (var index = 0; index < 5; index++)
        {
            using var response = await PostAsync(session, "change-password", change, HttpStatusCode.BadRequest);
        }
        using var throttled = await PostAsync(session, "change-password", change, HttpStatusCode.TooManyRequests);
        await AssertProfileStatusAsync(session, HttpStatusCode.OK);
    }

    [Fact]
    public async Task ProviderFailureDoesNotDiscloseAccountOrStopQueue()
    {
        var mail = new TestEmailTransport { FailedRecipient = Email };
        await using var app = await StartAsync(mail);
        (await AccountLockoutTests.CreateUserAsync(app, Email)).EmailConfirmed = true;
        (await AccountLockoutTests.CreateUserAsync(app, "works@example.test")).EmailConfirmed = true;
        using var client = app.GetTestClient();

        using var failed = await PostAsync(client, "forgot-password", new { email = Email }, HttpStatusCode.Accepted);
        using var good = await PostAsync(client, "forgot-password", new { email = "works@example.test" }, HttpStatusCode.Accepted);
        Assert.Equal(await failed.Content.ReadAsStringAsync(), await good.Content.ReadAsStringAsync());
        Assert.Equal("works@example.test", (await mail.ReadAsync()).Recipient);
    }

    [Fact]
    public async Task EmailDisabledByDefaultDoesNotChangeExistingAccountAccess()
    {
        await using var app = await AccountLockoutTests.StartAsync();
        var user = await AccountLockoutTests.CreateUserAsync(app, Email);
        user.EmailConfirmed = true;
        using var client = app.GetTestClient();
        using var request = await PostAsync(client, "forgot-password", new { email = Email }, HttpStatusCode.Accepted);
        using var reset = await PostAsync(client, "reset-password",
            new { userId = user.Id, token = await GenerateAsync(app, user, false), newPassword = NextPassword }, HttpStatusCode.BadRequest);
        using var session = await SignInAsync(app, Email);
        await AssertProfileStatusAsync(session, HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("Binary", "valid", true)]
    [InlineData("Base64", "valid", true)]
    [InlineData("Base64", "wrong-password", false)]
    [InlineData("Binary", "wrong-password", false)]
    [InlineData("Base64", "malformed", false)]
    [InlineData("Base64", "missing-file", false)]
    [InlineData("Base64", "missing-password", false)]
    [InlineData("Base64", "public-only", false)]
    [InlineData("Base64", "small-key", false)]
    [InlineData("Base64", "too-large", false)]
    [InlineData("Pem", "valid", false)]
    public async Task KeyCertificateConfigurationLoadsOnlySupportedPrivateKeys(
        string format, string fixture, bool expectedSuccess)
    {
        var directory = Directory.CreateTempSubdirectory("betaware-pfx-");
        var path = Path.Combine(directory.FullName, "key-certificate");
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(18));
        try
        {
            using var rsa = RSA.Create(fixture == "small-key" ? 1024 : 2048);
            var request = new CertificateRequest("CN=BetAware certificate test", rsa, HashAlgorithmName.SHA256,
                RSASignaturePadding.Pkcs1);
            using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
            using var publicCertificate = X509CertificateLoader.LoadCertificate(certificate.RawData);
            var exported = (fixture == "public-only" ? publicCertificate : certificate).Export(X509ContentType.Pfx, password);
            if (fixture != "missing-file")
            {
                if (format == "Binary")
                {
                    await File.WriteAllBytesAsync(path, exported);
                }
                else
                {
                    var value = fixture switch
                    {
                        "malformed" => "invalid certificate fixture",
                        "too-large" => new string('A', 65_537),
                        _ => Convert.ToBase64String(exported, Base64FormattingOptions.InsertLineBreaks) + "\n"
                    };
                    await File.WriteAllTextAsync(path, value);
                }
            }

            Task<WebApplication> Start() => AccountLockoutTests.StartAsync(builder =>
            {
                builder.Configuration["ConnectionStrings:DefaultConnection"] = "Host=127.0.0.1;Database=unused_test";
                builder.Configuration["AccountEmail:KeyStorage"] = "Postgres";
                builder.Configuration["AccountEmail:KeyCertificateFormat"] = format;
                builder.Configuration["AccountEmail:KeyCertificatePath"] = path;
                builder.Configuration["AccountEmail:KeyCertificatePassword"] = fixture switch
                {
                    "wrong-password" => "invalid password fixture",
                    "missing-password" => null,
                    _ => password
                };
            });

            if (expectedSuccess)
            {
                await using var app = await Start();
                Assert.NotNull(app.Services.GetRequiredService<IDataProtectionProvider>());
            }
            else
            {
                var error = await Assert.ThrowsAsync<InvalidOperationException>(Start);
                Assert.DoesNotContain(path, error.Message, StringComparison.Ordinal);
                Assert.DoesNotContain(password, error.Message, StringComparison.Ordinal);
                Assert.DoesNotContain("invalid certificate fixture", error.Message, StringComparison.Ordinal);
                Assert.Null(error.InnerException);
            }
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    [InvestmentAllocationTests.PostgresFact]
    public async Task MigrationPreservesExistingUserAndEncryptedPostgresKeysSurviveRestart()
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT")!);
        var connection = $"Host=127.0.0.1;Port={port};Database=betaware_v14_{Guid.NewGuid():N};Username=postgres;SSL Mode=Disable;Pooling=false";
        var file = Path.GetTempFileName();
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(18));
        using var rsa = RSA.Create(2048);
        var certificateRequest = new CertificateRequest("CN=BetAware isolated test", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = certificateRequest.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
        var pfx = certificate.Export(X509ContentType.Pfx, password);
        await File.WriteAllBytesAsync(file, pfx);
        var format = "Binary";
        void Configure(WebApplicationBuilder builder)
        {
            builder.Services.RemoveAll<IUserStore<AppUser>>();
            builder.Configuration["ConnectionStrings:DefaultConnection"] = connection;
            builder.Configuration["AccountEmail:KeyStorage"] = "Postgres";
            builder.Configuration["AccountEmail:KeyCertificatePath"] = file;
            builder.Configuration["AccountEmail:KeyCertificateFormat"] = format;
            builder.Configuration["AccountEmail:KeyCertificatePassword"] = password;
        }

        try
        {
            string id;
            string token;
            var mail = new TestEmailTransport();
            await using (var app = await StartAsync(mail, Configure))
            {
                using var scope = app.Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.GetService<IMigrator>().MigrateAsync("20261130215148_SeparateInvestmentIncrement");
                var original = await AccountLockoutTests.CreateUserAsync(app, Email);
                id = original.Id;
                await db.Database.MigrateAsync();
                var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
                var existing = await users.FindByIdAsync(id);
                Assert.False(existing!.EmailConfirmed);
                Assert.True(await users.CheckPasswordAsync(existing, OriginalPassword));
                Assert.True((await users.ConfirmEmailAsync(existing,
                    await users.GenerateEmailConfirmationTokenAsync(existing))).Succeeded);
                token = await GenerateAsync(app, existing, false);
                var keys = await db.AccountProtectionKeys.AsNoTracking().ToListAsync();
                Assert.Contains(keys, key => key.Xml.Contains("encryptedSecret", StringComparison.Ordinal));
                Assert.DoesNotContain(keys, key => key.Xml.Contains("<masterKey", StringComparison.Ordinal));
            }

            // The same protected key ring must decrypt tokens when the certificate is supplied as a text secret.
            await File.WriteAllTextAsync(file, Convert.ToBase64String(pfx) + "\n");
            format = "Base64";
            await using (var app = await StartAsync(mail, Configure))
            {
                using var client = app.GetTestClient();
                using var reset = await PostAsync(client, "reset-password",
                    new { userId = id, token, newPassword = NextPassword }, HttpStatusCode.NoContent);
                using var replay = await PostAsync(client, "reset-password",
                    new { userId = id, token, newPassword = NextPassword }, HttpStatusCode.BadRequest);
                using var scope = app.Services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                await db.GetService<IMigrator>().MigrateAsync("20261130215148_SeparateInvestmentIncrement");
                Assert.Equal(4, (await db.Database.GetAppliedMigrationsAsync()).Count());
                using var session = await SignInAsync(app, Email, NextPassword);
                await AssertProfileStatusAsync(session, HttpStatusCode.OK);
            }
        }
        finally
        {
            File.Delete(file);
        }
    }

    private static Task<WebApplication> StartAsync(TestEmailTransport mail, Action<WebApplicationBuilder>? configure = null) =>
        AccountLockoutTests.StartAsync(builder =>
        {
            builder.Configuration["AccountEmail:Mode"] = "Pickup";
            builder.Configuration["AccountEmail:PickupDirectory"] = Path.GetTempPath();
            builder.Configuration["AccountEmail:FrontendOrigin"] = "https://client.example.test";
            builder.Services.AddSingleton<IAccountEmailTransport>(mail);
            configure?.Invoke(builder);
        });

    private static async Task<HttpClient> SignInAsync(WebApplication app, string email, string password = OriginalPassword)
    {
        var client = app.GetTestClient();
        using var result = await PostAsync(client, "login", new { email, password }, HttpStatusCode.OK);
        var token = (await result.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task<HttpResponseMessage> PostAsync(HttpClient client, string path, object payload, HttpStatusCode expected)
    {
        var result = await client.PostAsJsonAsync(Endpoint + path, payload);
        Assert.Equal(expected, result.StatusCode);
        return result;
    }

    private static async Task<JsonElement> ProfileAsync(HttpClient client) =>
        await client.GetFromJsonAsync<JsonElement>(Endpoint + "profile");

    private static async Task AssertProfileStatusAsync(HttpClient client, HttpStatusCode expected)
    {
        using var response = await client.GetAsync(Endpoint + "profile");
        Assert.Equal(expected, response.StatusCode);
    }

    private static async Task<string> GenerateAsync(WebApplication app, AppUser user, bool verify)
    {
        using var scope = app.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var token = verify ? await users.GenerateEmailConfirmationTokenAsync(user) : await users.GeneratePasswordResetTokenAsync(user);
        return WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));
    }

    private static (string UserId, string Token) Link(AccountEmail email)
    {
        var url = Assert.Single(email.Text.Split('\n'), line => line.StartsWith("https://", StringComparison.Ordinal));
        var parameters = QueryHelpers.ParseQuery(new Uri(url).Fragment.TrimStart('#'));
        return (parameters["userId"].ToString(), parameters["token"].ToString());
    }

    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class TestEmailTransport : IAccountEmailTransport
    {
        private readonly Channel<AccountEmail> messages = Channel.CreateUnbounded<AccountEmail>();
        internal string? FailedRecipient { get; init; }
        internal bool HasMessage => messages.Reader.TryPeek(out _);
        internal async Task<AccountEmail> ReadAsync()
        {
            using var wait = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            return await messages.Reader.ReadAsync(wait.Token);
        }

        public async Task SendAsync(AccountEmail email, CancellationToken cancellationToken)
        {
            if (email.Recipient == FailedRecipient)
            {
                throw new HttpRequestException("Simulated transactional provider failure.", null, HttpStatusCode.ServiceUnavailable);
            }
            await messages.Writer.WriteAsync(email, cancellationToken);
        }
    }
}
