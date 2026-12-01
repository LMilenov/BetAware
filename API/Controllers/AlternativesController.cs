using System.Security.Claims;
using API.DTOs.Alternatives;
using API.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AlternativesController(IAlternativesService alternativesService) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> GetAlternatives(string? category, string? search, decimal? maxPrice)
    {
        var userId = User.FindFirstValue(
            ClaimTypes.NameIdentifier
        );

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var alternatives = await alternativesService.GetAlternativesAsync(userId, category, search, maxPrice);

        if (alternatives is null)
        {
            return Problem(
                statusCode: StatusCodes.Status422UnprocessableEntity,
                title: "Recorded losses exceed the supported calculation range.");
        }

        return Ok(alternatives);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetAlternative(int id)
    {
        var alternative = await alternativesService.GetAlternativeAsync(id);

        if (alternative == null)
        {
            return NotFound();
        }

        return Ok(alternative);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> CreateAlternative(CreateAlternativeDto dto)
    {
        var alternative =
            await alternativesService.CreateAlternativeAsync(dto);

        return Ok(alternative);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpdateAlternative(int id, UpdateAlternativeDto dto)
    {
        var (alternative, hasCurrencyConflict) =
            await alternativesService.UpdateAlternativeAsync(
                id,
                dto
            );

        if (hasCurrencyConflict)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: "Incompatible alternative currency",
                detail: "Existing alternatives in an unsupported currency cannot be updated.");
        }

        if (alternative == null)
        {
            return NotFound();
        }

        return Ok(alternative);
    }

    [HttpDelete("{id:int}")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> DeleteAlternative(int id)
    {
        var deleted =
            await alternativesService.DeleteAlternativeAsync(id);

        if (!deleted)
        {
            return NotFound();
        }

        return NoContent();
    }
}