using System.Security.Claims;
using API.Data;
using API.DTOs.Transactions;
using API.Entities;
using API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class TransactionsController(AppDbContext context, TimeProvider clock) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> CreateTransaction(CreateTransactionDto transactionDto)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        if (!ValidateTransactionDay(transactionDto))
        {
            return ValidationProblem(ModelState);
        }

        var transaction = new GamblingTransaction
        {
            Amount = transactionDto.Amount!.Value,
            Type = transactionDto.Type!.Value,
            Category = transactionDto.Category!.Value,
            TransactionDate = TransactionCalendar.ToStoredTimestamp(transactionDto.TransactionDate!.Value),
            Note = transactionDto.GetNormalizedNote(),

            UserId = userId,
            CreatedAt = DateTime.UtcNow
        };

        context.GamblingTransactions.Add(transaction);

        await context.SaveChangesAsync();

        return Ok(new
        {
            message = "Transaction created successfully"
        });
    }

    [HttpGet]
    public async Task<IActionResult> GetTransactions([FromQuery] TransactionDateQuery dates)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var query = TransactionCalendar.ApplyRange(
            context.GamblingTransactions.Where(x => x.UserId == userId), dates.Start, dates.End);

        var transactions = await query
            .OrderByDescending(x => x.TransactionDate)
            .Select(x => new TransactionDto
            {
                Id = x.Id,
                Amount = x.Amount,
                Type = x.Type,
                Category = x.Category,
                TransactionDate = x.TransactionDate,
                Note = x.Note,
                CreatedAt = x.CreatedAt,
                UpdatedAt = x.UpdatedAt
            })
            .ToListAsync();

        return Ok(transactions);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetTransaction(int id)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var transaction = await context.GamblingTransactions
             .Where(x => x.Id == id && x.UserId == userId)
             .Select(x => new TransactionDto
             {
                 Id = x.Id,
                 Amount = x.Amount,
                 Type = x.Type,
                 Category = x.Category,
                 TransactionDate = x.TransactionDate,
                 Note = x.Note,
                 CreatedAt = x.CreatedAt,
                 UpdatedAt = x.UpdatedAt
             })
             .FirstOrDefaultAsync();

        if (transaction == null)
        {
            return NotFound();
        }

        return Ok(transaction);
    }

    [HttpPut("{id}")]
    public async Task<IActionResult> UpdateTransaction(int id, UpdateTransactionDto transactionDto)
    {

        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var transaction = await context.GamblingTransactions
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);

        if (transaction == null)
        {
            return NotFound();
        }

        if (!ValidateTransactionDay(transactionDto))
        {
            return ValidationProblem(ModelState);
        }

        transaction.Amount = transactionDto.Amount!.Value;
        transaction.Type = transactionDto.Type!.Value;
        transaction.Category = transactionDto.Category!.Value;
        var day = transactionDto.TransactionDate!.Value;
        if (TransactionCalendar.GetStoredDay(transaction.TransactionDate) != day)
        {
            transaction.TransactionDate = TransactionCalendar.ToStoredTimestamp(day);
        }
        transaction.Note = transactionDto.GetNormalizedNote();
        transaction.UpdatedAt = DateTime.UtcNow;

        await context.SaveChangesAsync();

        return Ok(new
        {
            message = "Transaction updated successfully"
        });
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteTransaction(int id)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        var transaction = await context.GamblingTransactions
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);

        if (transaction == null)
        {
            return NotFound();
        }

        context.GamblingTransactions.Remove(transaction);

        await context.SaveChangesAsync();

        return Ok(new
        {
            message = "Transaction deleted successfully"
        });
    }

    private bool ValidateTransactionDay(TransactionWriteDto transaction)
    {
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(transaction.TimeZone, out var timeZone) ||
            (!timeZone.HasIanaId && transaction.TimeZone != "UTC"))
        {
            ModelState.AddModelError(nameof(transaction.TimeZone), "Enter a supported IANA time zone.");
            return false;
        }

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.GetUtcNow(), timeZone).DateTime);
        if (transaction.TransactionDate > today)
        {
            ModelState.AddModelError(nameof(transaction.TransactionDate), "The transaction date cannot be in the future.");
            return false;
        }

        return true;
    }
}