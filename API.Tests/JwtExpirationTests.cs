using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Security.Claims;
using API.Entities;
using API.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace API.Tests;

public class JwtExpirationTests
{
    private const string ProtectedPath = "/test/protected";
    private const string Email = "jwt-user@example.test";

    [Theory]
    [InlineData(null, 60)]
    [InlineData("30", 30)]
    [InlineData("1440", 1440)]
    public async Task LoginIssuesJwtWithExpectedLifetime(string? configured, int expectedMinutes)
    {
        await using var app = await AccountLockoutTests.StartAsync(builder =>
            builder.Configuration["Jwt:LifetimeMinutes"] = configured);
        await AccountLockoutTests.CreateUserAsync(app, Email);
        using var client = app.GetTestClient();
        var before = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        using var response = await client.PostAsJsonAsync("/api/account/login",
            new { email = Email, password = AccountLockoutTests.Password });
        var after = DateTimeOffset.UtcNow.ToUnixTimeSeconds();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(response.Headers.Contains("Set-Cookie"));
        var body = await response.Content.ReadFromJsonAsync<Dictionary<string, string>>();
        Assert.NotNull(body);
        var property = Assert.Single(body);
        Assert.Equal("token", property.Key);
        var token = new JwtSecurityTokenHandler().ReadJwtToken(property.Value);
        Assert.InRange(new DateTimeOffset(token.ValidTo).ToUnixTimeSeconds(),
            before + expectedMinutes * 60L, after + expectedMinutes * 60L);
    }

    [Theory]
    [InlineData("")]
    [InlineData("invalid")]
    [InlineData("0")]
    [InlineData("-1")]
    [InlineData("1.5")]
    [InlineData("1441")]
    [InlineData("2147483648")]
    public async Task InvalidLifetimePreventsApplicationComposition(string value)
    {
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            AccountLockoutTests.StartAsync(builder => builder.Configuration["Jwt:LifetimeMinutes"] = value));
        Assert.Contains("Jwt:LifetimeMinutes", error.Message);
    }

    [Theory]
    [InlineData("valid", HttpStatusCode.OK)]
    [InlineData("long-lived", HttpStatusCode.OK)]
    [InlineData("previously-issued", HttpStatusCode.Unauthorized)]
    [InlineData("expired", HttpStatusCode.Unauthorized)]
    [InlineData("unsigned", HttpStatusCode.Unauthorized)]
    [InlineData("wrong-algorithm", HttpStatusCode.Unauthorized)]
    [InlineData("malformed", HttpStatusCode.Unauthorized)]
    [InlineData("missing", HttpStatusCode.Unauthorized)]
    public async Task BearerPipelineEnforcesJwtValidity(string kind, HttpStatusCode expected)
    {
        await using var app = await AccountLockoutTests.StartAsync(mapEndpoints: host =>
            host.MapGet(ProtectedPath, () => Results.Ok()).RequireAuthorization());
        using var client = app.GetTestClient();
        var user = await AccountLockoutTests.CreateUserAsync(app, Email);
        using var request = new HttpRequestMessage(HttpMethod.Get, ProtectedPath);
        if (kind != "missing")
        {
            var token = kind == "malformed" ? "invalid-token" : CreateToken(app.Configuration, kind, user);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        using var response = await client.SendAsync(request);
        Assert.Equal(expected, response.StatusCode);
        if (expected == HttpStatusCode.Unauthorized)
        {
            Assert.Null(Assert.Single(response.Headers.WwwAuthenticate).Parameter);
        }
    }

    [Theory]
    [InlineData("Jwt:Key", "short")]
    [InlineData("Jwt:Issuer", null)]
    [InlineData("Jwt:Audience", " ")]
    [InlineData("Cors:AllowedOrigins:0", "*")]
    public async Task UnsafeConfigurationFailsStartup(string name, string? value)
    {
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            AccountLockoutTests.StartAsync(builder => builder.Configuration[name] = value));
    }

    internal static string CreateToken(IConfiguration configuration, string kind, AppUser user)
    {
        var now = DateTime.UtcNow;
        var credentials = kind == "unsigned" ? null : new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(configuration["Jwt:Key"]!)),
            kind == "wrong-algorithm" ? SecurityAlgorithms.HmacSha256Signature : SecurityAlgorithms.HmacSha512Signature);
        var expires = kind switch
        {
            "expired" => now.AddSeconds(-1),
            "long-lived" => now.AddDays(6),
            _ => now.AddMinutes(2)
        };

        return new JwtSecurityTokenHandler().CreateEncodedJwt(new SecurityTokenDescriptor
        {
            Subject = kind == "previously-issued" ? new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user.Id)]) :
                new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user.Id),
                    new Claim(AccountSessionStamp.Claim, AccountSessionStamp.For(user.SecurityStamp!))]),
            Issuer = configuration["Jwt:Issuer"],
            Audience = configuration["Jwt:Audience"],
            IssuedAt = now.AddDays(-1),
            NotBefore = now.AddDays(-1),
            Expires = expires,
            SigningCredentials = credentials
        });
    }
}
