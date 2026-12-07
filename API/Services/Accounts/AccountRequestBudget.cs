using System.Security.Cryptography;
using System.Text;

namespace API.Services.Accounts;

// Bounded per-instance budget. The existing transport-IP policies run before model binding.
public sealed class AccountRequestBudget(TimeProvider clock)
{
    private readonly Dictionary<string, (DateTimeOffset End, int Count)> entries = new();
    private readonly byte[] key = RandomNumberGenerator.GetBytes(32);
    private DateTimeOffset nextCleanup = DateTimeOffset.MinValue;

    internal bool TrySpend(string purpose, string account, int limit, TimeSpan window)
    {
        var bucket = Convert.ToHexString(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes($"{purpose}\0{account}")));
        lock (entries)
        {
            var now = clock.GetUtcNow();
            if (now >= nextCleanup)
            {
                foreach (var entry in entries.Where(item => item.Value.End <= now).ToArray())
                {
                    entries.Remove(entry.Key);
                }
                nextCleanup = now.AddMinutes(1);
            }

            var existing = entries.GetValueOrDefault(bucket);
            if (existing.End <= now)
            {
                if (entries.Count >= 8192 && !entries.ContainsKey(bucket))
                {
                    return false;
                }
                existing = (now + window, 0);
            }
            if (existing.Count >= limit)
            {
                return false;
            }
            entries[bucket] = (existing.End, existing.Count + 1);
            return true;
        }
    }
}
