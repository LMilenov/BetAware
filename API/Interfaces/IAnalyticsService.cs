using API.DTOs.Analytics;

namespace API.Interfaces;

public interface IAnalyticsService
{
    Task<AnalyticsResponse> GetAsync(string userId, AnalyticsQuery query, CancellationToken cancellationToken);
}
