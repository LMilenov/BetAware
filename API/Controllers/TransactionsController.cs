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

        var transactions = await SelectTransactions(query.OrderByDescending(x => x.TransactionDate)).ToListAsync();

        return Ok(transactions);
    }

    [HttpGet("page")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> GetPage(
        [FromQuery] TransactionDateQuery dates, string? category, string? cursor,
        int pageSize = 20, CancellationToken cancellationToken = default)
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        if (pageSize is not (20 or 50 or 100))
        {
            ModelState.AddModelError(nameof(pageSize), "Select a page size of 20, 50, or 100.");
            return ValidationProblem(ModelState);
        }

        API.Enums.GamblingCategory? categoryFilter = null;
        if (category is not null)
        {
            if (!Enum.TryParse<API.Enums.GamblingCategory>(category, true, out var selected) ||
                !string.Equals(selected.ToString(), category, StringComparison.OrdinalIgnoreCase) ||
                !Enum.IsDefined(selected))
            {
                ModelState.AddModelError(nameof(category), "Select a valid transaction category.");
                return ValidationProblem(ModelState);
            }
            category = selected.ToString();
            categoryFilter = selected;
        }

        var scope = TransactionPageCursor.CreateScope(userId, dates, category, pageSize);
        var anchor = cursor is null ? null : TransactionPageCursor.Decode(cursor, scope);
        if (Request.Query.ContainsKey(nameof(cursor)) && anchor is null)
        {
            ModelState.AddModelError(nameof(cursor), "The cursor is invalid for this transaction list.");
            return ValidationProblem(ModelState);
        }

        var previous = anchor?.IsPrevious == true;
        IQueryable<GamblingTransaction> source = context.GamblingTransactions;
        if (anchor is not null)
        {
            // PostgreSQL can seek on both sort keys using a single row comparison.
            source = previous
                ? context.GamblingTransactions.FromSql($"""SELECT * FROM "GamblingTransactions" WHERE ("TransactionDate", "Id") > ({anchor.Date}, {anchor.Id})""")
                : context.GamblingTransactions.FromSql($"""SELECT * FROM "GamblingTransactions" WHERE ("TransactionDate", "Id") < ({anchor.Date}, {anchor.Id})""");
        }
        var query = TransactionCalendar.ApplyRange(source.Where(x => x.UserId == userId), dates.Start, dates.End);
        if (categoryFilter is { } filter)
        {
            query = query.Where(x => x.Category == filter);
        }

        var ordered = previous
            ? query.OrderBy(x => x.TransactionDate).ThenBy(x => x.Id)
            : query.OrderByDescending(x => x.TransactionDate).ThenByDescending(x => x.Id);
        var rows = await SelectTransactions(ordered.Take(pageSize + 1)).ToListAsync(cancellationToken);
        var hasMore = rows.Count > pageSize;
        if (hasMore)
        {
            rows.RemoveAt(pageSize);
        }
        if (previous)
        {
            rows.Reverse();
        }

        var previousCursor = rows.Count > 0 && (previous ? hasMore : anchor is not null)
            ? TransactionPageCursor.Encode(rows[0], scope, "previous") : null;
        var nextCursor = rows.Count > 0 && (previous ? anchor is not null : hasMore)
            ? TransactionPageCursor.Encode(rows[^1], scope, "next") : null;
        return Ok(new TransactionPageDto(rows, pageSize, previousCursor, nextCursor));
    }

    private static IQueryable<TransactionDto> SelectTransactions(IQueryable<GamblingTransaction> query) =>
        query.Select(x => new TransactionDto
        {
            Id = x.Id,
            Amount = x.Amount,
            Type = x.Type,
            Category = x.Category,
            TransactionDate = x.TransactionDate,
            Note = x.Note,
            CreatedAt = x.CreatedAt,
            UpdatedAt = x.UpdatedAt
        });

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