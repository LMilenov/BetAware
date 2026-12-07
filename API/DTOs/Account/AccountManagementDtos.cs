using System.ComponentModel.DataAnnotations;

namespace API.DTOs.Account;

public sealed class AccountEmailRequest
{
    [Required, EmailAddress, StringLength(256)]
    public string Email { get; set; } = "";
}

public abstract class AccountLinkRequest
{
    [Required, StringLength(450)]
    public string UserId { get; set; } = "";

    [Required, StringLength(2048)]
    public string Token { get; set; } = "";
}

public sealed class ResetPasswordRequest : AccountLinkRequest
{
    [Required, StringLength(256)]
    public string NewPassword { get; set; } = "";
}

public sealed class ConfirmEmailRequest : AccountLinkRequest
{
    [Required(AllowEmptyStrings = false), StringLength(256)]
    public string CurrentPassword { get; set; } = "";
}

public sealed class ChangePasswordRequest
{
    [Required, StringLength(256)]
    public string CurrentPassword { get; set; } = "";

    [Required, StringLength(256)]
    public string NewPassword { get; set; } = "";
}

public sealed class DisplayNameRequest
{
    [Required, StringLength(80)]
    public string DisplayName { get; set; } = "";
}

public sealed record AccountProfile(string DisplayName, string Email, bool EmailVerified);
