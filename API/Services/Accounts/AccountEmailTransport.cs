using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace API.Services.Accounts;

internal sealed record AccountEmail(string Recipient, string Subject, string Text,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Html = null);
internal interface IAccountEmailTransport
{
    Task SendAsync(AccountEmail email, CancellationToken cancellationToken);
}

internal sealed class PickupAccountEmailTransport(string directory) : IAccountEmailTransport
{
    public async Task SendAsync(AccountEmail email, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(directory);
        var path = Path.Combine(directory, $"{Guid.NewGuid():N}.json");
        var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows())
        {
            options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        }
        await using var file = new FileStream(path, options);
        await JsonSerializer.SerializeAsync(file, email, cancellationToken: cancellationToken);
    }
}

internal sealed class BrevoAccountEmailTransport(HttpClient http, AccountEmailSettings settings) : IAccountEmailTransport
{
    public async Task SendAsync(AccountEmail email, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.brevo.com/v3/smtp/email");
        request.Headers.Add("api-key", settings.BrevoApiKey);
        request.Content = JsonContent.Create(new
        {
            sender = new { name = "BetAware", email = settings.Sender },
            to = new[] { new { email = email.Recipient } },
            subject = email.Subject,
            textContent = email.Text
        });

        using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        if (response.StatusCode != HttpStatusCode.Created)
        {
            throw new HttpRequestException("Transactional email delivery was rejected.", null, response.StatusCode);
        }
    }
}
