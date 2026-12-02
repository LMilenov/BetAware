namespace API.DTOs.Alternatives;

public sealed record AlternativesCatalogDto(decimal TotalLost, IReadOnlyList<AlternativeDto> Items)
{
    public string TotalLostDisplay => AlternativeMoneyPresentation.Format(TotalLost);

    public string Currency => ApplicationCurrency.Code;
}
