using System.ComponentModel.DataAnnotations;

namespace API.DTOs.Account;

public class RegisterDto
{
    [Required, StringLength(80)]
    public string DisplayName { get; set; } = string.Empty;
    [Required, EmailAddress, StringLength(256)]
    public string Email { get; set; } = string.Empty;
    [Required, StringLength(256)]
    public string Password { get; set; } = string.Empty;
}