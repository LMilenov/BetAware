namespace API.Entities.FinancialGoals;

public sealed class GoalContribution
{
    public Guid Id { get; set; }
    public Guid GoalId { get; set; }
    public FinancialGoal Goal { get; set; } = null!;
    public Guid RequestId { get; set; }
    public decimal? Amount { get; set; }
    public DateOnly? ContributionDate { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset? CreatedAtUtc { get; set; }
    public DateTimeOffset? UpdatedAtUtc { get; set; }
    public DateTimeOffset? DeletedAtUtc { get; set; }

    internal void Remove(DateTimeOffset now)
    {
        Amount = null;
        ContributionDate = null;
        Note = null;
        CreatedAtUtc = null;
        UpdatedAtUtc = null;
        DeletedAtUtc = now;
    }
}
