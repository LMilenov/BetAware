using System.ComponentModel.DataAnnotations;
using System.Data;
using API.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace API.Data;

public static class IdentitySeeder
{
    private const string AdminRole = "Admin";

    public static async Task SeedAsync(IServiceProvider services, IConfiguration configuration)
    {
        var enabled = configuration["Admin:BootstrapEnabled"];
        if (enabled is null)
        {
            return;
        }

        if (!bool.TryParse(enabled, out var bootstrapEnabled))
        {
            throw new InvalidOperationException("Admin bootstrap must be enabled or disabled with a boolean value.");
        }

        if (!bootstrapEnabled)
        {
            return;
        }

        var email = configuration["Admin:Email"]?.Trim();
        var password = configuration["Admin:Password"];
        if (string.IsNullOrEmpty(email) || email.Length > 256 || !new EmailAddressAttribute().IsValid(email) ||
            string.IsNullOrWhiteSpace(password))
        {
            throw new InvalidOperationException("Admin bootstrap requires a valid email address and a password.");
        }

        var operation = "opening the bootstrap transaction";
        try
        {
            var database = services.GetRequiredService<AppDbContext>();
            var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
            var users = services.GetRequiredService<UserManager<AppUser>>();
            await using var transaction = await database.Database.BeginTransactionAsync(IsolationLevel.Serializable);

            operation = "checking administrator membership";
            var roleExists = await roles.RoleExistsAsync(AdminRole);
            if (roleExists && (await users.GetUsersInRoleAsync(AdminRole)).Count > 0)
            {
                return;
            }

            operation = "checking for an existing account";
            if (await users.FindByEmailAsync(email) is not null || await users.FindByNameAsync(email) is not null)
            {
                throw new BootstrapException("Admin bootstrap requires a new account. The configured identity is already in use.");
            }

            if (!roleExists)
            {
                operation = "creating the Admin role";
                EnsureSucceeded(await roles.CreateAsync(new IdentityRole(AdminRole)), operation);
            }

            var admin = new AppUser { UserName = email, Email = email, DisplayName = "BetAware Admin" };
            operation = "creating the administrator account";
            EnsureSucceeded(await users.CreateAsync(admin, password), operation);
            operation = "assigning the Admin role";
            EnsureSucceeded(await users.AddToRoleAsync(admin, AdminRole), operation);

            operation = "committing administrator provisioning";
            await transaction.CommitAsync();
        }
        catch (BootstrapException)
        {
            throw;
        }
        catch (Exception)
        {
            // Provider failures can carry configuration or database values. Report only the operation.
            throw new BootstrapException($"Admin bootstrap failed while {operation}.");
        }
    }

    private static void EnsureSucceeded(IdentityResult result, string operation)
    {
        if (!result.Succeeded)
        {
            throw new BootstrapException($"Admin bootstrap failed while {operation}.");
        }
    }

    private sealed class BootstrapException(string message) : InvalidOperationException(message);
}
