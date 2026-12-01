using System.Globalization;
using API.Data;
using API.DTOs.Alternatives;
using API.Entities.Alternatives;
using API.Enums;
using API.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace API.Services;

public class AlternativesService(AppDbContext context) : IAlternativesService
{
    public async Task<AlternativesCatalogDto?> GetCatalogAsync(string userId, string? category = null, string? search = null, decimal? maxPrice = null)
    {
        var lossTotal = await context.GamblingTransactions
            .Where(x => x.UserId == userId && x.Type == TransactionType.Loss && x.Amount > 0)
            .GroupBy(_ => 1)
            .Select(losses => losses.Sum(x => x.Amount).ToString())
            .SingleOrDefaultAsync();

        decimal totalLost = 0;
        if (lossTotal is not null && !TryReadDecimal(lossTotal, out totalLost))
        {
            return null;
        }

        var query = AvailableAlternatives();

        if (!string.IsNullOrWhiteSpace(category))
        {
            query = query.Where(x =>
                x.Category.ToLower() == category.ToLower());
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            query = query.Where(x =>
                x.Name.ToLower().Contains(search.ToLower()));
        }

        var alternatives = await ReadCatalogPrices(query).ToListAsync();
        var results = new List<AlternativeDto>();

        foreach (var alternative in alternatives)
        {
            if (!ApplicationCurrency.IsSupported(alternative.Currency) ||
                !TryReadDecimal(alternative.PriceText, out var price) ||
                (maxPrice.HasValue && price > maxPrice.Value))
            {
                continue;
            }

            var calculation = CalculateAlternative(alternative, price, totalLost);
            if (calculation is not null)
            {
                results.Add(calculation);
            }
        }

        return new AlternativesCatalogDto(totalLost, results);
    }

    public async Task<AlternativeDto> CreateAlternativeAsync(CreateAlternativeDto dto)
    {
        var alternative = new Alternative
        {
            Name = dto.Name,
            Category = dto.Category,
            Price = dto.Price,
            Currency = ApplicationCurrency.Code,
            ImageUrl = dto.ImageUrl,
            Description = dto.Description,
            IsActive = dto.IsActive
        };

        context.Alternatives.Add(alternative);

        await context.SaveChangesAsync();

        return new AlternativeDto
        {
            Id = alternative.Id,
            Description = alternative.Description,
            ImageUrl = alternative.ImageUrl,
            Name = alternative.Name,
            Category = alternative.Category,
            Price = alternative.Price,
            Quantity = 1,
            TotalCost = alternative.Price,
            PercentageOfLoss = 0,
            RemainingAmount = 0
        };
    }

    public async Task<AlternativeDto?> GetAlternativeAsync(int id)
    {
        var alternative = await ReadCatalogPrices(AvailableAlternatives().Where(x => x.Id == id)).FirstOrDefaultAsync();

        if (alternative is null || !ApplicationCurrency.IsSupported(alternative.Currency) ||
            !TryReadDecimal(alternative.PriceText, out var price))
        {
            return null;
        }

        return new AlternativeDto
        {
            Id = alternative.Id,
            Description = alternative.Description,
            ImageUrl = alternative.ImageUrl,
            Name = alternative.Name,
            Category = alternative.Category,
            Price = price,
            Quantity = 1,
            TotalCost = price,
            PercentageOfLoss = 0,
            RemainingAmount = 0
        };
    }

    public async Task<(AlternativeDto? Alternative, bool HasCurrencyConflict)> UpdateAlternativeAsync(int id, UpdateAlternativeDto dto)
    {
        var alternative = await context.Alternatives
            .FirstOrDefaultAsync(x => x.Id == id);

        if (alternative == null)
        {
            return (null, false);
        }

        if (!ApplicationCurrency.IsSupported(alternative.Currency))
        {
            return (null, true);
        }

        alternative.Name = dto.Name;
        alternative.Category = dto.Category;
        alternative.Price = dto.Price;
        alternative.ImageUrl = dto.ImageUrl;
        alternative.Description = dto.Description;
        alternative.IsActive = dto.IsActive;

        await context.SaveChangesAsync();

        return (new AlternativeDto
        {
            Id = alternative.Id,
            Description = alternative.Description,
            ImageUrl = alternative.ImageUrl,
            Name = alternative.Name,
            Category = alternative.Category,
            Price = alternative.Price,
            Quantity = 1,
            TotalCost = alternative.Price,
            PercentageOfLoss = 0,
            RemainingAmount = 0
        }, false);
    }

    public async Task<bool> DeleteAlternativeAsync(int id)
    {
        var alternative = await context.Alternatives
            .FirstOrDefaultAsync(x => x.Id == id);

        if (alternative == null)
        {
            return false;
        }

        context.Alternatives.Remove(alternative);

        await context.SaveChangesAsync();

        return true;
    }

    private const decimal SmallestPositivePrice = 0.0000000000000000000000000001m;

    private IQueryable<Alternative> AvailableAlternatives() =>
        context.Alternatives.AsNoTracking()
            .Where(x => x.IsActive && x.Price >= SmallestPositivePrice && x.Price <= decimal.MaxValue);

    // PostgreSQL numeric can exceed decimal's range or precision. Read it as text
    // so an unrepresentable price can be skipped without rounding it or aborting the catalog.
    private static IQueryable<CatalogPrice> ReadCatalogPrices(IQueryable<Alternative> query) =>
        query.Select(x => new CatalogPrice(x.Id, x.Name, x.Category, x.Currency, x.Price.ToString(), x.Description, x.ImageUrl));

    private static bool TryReadDecimal(string text, out decimal amount) =>
        decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out amount)
        && StripTrailingFractionalZeros(text) == StripTrailingFractionalZeros(amount.ToString(CultureInfo.InvariantCulture));

    private static string StripTrailingFractionalZeros(string text) =>
        text.Contains('.') ? text.TrimEnd('0').TrimEnd('.') : text;

    private static AlternativeDto? CalculateAlternative(CatalogPrice alternative, decimal price, decimal budget)
    {
        try
        {
            var remainingAmount = budget % price;
            var totalCost = budget - remainingAmount;
            if (budget - totalCost != remainingAmount)
            {
                return null;
            }

            // Removing the remainder first avoids rounding a budget just below a whole unit up.
            var units = decimal.Round(totalCost / price, 0);
            if (units > int.MaxValue)
            {
                return null;
            }

            return new AlternativeDto
            {
                Id = alternative.Id,
                Description = alternative.Description,
                ImageUrl = alternative.ImageUrl,
                Name = alternative.Name,
                Category = alternative.Category,
                Price = price,
                Quantity = (int)units,
                TotalCost = totalCost,
                PercentageOfLoss = budget > 0 ? Math.Round(totalCost / budget * 100, 2) : 0,
                RemainingAmount = remainingAmount
            };
        }
        catch (OverflowException)
        {
            return null;
        }
    }

    private sealed record CatalogPrice(int Id, string Name, string Category, string Currency, string PriceText,
        string? Description, string? ImageUrl);
}
