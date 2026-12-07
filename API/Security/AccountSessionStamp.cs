using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using API.Entities;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;

namespace API.Security;

internal static class AccountSessionStamp
{
    internal const string Claim = "session_stamp";

    internal static string For(string stamp) =>
        WebEncoders.Base64UrlEncode(SHA256.HashData(Encoding.UTF8.GetBytes(stamp)));

    internal static async Task ValidateAsync(TokenValidatedContext context)
    {
        var userId = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        var issuedStamp = context.Principal?.FindFirstValue(Claim);
        if (string.IsNullOrEmpty(userId) || issuedStamp?.Length != 43)
        {
            context.Fail("Session expired.");
            return;
        }

        // Load only for a valid signed, unexpired JWT. A new request observes the current stamp.
        var users = context.HttpContext.RequestServices.GetRequiredService<UserManager<AppUser>>();
        var user = await users.FindByIdAsync(userId);
        if (user?.SecurityStamp is not { Length: > 0 } stamp ||
            !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(issuedStamp), Encoding.UTF8.GetBytes(For(stamp))))
        {
            context.Fail("Session expired.");
        }
    }
}
