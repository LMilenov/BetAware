using System.Globalization;

namespace API.DTOs.Alternatives;

public sealed record AlternativeMoneyPresentation(
    string Price, string TotalCost, string RemainingAmount, bool PriceBelowOneCent)
{
    internal static string Format(decimal amount) =>
        decimal.Round(amount, 2, MidpointRounding.AwayFromZero).ToString("N2", CultureInfo.InvariantCulture);
}
