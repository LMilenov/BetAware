using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using API.Entities;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Xunit;

namespace API.Tests;

public class AccountLockoutTests
{
    private const string Email = "user@example.test";
    private const string OtherEmail = "other@example.test";
    private const string UnknownEmail = "unknown@example.test";
    internal const string Password = "Example-password-1!";
    private const string WrongPassword = "Incorrect-password-2!";
    private const string LoginPath = "/api/account/login";
    private const string RegisterPath = "/api/account/register";

    [Fact]
    public async Task FifthFailureLocksAccountAndSubsequentAttemptsDoNotExtendLockout()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, Email);
        var other = await CreateUserAsync(app, OtherEmail);
        using var client = app.GetTestClient();

        using var unknown = await LoginAsync(client, UnknownEmail, WrongPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        var publicMessage = await unknown.Content.ReadAsStringAsync();
        Assert.Equal("Invalid email or password", publicMessage);

        for (var attempt = 1; attempt < 5; attempt++)
        {
            using var failed = await LoginAsync(client, Email, WrongPassword);
            await AssertUnauthorizedAsync(failed, publicMessage);
            Assert.Equal(attempt, user.AccessFailedCount);
            Assert.Null(user.LockoutEnd);
        }

        var before = DateTimeOffset.UtcNow;
        using var fifth = await LoginAsync(client, Email, WrongPassword);
        await AssertUnauthorizedAsync(fifth, publicMessage);
        var end = Assert.IsType<DateTimeOffset>(user.LockoutEnd);
        Assert.InRange(end, before.AddMinutes(5), DateTimeOffset.UtcNow.AddMinutes(5));
        var failedCountAtLockout = user.AccessFailedCount;

        using var correctWhileLocked = await LoginAsync(client, Email, Password);
        await AssertUnauthorizedAsync(correctWhileLocked, publicMessage);
        using var incorrectWhileLocked = await LoginAsync(client, Email, WrongPassword);
        await AssertUnauthorizedAsync(incorrectWhileLocked, publicMessage);
        Assert.Equal(end, user.LockoutEnd);
        Assert.Equal(failedCountAtLockout, user.AccessFailedCount);

        Assert.Equal(0, other.AccessFailedCount);
        Assert.Null(other.LockoutEnd);
        using var otherLogin = await LoginAsync(client, OtherEmail, Password);
        await AssertJwtResponseAsync(otherLogin, other);
    }

    [Fact]
    public async Task SuccessfulLoginResetsCounterAndPreservesJwtResponse()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, Email);
        using var client = app.GetTestClient();

        using var failed = await LoginAsync(client, Email, WrongPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, failed.StatusCode);
        Assert.Equal(1, user.AccessFailedCount);

        using var success = await LoginAsync(client, Email, Password);
        await AssertJwtResponseAsync(success, user);
        Assert.Equal(0, user.AccessFailedCount);

        using var nextFailure = await LoginAsync(client, Email, WrongPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, nextFailure.StatusCode);
        Assert.Equal(1, user.AccessFailedCount);
    }

    [Fact]
    public async Task CorrectPasswordSucceedsAfterLockoutExpires()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, Email);
        user.LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(-1);
        using var client = app.GetTestClient();

        using var response = await LoginAsync(client, Email, Password);
        await AssertJwtResponseAsync(response, user);
        Assert.Equal(0, user.AccessFailedCount);
    }

    [Fact]
    public async Task RegistrationEnablesLockoutForNewAccounts()
    {
        await using var app = await StartAsync();
        using var client = app.GetTestClient();
        using var response = await client.PostAsJsonAsync(RegisterPath,
            new { email = Email, password = Password, displayName = "Test User" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var scope = app.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var user = await users.FindByEmailAsync(Email);
        Assert.NotNull(user);
        Assert.True(user.LockoutEnabled);
    }

    [Fact]
    public async Task ExistingAccountWithLockoutDisabledStaysEnabledForLogin()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, Email);
        user.LockoutEnabled = false;
        using var client = app.GetTestClient();

        for (var attempt = 0; attempt < 5; attempt++)
        {
            using var failed = await LoginAsync(client, Email, WrongPassword);
            Assert.Equal(HttpStatusCode.Unauthorized, failed.StatusCode);
        }

        Assert.False(user.LockoutEnabled);
        using var success = await LoginAsync(client, Email, Password);
        await AssertJwtResponseAsync(success, user);
        Assert.False(user.LockoutEnabled);
    }

    [Fact]
    public async Task RateLimitedRequestDoesNotIncrementCounterOrLockAccount()
    {
        await using var app = await StartAsync();
        var user = await CreateUserAsync(app, Email);
        using var client = app.GetTestClient();

        for (var attempt = 0; attempt < 10; attempt++)
        {
            var email = attempt < 4 ? Email : UnknownEmail;
            using var failed = await LoginAsync(client, email, WrongPassword);
            Assert.Equal(HttpStatusCode.Unauthorized, failed.StatusCode);
        }
        Assert.Equal(4, user.AccessFailedCount);

        using var rejected = await LoginAsync(client, Email, WrongPassword);
        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);
        Assert.Equal(4, user.AccessFailedCount);
        Assert.Null(user.LockoutEnd);
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync(LoginPath, new { email, password });

    private static async Task AssertUnauthorizedAsync(HttpResponseMessage response, string expectedBody)
    {
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(expectedBody, await response.Content.ReadAsStringAsync());
    }

    private static async Task AssertJwtResponseAsync(HttpResponseMessage response, AppUser user)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(response.Headers.Contains("Set-Cookie"));
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var property = Assert.Single(body.RootElement.EnumerateObject());
        Assert.Equal("token", property.Name);
        var token = new JwtSecurityTokenHandler().ReadJwtToken(property.Value.GetString());
        Assert.Equal("lockout-test-issuer", token.Issuer);
        Assert.Contains("lockout-test-audience", token.Audiences);
        Assert.Contains(token.Claims, claim => claim.Value == user.Id);
    }

    internal static async Task<AppUser> CreateUserAsync(WebApplication app, string email)
    {
        using var scope = app.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var user = new AppUser { Email = email, UserName = email, DisplayName = "Test User" };
        var result = await users.CreateAsync(user, Password);
        Assert.True(result.Succeeded);
        return user;
    }

    internal static async Task<WebApplication> StartAsync(Action<WebApplicationBuilder>? configure = null,
        Action<WebApplication>? mapEndpoints = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ApplicationName = typeof(Program).Assembly.GetName().Name,
            EnvironmentName = "Testing"
        });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddInMemoryCollection();
        builder.Configuration["Jwt:Key"] = Convert.ToHexString(RandomNumberGenerator.GetBytes(64));
        builder.Configuration["Jwt:Issuer"] = "lockout-test-issuer";
        builder.Configuration["Jwt:Audience"] = "lockout-test-audience";
        builder.Host.UseDefaultServiceProvider(options =>
        {
            options.ValidateScopes = true;
            options.ValidateOnBuild = true;
        });
        builder.WebHost.UseTestServer();

        // The pre-registered store is used instead of the EF store. BuildApplication does not run seeders.
        builder.Services.AddSingleton<IUserStore<AppUser>, TestUserStore>();
        configure?.Invoke(builder);
        var app = Program.BuildApplication(builder);
        mapEndpoints?.Invoke(app);
        await app.StartAsync();
        return app;
    }

    // Only the Identity store is substituted. Password checks, lockout decisions and JWT issuance are real.
    private sealed class TestUserStore : IUserPasswordStore<AppUser>, IUserEmailStore<AppUser>,
        IUserLockoutStore<AppUser>, IUserRoleStore<AppUser>, IUserSecurityStampStore<AppUser>
    {
        private readonly ConcurrentDictionary<string, AppUser> users = new();

        public Task<IdentityResult> CreateAsync(AppUser user, CancellationToken ct)
        {
            return Task.FromResult(users.TryAdd(user.Id, user) ? IdentityResult.Success :
                IdentityResult.Failed(new IdentityError { Code = "DuplicateUserName" }));
        }

        public Task<IdentityResult> UpdateAsync(AppUser user, CancellationToken ct) =>
            Task.FromResult(IdentityResult.Success);

        public Task<IdentityResult> DeleteAsync(AppUser user, CancellationToken ct) =>
            throw new NotSupportedException();

        public Task<AppUser?> FindByIdAsync(string id, CancellationToken ct) =>
            Task.FromResult(users.GetValueOrDefault(id));

        public Task<AppUser?> FindByNameAsync(string normalizedName, CancellationToken ct) =>
            Task.FromResult(users.Values.SingleOrDefault(user => user.NormalizedUserName == normalizedName));

        public Task<AppUser?> FindByEmailAsync(string normalizedEmail, CancellationToken ct) =>
            Task.FromResult(users.Values.SingleOrDefault(user => user.NormalizedEmail == normalizedEmail));

        public Task<string> GetUserIdAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.Id);
        public Task<string?> GetUserNameAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.UserName);
        public Task<string?> GetNormalizedUserNameAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.NormalizedUserName);
        public Task<string?> GetEmailAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.Email);
        public Task<string?> GetNormalizedEmailAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.NormalizedEmail);
        public Task<bool> GetEmailConfirmedAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.EmailConfirmed);
        public Task<string?> GetSecurityStampAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.SecurityStamp);
        public Task SetSecurityStampAsync(AppUser user, string stamp, CancellationToken ct) => Set(() => user.SecurityStamp = stamp);
        public Task<string?> GetPasswordHashAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.PasswordHash);
        public Task<bool> HasPasswordAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.PasswordHash is not null);
        public Task<DateTimeOffset?> GetLockoutEndDateAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.LockoutEnd);
        public Task<int> GetAccessFailedCountAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.AccessFailedCount);
        public Task<int> IncrementAccessFailedCountAsync(AppUser user, CancellationToken ct) => Task.FromResult(++user.AccessFailedCount);
        public Task<bool> GetLockoutEnabledAsync(AppUser user, CancellationToken ct) => Task.FromResult(user.LockoutEnabled);
        public Task<IList<string>> GetRolesAsync(AppUser user, CancellationToken ct) => Task.FromResult<IList<string>>([]);

        public Task SetUserNameAsync(AppUser user, string? name, CancellationToken ct) => Set(() => user.UserName = name);
        public Task SetNormalizedUserNameAsync(AppUser user, string? name, CancellationToken ct) => Set(() => user.NormalizedUserName = name);
        public Task SetEmailAsync(AppUser user, string? email, CancellationToken ct) => Set(() => user.Email = email);
        public Task SetNormalizedEmailAsync(AppUser user, string? email, CancellationToken ct) => Set(() => user.NormalizedEmail = email);
        public Task SetEmailConfirmedAsync(AppUser user, bool confirmed, CancellationToken ct) => Set(() => user.EmailConfirmed = confirmed);
        public Task SetPasswordHashAsync(AppUser user, string? hash, CancellationToken ct) => Set(() => user.PasswordHash = hash);
        public Task SetLockoutEndDateAsync(AppUser user, DateTimeOffset? end, CancellationToken ct) => Set(() => user.LockoutEnd = end);
        public Task ResetAccessFailedCountAsync(AppUser user, CancellationToken ct) => Set(() => user.AccessFailedCount = 0);
        public Task SetLockoutEnabledAsync(AppUser user, bool enabled, CancellationToken ct) => Set(() => user.LockoutEnabled = enabled);
        public Task AddToRoleAsync(AppUser user, string roleName, CancellationToken ct) => throw new NotSupportedException();
        public Task RemoveFromRoleAsync(AppUser user, string roleName, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> IsInRoleAsync(AppUser user, string roleName, CancellationToken ct) => throw new NotSupportedException();
        public Task<IList<AppUser>> GetUsersInRoleAsync(string roleName, CancellationToken ct) => throw new NotSupportedException();

        public void Dispose() { }

        private static Task Set(Action update)
        {
            update();
            return Task.CompletedTask;
        }
    }
}
