namespace API.DTOs.Investments;

public sealed record InvestmentHorizonsDto(
    string Currency,
    string Budget,
    int UndatedTransactions,
    IReadOnlyList<int> Horizons,
    IReadOnlyList<InvestmentHorizonScenario> Scenarios);

public sealed record InvestmentHorizonScenario(
    int Id,
    string Name,
    string Description,
    string? Risk,
    IReadOnlyList<InvestmentPotentialDto> Projections);
