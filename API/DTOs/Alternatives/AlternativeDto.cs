namespace API.DTOs.Alternatives;

public class AlternativeDto
{
    public int Id { get; set; }

    public string? Description { get; set; }

    public string? ImageUrl { get; set; }

    public string Name { get; set; } = string.Empty;

    public string Category { get; set; } = string.Empty;

    public decimal Price { get; set; }

    public string Currency => ApplicationCurrency.Code;

    public int Quantity { get; set; }

    public decimal TotalCost { get; set; }

    public decimal PercentageOfLoss { get; set; }
    public decimal RemainingAmount { get; set; }

    public AlternativeMoneyPresentation Presentation => new(
        AlternativeMoneyPresentation.Format(Price),
        AlternativeMoneyPresentation.Format(TotalCost),
        AlternativeMoneyPresentation.Format(RemainingAmount),
        Price is > 0 and < 0.01m);
}