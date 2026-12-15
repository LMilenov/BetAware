using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;

namespace API.Services;

internal sealed record FinancialGoalHistoryCursor(int Format, long Version, string Scope, DateOnly Day, Guid Id)
{
    internal static string CreateScope(string owner, Guid goalId, int pageSize) =>
        Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { owner, goalId, pageSize })));

    internal string Encode() => WebEncoders.Base64UrlEncode(JsonSerializer.SerializeToUtf8Bytes(this));

    internal static FinancialGoalHistoryCursor? Decode(string cursor, string scope)
    {
        if (cursor.Length is 0 or > 400 || cursor.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_'))
            return null;
        try
        {
            var value = JsonSerializer.Deserialize<FinancialGoalHistoryCursor>(WebEncoders.Base64UrlDecode(cursor));
            return value is { Format: 1, Version: > 0, Day.Year: >= 2000 and <= 2100 } &&
                value.Id != Guid.Empty && value.Scope == scope && value.Encode() == cursor ? value : null;
        }
        catch (Exception exception) when (exception is FormatException or JsonException)
        {
            return null;
        }
    }

    internal static string FormatVersion(long version) => version.ToString(CultureInfo.InvariantCulture);
}
