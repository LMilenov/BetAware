using System.Text.Json;
using System.Text.Json.Serialization;
using API.Services;

namespace API.DTOs.Transactions;

internal sealed class TransactionDateConverter : JsonConverter<DateOnly>
{
    public override DateOnly Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String)
        {
            var text = reader.GetString().AsSpan();
            // Older Angular builds append .000Z when serializing noon with toISOString().
            if (text.Length > 10 &&
                (text[10..].SequenceEqual("T12:00:00Z") || text[10..].SequenceEqual("T12:00:00.000Z")))
            {
                text = text[..10];
            }

            if (TransactionCalendar.TryParseDay(text, out var day))
            {
                return day;
            }
        }

        throw new JsonException("Enter a supported transaction date in YYYY-MM-DD format.");
    }

    public override void Write(Utf8JsonWriter writer, DateOnly value, JsonSerializerOptions options) =>
        JsonSerializer.Serialize(writer, value, options);
}
