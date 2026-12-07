using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace API.Services.Accounts;

internal sealed class MailjetAccountEmailTransport(
    HttpClient http, AccountEmailSettings settings, ILogger<MailjetAccountEmailTransport> logger) : IAccountEmailTransport
{
    private static readonly JsonSerializerOptions PayloadOptions = new()
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public async Task SendAsync(AccountEmail email, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.mailjet.com/v3.1/send");
        var credentials = Encoding.ASCII.GetBytes($"{settings.MailjetApiKey}:{settings.MailjetSecretKey}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(credentials));
        request.Content = JsonContent.Create(new
        {
            Messages = new[]
            {
                new
                {
                    From = new { Email = settings.Sender, Name = settings.SenderName },
                    To = new[] { new { Email = email.Recipient } },
                    email.Subject,
                    TextPart = email.Text,
                    HTMLPart = email.Html,
                    TrackClicks = "disabled",
                    TrackOpens = "disabled"
                }
            }
        }, options: PayloadOptions);

        // The registered client bounds the entire response, including the body, by time and size.
        using var response = await http.SendAsync(request, cancellationToken);
        SendResponse? body;
        try
        {
            body = await response.Content.ReadFromJsonAsync<SendResponse>(cancellationToken);
        }
        catch (JsonException)
        {
            throw new MailjetDeliveryException(response.StatusCode, null, null, "Unreadable provider response.");
        }

        if (response.IsSuccessStatusCode &&
            body?.Messages is [{ Status: "success" } accepted])
        {
            // Only a numeric Mailjet identifier can enter the logs.
            if (accepted.To is [{ MessageID: > 0 } recipient])
            {
                logger.LogInformation("Mailjet accepted account email (HTTP {Status}, message ID {MessageId}).",
                    (int)response.StatusCode, recipient.MessageID);
            }
            return;
        }

        var error = body?.Messages?.FirstOrDefault()?.Errors?.FirstOrDefault();
        var code = error?.ErrorCode ?? body?.ErrorCode;
        var identifier = error?.ErrorIdentifier ?? body?.ErrorIdentifier;
        // Provider free text can echo credentials, addresses and links. Translate documented codes to fixed descriptions.
        var reason = code switch
        {
            "mj-0001" => "API key suspended.",
            "mj-0015" => "API credentials rejected.",
            "mj-0002" or "mj-0003" or "mj-0004" or "mj-0005" or "mj-0006" or "mj-0007" or "mj-0008"
                or "mj-0011" or "mj-0012" or "mj-0013" or "send-0003" => "Invalid message payload.",
            "send-0006" => "Sender header permission denied.",
            "send-0007" or "send-0008" => "Sender not authorized.",
            _ when response.StatusCode == HttpStatusCode.TooManyRequests => "Provider rate limit reached.",
            _ when (int)response.StatusCode >= 500 => "Provider service error.",
            _ when body?.Messages is [{ Status: "error" }] => "Provider rejected the message.",
            _ when response.IsSuccessStatusCode => "No successful message status in provider response.",
            _ => "Provider rejected the request."
        };
        throw new MailjetDeliveryException(response.StatusCode, SafeCode(code),
            Guid.TryParseExact(identifier, "D", out var errorId) ? errorId : null, reason);
    }

    private static string? SafeCode(string? code) => code switch
    {
        ['m', 'j', '-', >= '0' and <= '9', >= '0' and <= '9', >= '0' and <= '9', >= '0' and <= '9'] => code,
        ['s', 'e', 'n', 'd', '-', >= '0' and <= '9', >= '0' and <= '9', >= '0' and <= '9', >= '0' and <= '9'] => code,
        _ => null
    };

    private sealed record SendResponse(MessageResult?[]? Messages, string? ErrorCode, string? ErrorIdentifier);
    private sealed record MessageResult(string? Status, RecipientResult?[]? To, ProviderError?[]? Errors);
    private sealed record RecipientResult(long? MessageID);
    private sealed record ProviderError(string? ErrorCode, string? ErrorIdentifier);
}

internal sealed class MailjetDeliveryException(
    HttpStatusCode status, string? providerCode, Guid? errorId, string safeDescription)
    : HttpRequestException(safeDescription, null, status)
{
    internal string? ProviderCode { get; } = providerCode;
    internal Guid? ErrorId { get; } = errorId;
}
