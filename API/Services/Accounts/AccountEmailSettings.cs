using System.Buffers;
using System.Buffers.Text;
using System.Security.Cryptography;
using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography.X509Certificates;
using API.Security;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace API.Services.Accounts;

public enum AccountEmailMode { Disabled, Pickup, Brevo, Mailjet }

public sealed record AccountEmailSettings(AccountEmailMode Mode, string? Origin, string? PickupDirectory,
    string? Sender, string? BrevoApiKey, string SenderName = "BetAware",
    string? MailjetApiKey = null, string? MailjetSecretKey = null)
{
    public override string ToString() => nameof(AccountEmailSettings);

    internal bool UsesRemoteTransport => Mode is AccountEmailMode.Brevo or AccountEmailMode.Mailjet;

    internal static X509Certificate2? Configure(WebApplicationBuilder builder)
    {
        var config = builder.Configuration.GetSection("AccountEmail");
        var local = builder.Environment.IsDevelopment() || builder.Environment.IsEnvironment("Testing");
        var mode = config["Mode"] switch
        {
            null or "Disabled" => AccountEmailMode.Disabled,
            "Pickup" when local => AccountEmailMode.Pickup,
            "Brevo" when !local => AccountEmailMode.Brevo,
            "Mailjet" when !local => AccountEmailMode.Mailjet,
            _ => throw new InvalidOperationException("AccountEmail:Mode is unsupported in this environment.")
        };

        var options = builder.Services.AddOptions<VerificationTokenOptions>();
        var verificationHours = config.GetValue<int?>("VerificationLifetimeHours") ?? 24;
        if (verificationHours is < 1 or > 72)
        {
            throw new InvalidOperationException("AccountEmail:VerificationLifetimeHours must be between 1 and 72.");
        }
        options.Configure(o => o.TokenLifespan = TimeSpan.FromHours(verificationHours));

        var protection = builder.Services.AddDataProtection().SetApplicationName("BetAware.Accounts.v1");
        var origin = config["FrontendOrigin"];
        if (mode != AccountEmailMode.Disabled &&
            (!Uri.TryCreate(origin, UriKind.Absolute, out var uri) || origin != uri.GetLeftPart(UriPartial.Authority) ||
             uri.UserInfo.Length != 0 || (uri.Scheme != "https" && !(local && uri.IsLoopback && uri.Scheme == "http"))))
        {
            throw new InvalidOperationException("AccountEmail:FrontendOrigin must be a canonical trusted frontend origin.");
        }

        var pickup = config["PickupDirectory"];
        var sender = config["Sender"];
        var apiKey = config["BrevoApiKey"];
        var mailjetApiKey = config["MailjetApiKey"];
        var mailjetSecretKey = config["MailjetSecretKey"];
        var senderName = config["SenderName"] ?? "BetAware";
        var settings = new AccountEmailSettings(mode, origin, pickup, sender, apiKey, senderName,
            mailjetApiKey, mailjetSecretKey);
        builder.Services.AddSingleton(settings);
        builder.Services.AddSingleton<AccountRequestBudget>();
        builder.Services.AddSingleton<AccountEmailQueue>();
        if (mode == AccountEmailMode.Pickup)
        {
            if (string.IsNullOrWhiteSpace(pickup) || !Path.IsPathFullyQualified(pickup))
            {
                throw new InvalidOperationException("AccountEmail:PickupDirectory must be an absolute private local directory.");
            }

            builder.Services.TryAddSingleton<IAccountEmailTransport>(_ => new PickupAccountEmailTransport(pickup));
        }
        if (mode == AccountEmailMode.Brevo)
        {
            if (string.IsNullOrWhiteSpace(sender) || !new EmailAddressAttribute().IsValid(sender) ||
                string.IsNullOrWhiteSpace(apiKey) || apiKey.Any(char.IsWhiteSpace))
            {
                throw new InvalidOperationException("Transactional email sender and API key must be configured.");
            }

            builder.Services.AddHttpClient<IAccountEmailTransport, BrevoAccountEmailTransport>(client =>
                    client.Timeout = TimeSpan.FromSeconds(15))
                .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
                .RedactLoggedHeaders(_ => true);
        }
        if (mode == AccountEmailMode.Mailjet)
        {
            if (string.IsNullOrWhiteSpace(sender) || !new EmailAddressAttribute().IsValid(sender) ||
                string.IsNullOrWhiteSpace(senderName) || senderName.Any(char.IsControl) ||
                !IsMailjetCredential(mailjetApiKey) || mailjetApiKey?.Contains(':') == true ||
                !IsMailjetCredential(mailjetSecretKey))
            {
                throw new InvalidOperationException("Mailjet sender, API key and secret key must be configured.");
            }

            builder.Services.AddHttpClient<IAccountEmailTransport, MailjetAccountEmailTransport>(client =>
                {
                    client.Timeout = TimeSpan.FromSeconds(15);
                    client.MaxResponseContentBufferSize = 64 * 1024;
                })
                .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
                .RedactLoggedHeaders(_ => true);
        }
        if (mode != AccountEmailMode.Disabled)
        {
            builder.Services.AddHostedService<AccountEmailWorker>();
        }

        var persistence = config["KeyStorage"] ?? "Ephemeral";
        if (persistence == "Postgres")
        {
            var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
            var certificatePath = config["KeyCertificatePath"];
            var certificatePassword = config["KeyCertificatePassword"];
            if (string.IsNullOrWhiteSpace(connectionString) || string.IsNullOrWhiteSpace(certificatePath) ||
                string.IsNullOrWhiteSpace(certificatePassword))
            {
                throw new InvalidOperationException("Persistent account keys require the database and an encryption certificate.");
            }
            var useBase64 = config["KeyCertificateFormat"] switch
            {
                null or "Binary" => false,
                "Base64" => true,
                _ => throw new InvalidOperationException("AccountEmail:KeyCertificateFormat must be Binary or Base64.")
            };

            var certificate = LoadCertificate(certificatePath, certificatePassword, useBase64);
            protection.ProtectKeysWithCertificate(certificate);
            protection.UnprotectKeysWithAnyCertificate(certificate);
            builder.Services.Configure<KeyManagementOptions>(options =>
                options.XmlRepository = new PostgresAccountKeyRepository(connectionString));
            return certificate;
        }
        else if (persistence != "Ephemeral" || settings.UsesRemoteTransport)
        {
            throw new InvalidOperationException("Production transactional email requires persistent encrypted account keys.");
        }
        else
        {
            protection.UseEphemeralDataProtectionProvider();
        }
        return null;
    }

    private static bool IsMailjetCredential(string? value) =>
        value is { Length: > 0 } && value.All(character => character is >= '!' and <= '~');

    private static X509Certificate2 LoadCertificate(string path, string password, bool useBase64)
    {
        try
        {
            // macOS imports into a temporary keychain; Linux/Render keeps the private key in memory.
            var flags = OperatingSystem.IsMacOS() ? X509KeyStorageFlags.DefaultKeySet : X509KeyStorageFlags.EphemeralKeySet;
            var certificate = useBase64
                ? LoadBase64Certificate(path, password, flags)
                : X509CertificateLoader.LoadPkcs12FromFile(path, password, flags);
            using var rsa = certificate.GetRSAPrivateKey();
            if (rsa is null || rsa.KeySize < 2048)
            {
                certificate.Dispose();
                throw new InvalidOperationException("The account key certificate requires an RSA private key of at least 2048 bits.");
            }
            return certificate;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or
                                          CryptographicException or ArgumentException or NotSupportedException)
        {
            throw new InvalidOperationException("The account key encryption certificate could not be loaded.");
        }
    }

    private static X509Certificate2 LoadBase64Certificate(string path, string password, X509KeyStorageFlags flags)
    {
        const int maxSecretBytes = 64 * 1024;
        using var file = File.OpenRead(path);
        var length = file.Length;
        if (length is < 1 or > maxSecretBytes)
        {
            throw new InvalidOperationException("The Base64 account key certificate must be nonempty and at most 64 KiB.");
        }

        // Decode in place to avoid a second copy or a decoded temporary file.
        var content = new byte[(int)length];
        try
        {
            file.ReadExactly(content);
            if (file.ReadByte() != -1 || Base64.DecodeFromUtf8InPlace(content, out var written) != OperationStatus.Done)
            {
                throw new InvalidOperationException("The account key certificate is not valid Base64.");
            }

            return X509CertificateLoader.LoadPkcs12(content.AsSpan(0, written), password.AsSpan(), flags);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(content);
        }
    }
}
