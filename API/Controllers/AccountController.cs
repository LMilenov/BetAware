using API.DTOs.Account;
using API.Entities;
using API.Interfaces;
using API.Security;
using API.Services.Accounts;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace API.Controllers;

[ApiController]
[RequestSizeLimit(16 * 1024)]
[Route("api/[controller]")]
public class AccountController(
    UserManager<AppUser> userManager,
    SignInManager<AppUser> signInManager,
    ITokenService tokenService,
    AccountEmailQueue emailQueue) : ControllerBase
{
    [HttpPost("register")]
    [EnableRateLimiting(AccountRateLimiting.RegisterPolicy)]
    public async Task<IActionResult> Register(RegisterDto registerDto)
    {
        if (registerDto.DisplayName.Any(char.IsControl))
        {
            return BadRequest(new ProblemDetails { Title = "Enter a valid display name.", Status = 400 });
        }

        var user = new AppUser
        {
            DisplayName = registerDto.DisplayName.Trim(),
            Email = registerDto.Email,
            UserName = registerDto.Email
        };

        IdentityResult result;
        try
        {
            result = await userManager.CreateAsync(user, registerDto.Password);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "UserNameIndex" })
        {
            return RegistrationResponse();
        }

        if (result.Succeeded)
        {
            emailQueue.RequestLink(AccountEmailKind.Verify, registerDto.Email, userManager.NormalizeEmail(registerDto.Email));
        }
        else if (!result.Errors.All(error => error.Code is "DuplicateUserName" or "DuplicateEmail"))
        {
            return BadRequest(result.Errors.Where(error => error.Code is not ("DuplicateUserName" or "DuplicateEmail")));
        }

        return RegistrationResponse();
    }

    private IActionResult RegistrationResponse() =>
        Ok(new { message = "If registration succeeded, you can sign in and verify your email from My Account." });

    [HttpPost("login")]
    [EnableRateLimiting(AccountRateLimiting.LoginPolicy)]
    public async Task<IActionResult> Login(LoginDto loginDto)
    {
        var user = await userManager.FindByEmailAsync(loginDto.Email);

        if (user == null)
        {
            return Unauthorized("Invalid email or password");
        }

        var result = await signInManager.CheckPasswordSignInAsync(
            user, loginDto.Password, lockoutOnFailure: true);

        if (!result.Succeeded)
        {
            return Unauthorized("Invalid email or password");
        }

        var token = await tokenService.CreateToken(user);

        return Ok(new
        {
            token
        });
    }
}