using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using API.DTOs.Transactions;
using Microsoft.AspNetCore.WebUtilities;

namespace API.Services;

internal sealed record TransactionPageCursor(int Version, [property: JsonRequired] long Ticks, int Id, string Direction, string Scope)
{
    public DateTime Date => new(Ticks, DateTimeKind.Utc);
    public bool IsPrevious => Direction == "previous";

    public static string CreateScope(string userId, TransactionDateQuery dates, string? category, int pageSize) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(
            new { userId, dates.Start, dates.End, category, pageSize }))));

    public static string Encode(TransactionDto row, string scope, string direction) =>
        WebEncoders.Base64UrlEncode(JsonSerializer.SerializeToUtf8Bytes(
            new TransactionPageCursor(1, row.TransactionDate.Ticks, row.Id, direction, scope),
            CursorJsonOptions));

    public static TransactionPageCursor? Decode(string cursor, string scope)
    {
        if (cursor.Length is 0 or > 400 || cursor.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_'))
        {
            return null;
        }
        try
        {
            var value = JsonSerializer.Deserialize<TransactionPageCursor>(
                WebEncoders.Base64UrlDecode(cursor), CursorJsonOptions);
            return value is { Version: 1, Id: > 0, Direction: "previous" or "next" } &&
                value.Ticks >= 0 && value.Ticks <= DateTime.MaxValue.Ticks &&
                (value.Ticks % 10 == 0 || value.Ticks == DateTime.MaxValue.Ticks) &&
                value.Scope == scope ? value : null;
        }
        catch (Exception exception) when (exception is FormatException or JsonException)
        {
            return null;
        }
    }

    private static readonly JsonSerializerOptions CursorJsonOptions = new()
    {
        IgnoreReadOnlyProperties = true
    };
}
