using System.ComponentModel.DataAnnotations;

namespace API;

internal static class ApplicationCurrency
{
    public const string Code = "EUR";

    public static bool IsSupported(string? code) =>
        string.Equals(code?.Trim(), Code, StringComparison.OrdinalIgnoreCase);

    public static string DisplayCode(string code) => IsSupported(code) ? Code : code;
}

internal sealed class ApplicationCurrencyAttribute() : ValidationAttribute("Only EUR is supported.")
{
    public override bool IsValid(object? value) =>
        value is string code && ApplicationCurrency.IsSupported(code);
}
