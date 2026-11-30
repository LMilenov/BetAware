using API.Data;
using API.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace API.Tests;

public class IdentitySeederTests
{
    private const string PortVariable = "BETAWARE_TEST_POSTGRES_PORT";
    private const string Email = "bootstrap@example.test";
    private const string OtherEmail = "other@example.test";
    private const string Password = "Bootstrap-test-1!";
    private const string ExistingPassword = "Existing-test-2!";
    private const string AdminRole = "Admin";

    [Theory]
    [InlineData(null)]
    [InlineData("false")]
    public async Task DisabledBootstrapDoesNotResolveDatabase(string? enabled)
    {
        await using var services = new ServiceCollection().BuildServiceProvider();
        await IdentitySeeder.SeedAsync(services, Settings(enabled));
    }

    [Theory]
    [InlineData("invalid-flag", Email, Password)]
    [InlineData("true", null, Password)]
    [InlineData("true", "invalid-address", Password)]
    [InlineData("true", Email, null)]
    [InlineData("true", Email, "  ")]
    public async Task InvalidConfigurationIsRejectedBeforeResolvingDatabase(
        string enabled, string? email, string? password)
    {
        await using var services = new ServiceCollection().BuildServiceProvider();
        var error = await Assert.ThrowsAsync<InvalidOperationException>(
            () => IdentitySeeder.SeedAsync(services, Settings(enabled, email, password)));
        Assert.Contains("Admin bootstrap", error.Message);
        if (!string.IsNullOrWhiteSpace(email))
        {
            Assert.DoesNotContain(email, error.Message);
        }
        if (!string.IsNullOrWhiteSpace(password))
        {
            Assert.DoesNotContain(password, error.Message);
        }
    }

    [PostgresTheory]
    [InlineData(Email)]
    [InlineData(OtherEmail)]
    public async Task ExistingAdministratorAndPasswordArePreserved(string configuredEmail)
    {
        var connection = await CreateDatabaseAsync();
        await using var services = CreateServices(connection);
        await SeedAsync(services, Settings());
        var original = Assert.Single(await AdministratorsAsync(services));
        Assert.Equal(Email, original.Email);

        await SeedAsync(services, Settings(email: configuredEmail, password: ExistingPassword));
        var current = Assert.Single(await AdministratorsAsync(services));
        Assert.Equal(original.Id, current.Id);
        Assert.Equal(original.PasswordHash, current.PasswordHash);
        Assert.Equal(1, await CountUsersAsync(services));

        await using var scope = services.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        Assert.True(await users.CheckPasswordAsync(current, Password));
        Assert.False(await users.CheckPasswordAsync(current, ExistingPassword));
    }

    [PostgresTheory]
    [InlineData(Email, "different-name")]
    [InlineData(OtherEmail, Email)]
    public async Task ExistingOrdinaryAccountIsNeverPromoted(string email, string userName)
    {
        var connection = await CreateDatabaseAsync();
        await using var services = CreateServices(connection);
        await using (var scope = services.CreateAsyncScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
            Assert.True((await users.CreateAsync(new AppUser { Email = email, UserName = userName },
                ExistingPassword)).Succeeded);
        }

        var error = await Record.ExceptionAsync(() => SeedAsync(services, Settings()));
        Assert.IsAssignableFrom<InvalidOperationException>(error);
        Assert.Contains("already in use", error.Message);
        Assert.DoesNotContain(Email, error.Message);

        await using var verification = services.CreateAsyncScope();
        var manager = verification.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var account = Assert.Single(await manager.Users.ToListAsync());
        Assert.Empty(await manager.GetRolesAsync(account));
        Assert.True(await manager.CheckPasswordAsync(account, ExistingPassword));
        Assert.False(await manager.CheckPasswordAsync(account, Password));
        Assert.False(await verification.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>()
            .RoleExistsAsync(AdminRole));
    }

    [PostgresTheory]
    [InlineData("creating the Admin role")]
    [InlineData("creating the administrator account")]
    [InlineData("assigning the Admin role")]
    public async Task FailedIdentityOperationRollsBackAllChanges(string operation)
    {
        var connection = await CreateDatabaseAsync();
        await using var services = CreateServices(connection, collection =>
        {
            if (operation == "creating the Admin role")
            {
                collection.AddScoped<IRoleValidator<IdentityRole>, RejectRole>();
            }
            else if (operation == "assigning the Admin role")
            {
                collection.AddScoped<IUserValidator<AppUser>, RejectUserUpdate>();
            }
        });
        var settings = operation == "creating the administrator account"
            ? Settings(password: "weak")
            : Settings();

        var error = await Record.ExceptionAsync(() => SeedAsync(services, settings));
        Assert.IsAssignableFrom<InvalidOperationException>(error);
        Assert.Equal($"Admin bootstrap failed while {operation}.", error.Message);
        Assert.Null(error.InnerException);

        Assert.Equal(0, await CountUsersAsync(services));
        await using var verification = services.CreateAsyncScope();
        Assert.False(await verification.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>()
            .RoleExistsAsync(AdminRole));
        Assert.Empty(await verification.ServiceProvider.GetRequiredService<AppDbContext>().UserRoles.ToListAsync());
    }

    [PostgresFact]
    public async Task ConcurrentBootstrapsWithDifferentEmailsProvisionOnlyOneAdministrator()
    {
        var connection = await CreateDatabaseAsync();
        var barrier = new ConcurrentCreationBarrier();
        await using var services = CreateServices(connection,
            collection => collection.AddSingleton<IUserValidator<AppUser>>(barrier));
        await using (var scope = services.CreateAsyncScope())
        {
            var roles = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole>>();
            Assert.True((await roles.CreateAsync(new IdentityRole(AdminRole))).Succeeded);
        }

        // Both transactions must see an empty Admin membership before either creates a user.
        var results = await Task.WhenAll(
            Record.ExceptionAsync(() => SeedAsync(services, Settings())),
            Record.ExceptionAsync(() => SeedAsync(services, Settings(email: OtherEmail))));
        Assert.Equal(1, results.Count(result => result is null));
        var rejected = Assert.IsAssignableFrom<InvalidOperationException>(Assert.Single(results.OfType<Exception>()));
        Assert.Null(rejected.InnerException);
        Assert.DoesNotContain(Email, rejected.Message);
        Assert.DoesNotContain(OtherEmail, rejected.Message);

        var admin = Assert.Single(await AdministratorsAsync(services));
        Assert.Equal(1, await CountUsersAsync(services));
        await SeedAsync(services, Settings(email: admin.Email == Email ? OtherEmail : Email));
        Assert.Equal(admin.Id, Assert.Single(await AdministratorsAsync(services)).Id);
    }

    private static IConfiguration Settings(string? enabled = "true", string? email = Email, string? password = Password) =>
        new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Admin:BootstrapEnabled"] = enabled,
            ["Admin:Email"] = email,
            ["Admin:Password"] = password
        }).Build();

    private static async Task<string> CreateDatabaseAsync()
    {
        var port = int.Parse(Environment.GetEnvironmentVariable(PortVariable)!);
        // Only a new database on the explicitly selected disposable loopback server is used.
        var connection = $"Host=127.0.0.1;Port={port};Database=betaware_bootstrap_{Guid.NewGuid():N};Username=postgres;SSL Mode=Disable;Pooling=false";
        await using var services = CreateServices(connection);
        await using var scope = services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.EnsureCreatedAsync();
        return connection;
    }

    private static ServiceProvider CreateServices(string connection, Action<IServiceCollection>? configure = null)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connection));
        services.AddIdentityCore<AppUser>()
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<AppDbContext>();
        configure?.Invoke(services);
        return services.BuildServiceProvider();
    }

    private static async Task SeedAsync(ServiceProvider services, IConfiguration settings)
    {
        await using var scope = services.CreateAsyncScope();
        await IdentitySeeder.SeedAsync(scope.ServiceProvider, settings);
    }

    private static async Task<int> CountUsersAsync(ServiceProvider services)
    {
        await using var scope = services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.CountAsync();
    }

    private static async Task<IList<AppUser>> AdministratorsAsync(ServiceProvider services)
    {
        await using var scope = services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>().GetUsersInRoleAsync(AdminRole);
    }

    public sealed class PostgresFactAttribute : FactAttribute
    {
        public PostgresFactAttribute() => Skip = GetPostgresSkipReason();
    }

    public sealed class PostgresTheoryAttribute : TheoryAttribute
    {
        public PostgresTheoryAttribute() => Skip = GetPostgresSkipReason();
    }

    private static string? GetPostgresSkipReason() =>
        ushort.TryParse(Environment.GetEnvironmentVariable(PortVariable), out var port) && port > 0
            ? null
            : $"Set {PortVariable} to the port of a disposable local PostgreSQL instance.";

    private sealed class RejectRole : IRoleValidator<IdentityRole>
    {
        public Task<IdentityResult> ValidateAsync(RoleManager<IdentityRole> manager, IdentityRole role) =>
            Task.FromResult(IdentityResult.Failed(new IdentityError { Description = Email }));
    }

    private sealed class RejectUserUpdate : IUserValidator<AppUser>
    {
        private bool creating = true;

        public Task<IdentityResult> ValidateAsync(UserManager<AppUser> manager, AppUser user)
        {
            if (creating)
            {
                creating = false;
                return Task.FromResult(IdentityResult.Success);
            }

            return Task.FromResult(IdentityResult.Failed(new IdentityError { Description = Email }));
        }
    }

    private sealed class ConcurrentCreationBarrier : IUserValidator<AppUser>
    {
        private readonly TaskCompletionSource release = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private int arrivals;

        public async Task<IdentityResult> ValidateAsync(UserManager<AppUser> manager, AppUser user)
        {
            if (Interlocked.Increment(ref arrivals) >= 2)
            {
                release.TrySetResult();
            }

            await release.Task.WaitAsync(TimeSpan.FromSeconds(10));
            return IdentityResult.Success;
        }
    }
}
