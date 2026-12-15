using API.Data.Configurations;
using API.Entities;
using API.Entities.FinancialGoals;
using API.Entities.Alternatives;
using API.Entities.Investments;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace API.Data;

public class AppDbContext : IdentityDbContext<AppUser>
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
        
    }
    public DbSet<AccountProtectionKey> AccountProtectionKeys => Set<AccountProtectionKey>();
    public DbSet<GamblingTransaction> GamblingTransactions { get; set; }
    public DbSet<Alternative> Alternatives { get; set; }
    public DbSet<InvestmentScenario> InvestmentScenarios { get; set; }

    public DbSet<FinancialGoal> FinancialGoals => Set<FinancialGoal>();
    public DbSet<GoalContribution> GoalContributions => Set<GoalContribution>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.ApplyConfiguration(new FinancialGoalConfiguration());
        builder.ApplyConfiguration(new GoalContributionConfiguration());
    }
}
