namespace API.DTOs.Alternatives;

public sealed record AlternativesCatalogDto(decimal TotalLost, IReadOnlyList<AlternativeDto> Items)
{
    public string Currency => ApplicationCurrency.Code;
}
