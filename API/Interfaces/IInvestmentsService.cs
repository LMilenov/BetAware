using API.DTOs.Investments;

namespace API.Interfaces;

public interface IInvestmentsService
{
    Task<List<InvestmentScenarioDto>> GetInvestmentScenariosAsync();

    Task<InvestmentScenarioDto?> GetInvestmentScenarioAsync(int id);
    Task<InvestmentHorizonsDto?> GetInvestmentHorizonsAsync(string userId, CancellationToken cancellationToken);
    Task<List<InvestmentPotentialDto>> GetInvestmentPotentialAsync(string userId, int years);
    Task<List<InvestmentPotentialDto>> GetInvestmentPotentialForBudgetAsync(decimal budget, int years);
}