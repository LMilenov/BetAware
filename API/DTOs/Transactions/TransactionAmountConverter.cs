using System.Buffers;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace API.DTOs.Transactions;

internal sealed partial class TransactionAmountConverter : JsonConverter<decimal>
{
    private const int MinimumCents = 1;
    private const int MaximumCents = 10_000_000;

    [GeneratedRegex(@"\A(?<sign>[+-]?)(?<whole>[0-9]*)(?:\.(?<fraction>[0-9]*))?(?:[eE](?<exponent>[+-]?[0-9]+))?\z")]
    private static partial Regex AmountPattern();

    public override decimal Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        var text = reader.TokenType switch
        {
            JsonTokenType.String => reader.GetString()!,
            JsonTokenType.Number when reader.HasValueSequence => Encoding.UTF8.GetString(reader.ValueSequence.ToArray()),
            JsonTokenType.Number => Encoding.UTF8.GetString(reader.ValueSpan),
            _ => throw new JsonException("Enter a numeric transaction amount.")
        };

        var match = AmountPattern().Match(text);
        if (!match.Success)
        {
            throw new JsonException("Enter a numeric transaction amount.");
        }

        var fraction = match.Groups["fraction"].ValueSpan;
        var digits = string.Concat(match.Groups["whole"].ValueSpan, fraction).AsSpan().TrimStart('0');
        var significant = digits.TrimEnd('0');
        var exponentText = match.Groups["exponent"].ValueSpan;
        var exponent = 0;
        if (significant.IsEmpty || match.Groups["sign"].Value == "-" ||
            (!exponentText.IsEmpty && !int.TryParse(exponentText, NumberStyles.AllowLeadingSign,
                CultureInfo.InvariantCulture, out exponent)))
        {
            throw AmountOutOfRange();
        }

        // Compute the exact decimal shift before converting any digits to a numeric type.
        var shift = (long)exponent + 2 - fraction.Length + digits.Length - significant.Length;
        if (shift < 0)
        {
            throw new JsonException("Enter an amount in whole cents.");
        }

        if (significant.Length + shift > 8)
        {
            throw AmountOutOfRange();
        }

        var cents = int.Parse(significant, CultureInfo.InvariantCulture);
        for (var index = 0; index < shift; index++)
        {
            cents *= 10;
        }

        if (cents is < MinimumCents or > MaximumCents)
        {
            throw AmountOutOfRange();
        }

        return cents / 100m;
    }

    public override void Write(Utf8JsonWriter writer, decimal value, JsonSerializerOptions options) =>
        writer.WriteNumberValue(value);

    private static JsonException AmountOutOfRange() =>
        new("Enter an amount from 0.01 to 100000.00.");
}
