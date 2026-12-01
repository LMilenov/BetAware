using API.DTOs.Alternatives;

namespace API.Interfaces;

public interface IAlternativesService
{
    Task<AlternativesCatalogDto?> GetCatalogAsync(string userId, string? category = null, string? search = null, decimal? maxPrice = null);
    Task<AlternativeDto?> GetAlternativeAsync(int id);
    Task<AlternativeDto> CreateAlternativeAsync(CreateAlternativeDto dto);
    Task<(AlternativeDto? Alternative, bool HasCurrencyConflict)> UpdateAlternativeAsync(int id, UpdateAlternativeDto dto);
    Task<bool> DeleteAlternativeAsync(int id);
}