using System.Text.Json;
using System.Text.Json.Serialization;

namespace API.DTOs.Transactions;

internal sealed class TransactionNameConverter<T> : JsonConverter<T> where T : struct, Enum
{
    private static readonly string[] Names = Enum.GetNames<T>();

    public override T Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        var name = reader.TokenType == JsonTokenType.String ? reader.GetString() : null;
        if (!Names.Contains(name, StringComparer.OrdinalIgnoreCase))
        {
            throw new JsonException($"Select one of: {string.Join(", ", Names)}.");
        }

        return Enum.Parse<T>(name!, ignoreCase: true);
    }

    public override void Write(Utf8JsonWriter writer, T value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.ToString());
}
