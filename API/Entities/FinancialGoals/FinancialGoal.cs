namespace API.Entities.FinancialGoals;

public sealed class FinancialGoal
{
    public Guid Id { get; set; }
    public string UserId { get; set; } = null!;
    public Guid RequestId { get; set; }
    public string Name { get; set; } = null!;
    public string? Description { get; set; }
    public string Category { get; set; } = null!;
    public decimal TargetAmount { get; set; }
    public DateOnly? TargetDate { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset? UpdatedAtUtc { get; set; }
    public long Version { get; set; } = 1;
    public ICollection<GoalContribution> Contributions { get; } = new List<GoalContribution>();
}
