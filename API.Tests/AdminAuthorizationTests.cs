using System.Net;
using System.Net.Http.Json;
using API.Data;
using API.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace API.Tests;

public class AdminAuthorizationTests
{
    [InvestmentAllocationTests.PostgresFact]
    public async Task PersistedAdminRoleFlowsThroughRealLoginToCatalogAuthorization()
    {
        var port = ushort.Parse(Environment.GetEnvironmentVariable("BETAWARE_TEST_POSTGRES_PORT")!);
        await using var app = await AccountLockoutTests.StartAsync(builder =>
        {
            builder.Services.RemoveAll<IUserStore<AppUser>>();
            builder.Configuration["ConnectionStrings:DefaultConnection"] =
                $"Host=127.0.0.1;Port={port};Database=betaware_admin_{Guid.NewGuid():N};Username=postgres;SSL Mode=Disable;Pooling=false";
        });
        using (var scope = app.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreatedAsync();
            var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
            Assert.True((await roles.CreateAsync(new IdentityRole("Admin"))).Succeeded);
        }

        var admin = await AccountLockoutTests.CreateUserAsync(app, "persisted-admin@example.test");
        var ordinary = await AccountLockoutTests.CreateUserAsync(app, "persisted-user@example.test");
        using (var scope = app.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
            var persisted = await users.FindByIdAsync(admin.Id);
            Assert.True((await users.AddToRoleAsync(persisted!, "Admin")).Succeeded);
        }

        using var anonymous = app.GetTestClient();
        using var ordinaryClient = await TransactionValidationTests.SignInAsync(app, ordinary);
        using var adminClient = await TransactionValidationTests.SignInAsync(app, admin);
        var body = new { name = "Test catalog item", category = "Test", price = 25m };
        const string url = "/api/alternatives";
        using var unauthenticated = await anonymous.PostAsJsonAsync(url, body);
        using var forbidden = await ordinaryClient.PostAsJsonAsync(url, body);
        using var allowed = await adminClient.PostAsJsonAsync(url, body);
        Assert.Equal(HttpStatusCode.Unauthorized, unauthenticated.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }
}
