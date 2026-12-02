using Microsoft.Extensions.Diagnostics.HealthChecks;
using Npgsql;

namespace API.Operations;

internal sealed class PostgresReadinessCheck(IConfiguration configuration) : IHealthCheck
{
    internal static readonly TimeSpan Timeout = TimeSpan.FromSeconds(3);

    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(Timeout);
        try
        {
            var connectionOptions = new NpgsqlConnectionStringBuilder(
                configuration.GetConnectionString("DefaultConnection"))
            {
                Timeout = (int)Timeout.TotalSeconds,
                CommandTimeout = (int)Timeout.TotalSeconds,
                CancellationTimeout = 500
            };
            await using var connection = new NpgsqlConnection(connectionOptions.ConnectionString);
            await connection.OpenAsync(deadline.Token);
            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT 1";
            await command.ExecuteScalarAsync(deadline.Token);
            return HealthCheckResult.Healthy();
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return HealthCheckResult.Unhealthy("Database probe timed out.");
        }
        catch (NpgsqlException) when (!cancellationToken.IsCancellationRequested)
        {
            return HealthCheckResult.Unhealthy("Database probe failed.");
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested &&
            exception is InvalidOperationException or ArgumentException)
        {
            return HealthCheckResult.Unhealthy("Database probe could not start.");
        }
    }
}
