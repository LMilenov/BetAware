using System.Text;
using System.Threading.Channels;
using API.Entities;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;

namespace API.Services.Accounts;

internal enum AccountEmailKind { Verify, Reset, PasswordChanged }

public sealed class AccountEmailQueue(AccountEmailSettings settings, AccountRequestBudget budget)
{
    internal sealed record Work(AccountEmailKind Kind, string Account, bool ById);
    private readonly Channel<Work> channel = Channel.CreateBounded<Work>(
        new BoundedChannelOptions(64) { SingleReader = true, FullMode = BoundedChannelFullMode.Wait });

    internal void RequestLink(AccountEmailKind kind, string email, string? normalizedEmail)
    {
        if (settings.Mode != AccountEmailMode.Disabled && normalizedEmail is not null &&
            budget.TrySpend($"email-{kind}", normalizedEmail, 1, TimeSpan.FromMinutes(2)))
        {
            channel.Writer.TryWrite(new Work(kind, email, false));
        }
    }

    internal void PasswordChanged(string id)
    {
        if (settings.Mode != AccountEmailMode.Disabled &&
            budget.TrySpend("security-notification", id, 1, TimeSpan.FromMinutes(2)))
        {
            channel.Writer.TryWrite(new Work(AccountEmailKind.PasswordChanged, id, true));
        }
    }

    internal IAsyncEnumerable<Work> ReadAllAsync(CancellationToken cancellationToken) =>
        channel.Reader.ReadAllAsync(cancellationToken);
}

internal sealed class AccountEmailWorker(AccountEmailQueue queue, AccountEmailSettings settings,
    IServiceScopeFactory scopes, ILogger<AccountEmailWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var item in queue.ReadAllAsync(stoppingToken))
        {
            try
            {
                await DeliverAsync(item, stoppingToken);
            }
            catch (MailjetDeliveryException error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("Mailjet account email failed (HTTP {Status}, code {ProviderCode}, error ID {ErrorId}): {Reason}",
                    (int)error.StatusCode!.Value, error.ProviderCode, error.ErrorId, error.Message);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                // Transport errors may contain payloads or recipient details. Never log the exception.
                logger.LogWarning("Account email delivery failed ({FailureType}, HTTP {Status}).",
                    error.GetType().Name, (error as HttpRequestException)?.StatusCode);
            }
        }
    }

    private async Task DeliverAsync(AccountEmailQueue.Work item, CancellationToken cancellationToken)
    {
        using var scope = scopes.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();
        var user = item.ById ? await users.FindByIdAsync(item.Account) : await users.FindByEmailAsync(item.Account);
        if (user?.Email is not { Length: > 0 } recipient ||
            user.EmailConfirmed == (item.Kind == AccountEmailKind.Verify))
        {
            return;
        }

        var message = item.Kind switch
        {
            AccountEmailKind.Verify => new AccountEmail(recipient, "Verify your BetAware email",
                $"Verify your email for BetAware using this link:\n{BuildLink("verify-email", user.Id, await users.GenerateEmailConfirmationTokenAsync(user))}\n\nYou will need your current BetAware password. If you did not register or request this, ignore this message."),
            AccountEmailKind.Reset => new AccountEmail(recipient, "Reset your BetAware password",
                $"Open this link to reset your BetAware password within 30 minutes:\n{BuildLink("reset-password", user.Id, await users.GeneratePasswordResetTokenAsync(user))}\n\nIf you did not request this, ignore this message."),
            _ => new AccountEmail(recipient, "Your BetAware password was changed",
                "Your BetAware password was changed and earlier sessions were signed out. If this was unexpected, use the password recovery page or contact the project owner.")
        };

        await scope.ServiceProvider.GetRequiredService<IAccountEmailTransport>().SendAsync(message, cancellationToken);
    }

    // Fragments are not transmitted to the static host or included in HTTP referrers.
    private string BuildLink(string path, string userId, string token) =>
        $"{settings.Origin}/{path}#userId={Uri.EscapeDataString(userId)}&token={WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token))}";
}
