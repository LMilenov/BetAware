using API.DTOs.Dashboard;
using API.Enums;

namespace API.Interfaces;

public interface IDashboardService
{
    Task<DashboardDto> GetDashboardAsync(
        string userId,
        DateOnly? startDate = null,
        DateOnly? endDate = null,
        TransactionType? type = null,
        GamblingCategory? category = null,
        int years = 1);

    Task<List<MonthlyStatisticsDto>> GetMonthlyStatisticsAsync(
        string userId,
        int year);

    Task<List<CategoryStatisticsDto>> GetCategoryStatisticsAsync(
        string userId,
        DateOnly? startDate = null,
        DateOnly? endDate = null);
}