using System.Globalization;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using API.Entities;
using API.Interfaces;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;

namespace API.Services;

public class TokenService(IConfiguration configuration, UserManager<AppUser> userManager, TimeSpan lifetime)
    : ITokenService
{
    internal static TimeSpan ReadLifetime(IConfiguration configuration)
    {
        const int defaultMinutes = 60;
        const int maximumMinutes = 24 * 60;
        var configuredValue = configuration["Jwt:LifetimeMinutes"];
        if (configuredValue is null)
        {
            return TimeSpan.FromMinutes(defaultMinutes);
        }

        if (!int.TryParse(configuredValue, NumberStyles.Integer, CultureInfo.InvariantCulture, out var minutes) ||
            minutes is < 1 or > maximumMinutes)
        {
            throw new InvalidOperationException($"Jwt:LifetimeMinutes must be an integer between 1 and {maximumMinutes}.");
        }

        return TimeSpan.FromMinutes(minutes);
    }

    public async Task<string> CreateToken(AppUser user)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id),
            new(ClaimTypes.Email, user.Email ?? string.Empty),
            new(ClaimTypes.Name, user.UserName ?? string.Empty),
            new("fullName", user.DisplayName ?? string.Empty)
        };

        var roles = await userManager.GetRolesAsync(user);

        foreach (var role in roles)
        {
            claims.Add(
                new Claim(ClaimTypes.Role, role)
            );
        }

        var key = new SymmetricSecurityKey(
            Encoding.UTF8.GetBytes(
                configuration["Jwt:Key"]!
            )
        );

        var credentials = new SigningCredentials(
            key,
            SecurityAlgorithms.HmacSha512Signature
        );

        var tokenDescriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            Expires = DateTime.UtcNow.Add(lifetime),
            Issuer = configuration["Jwt:Issuer"],
            Audience = configuration["Jwt:Audience"],
            SigningCredentials = credentials
        };

        var tokenHandler = new JwtSecurityTokenHandler();

        var token = tokenHandler.CreateToken(
            tokenDescriptor
        );

        return tokenHandler.WriteToken(token);
    }
}