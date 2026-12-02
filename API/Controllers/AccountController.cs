using API.DTOs.Account;
using API.Entities;
using API.Interfaces;
using API.Security;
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
    ITokenService tokenService) : ControllerBase
{
    [HttpPost("register")]
    [EnableRateLimiting(AccountRateLimiting.RegisterPolicy)]
    public async Task<IActionResult> Register(RegisterDto registerDto)
    {
        var user = new AppUser
        {
            DisplayName = registerDto.DisplayName,
            Email = registerDto.Email,
            UserName = registerDto.Email
        };

        var result = await userManager.CreateAsync(user, registerDto.Password);

        if (!result.Succeeded)
        {
            return BadRequest(result.Errors);
        }

        return Ok( new
        {
            message = "User registered successfully"
        });
    }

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