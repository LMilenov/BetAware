using System.Text;
using API.DTOs.Account;
using API.Entities;
using API.Security;
using API.Services.Accounts;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;

namespace API.Controllers;

[ApiController]
[Route("api/account")]
[RequestSizeLimit(16 * 1024)]
public sealed class AccountManagementController(UserManager<AppUser> users, AccountEmailQueue emailQueue,
    AccountRequestBudget budget, AccountEmailSettings settings) : ControllerBase
{
    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting(AccountRateLimiting.EmailRequestPolicy)]
    public IActionResult ForgotPassword(AccountEmailRequest request)
    {
        emailQueue.RequestLink(AccountEmailKind.Reset, request.Email, users.NormalizeEmail(request.Email));
        return Accepted(new { message = "If an eligible account exists for this email address, you will receive instructions to reset your password." });
    }

    [HttpPost("resend-verification")]
    [AllowAnonymous]
    [EnableRateLimiting(AccountRateLimiting.EmailRequestPolicy)]
    public IActionResult ResendVerification(AccountEmailRequest request)
    {
        emailQueue.RequestLink(AccountEmailKind.Verify, request.Email, users.NormalizeEmail(request.Email));
        return Accepted(new { message = "If the email can be verified, you will receive instructions to verify it." });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting(AccountRateLimiting.EmailCompletionPolicy)]
    public async Task<IActionResult> ResetPassword(ResetPasswordRequest request)
    {
        var (user, token) = await ResolveLinkAsync(request, "reset");
        if (user is null || token is null || !user.EmailConfirmed ||
            !await users.VerifyUserTokenAsync(user, users.Options.Tokens.PasswordResetTokenProvider, "ResetPassword", token))
        {
            return InvalidLink();
        }

        if (MatchesPassword(user, request.NewPassword))
        {
            return DifferentPassword();
        }

        var result = await users.ResetPasswordAsync(user, token, request.NewPassword);
        if (!result.Succeeded)
        {
            return PasswordPolicyError(result) ?? InvalidLink();
        }

        emailQueue.PasswordChanged(user.Id);
        return NoContent();
    }

    [HttpPost("confirm-email")]
    [AllowAnonymous]
    [EnableRateLimiting(AccountRateLimiting.EmailCompletionPolicy)]
    public async Task<IActionResult> ConfirmEmail(ConfirmEmailRequest request)
    {
        var (user, token) = await ResolveLinkAsync(request, "verify");
        if (user is null || token is null || user.EmailConfirmed ||
            !await users.VerifyUserTokenAsync(user, users.Options.Tokens.EmailConfirmationTokenProvider, "EmailConfirmation", token) ||
            !MatchesPassword(user, request.CurrentPassword))
        {
            return InvalidLink();
        }

        var result = await users.ConfirmEmailAsync(user, token);
        return result.Succeeded ? NoContent() : InvalidLink();
    }

    [Authorize]
    [HttpGet("profile")]
    public async Task<IActionResult> Profile()
    {
        var user = await users.GetUserAsync(User);
        return user is null ? Unauthorized() : Ok(ToProfile(user));
    }

    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> EditProfile(DisplayNameRequest request)
    {
        var user = await users.GetUserAsync(User);
        if (user is null)
        {
            return Unauthorized();
        }

        var name = request.DisplayName.Trim();
        if (name.Length == 0 || name.Any(char.IsControl))
        {
            return BadRequest(new ProblemDetails { Title = "Enter a display name between 1 and 80 characters.", Status = 400 });
        }

        user.DisplayName = name;
        var result = await users.UpdateAsync(user);
        return result.Succeeded ? Ok(ToProfile(user)) :
            Conflict(new ProblemDetails { Title = "Profile could not be updated. Please try again.", Status = 409 });
    }

    [Authorize]
    [HttpPost("change-password")]
    [EnableRateLimiting(AccountRateLimiting.PasswordChangePolicy)]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request)
    {
        var user = await users.GetUserAsync(User);
        if (user is null)
        {
            return Unauthorized();
        }

        if (!budget.TrySpend("change-password", user.Id, 5, TimeSpan.FromMinutes(10)))
        {
            return StatusCode(429, new ProblemDetails { Title = "Too many requests. Please wait before trying again.", Status = 429 });
        }

        if (request.CurrentPassword == request.NewPassword)
        {
            return DifferentPassword();
        }

        var result = await users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            return PasswordPolicyError(result) ?? BadRequest(new ProblemDetails
                { Title = "The password could not be changed. Check your current password and try again.", Status = 400 });
        }

        emailQueue.PasswordChanged(user.Id);
        return NoContent();
    }

    private async Task<(AppUser? User, string? Token)> ResolveLinkAsync(AccountLinkRequest request, string purpose)
    {
        if (settings.Mode == AccountEmailMode.Disabled ||
            !budget.TrySpend(purpose, request.UserId, 8, TimeSpan.FromMinutes(10)))
        {
            return (null, null);
        }

        try
        {
            var bytes = WebEncoders.Base64UrlDecode(request.Token);
            var token = new UTF8Encoding(false, true).GetString(bytes);
            if (request.Token != WebEncoders.Base64UrlEncode(bytes) ||
                token != Convert.ToBase64String(Convert.FromBase64String(token)))
            {
                return (null, null);
            }

            return (await users.FindByIdAsync(request.UserId), token);
        }
        catch (Exception error) when (error is FormatException or DecoderFallbackException)
        {
            return (null, null);
        }
    }

    // Password verification alone must not trigger Identity's opportunistic rehash
    // and invalidate the verification token before ConfirmEmailAsync checks it again.
    private bool MatchesPassword(AppUser user, string password) =>
        user.PasswordHash is { } hash &&
        users.PasswordHasher.VerifyHashedPassword(user, hash, password) != PasswordVerificationResult.Failed;

    private BadRequestObjectResult DifferentPassword() =>
        BadRequest(new ProblemDetails { Title = "Choose a password different from your current password.", Status = 400 });

    private static AccountProfile ToProfile(AppUser user) =>
        new(user.DisplayName, user.Email ?? "", user.EmailConfirmed);

    private BadRequestObjectResult InvalidLink() =>
        BadRequest(new ProblemDetails { Title = "The link or credentials are invalid or the link has expired.", Status = 400 });

    // Avoid returning provider descriptions or user information in errors.
    private BadRequestObjectResult? PasswordPolicyError(IdentityResult result) =>
        result.Errors.All(error => error.Code is "PasswordTooShort" or "PasswordRequiresDigit" or
            "PasswordRequiresLower" or "PasswordRequiresUpper" or "PasswordRequiresNonAlphanumeric" or "PasswordRequiresUniqueChars")
            ? BadRequest(new ProblemDetails { Title = "Use at least six characters, including an uppercase letter, a lowercase letter, a number and a symbol.", Status = 400 })
            : null;
}
