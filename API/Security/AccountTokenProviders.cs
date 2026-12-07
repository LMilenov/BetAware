using API.Entities;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace API.Security;

internal sealed class RecoveryTokenOptions : DataProtectionTokenProviderOptions
{
    public RecoveryTokenOptions()
    {
        Name = "BetAware.PasswordRecovery.v1";
        TokenLifespan = TimeSpan.FromMinutes(30);
    }
}

internal sealed class VerificationTokenOptions : DataProtectionTokenProviderOptions
{
    public VerificationTokenOptions()
    {
        Name = "BetAware.EmailVerification.v1";
        TokenLifespan = TimeSpan.FromHours(24);
    }
}

internal sealed class RecoveryTokenProvider(IDataProtectionProvider protection, IOptions<RecoveryTokenOptions> options,
    ILogger<DataProtectorTokenProvider<AppUser>> logger)
    : DataProtectorTokenProvider<AppUser>(protection, options, logger)
{
    internal const string ProviderName = "AccountRecovery";
}

internal sealed class VerificationTokenProvider(IDataProtectionProvider protection, IOptions<VerificationTokenOptions> options,
    ILogger<DataProtectorTokenProvider<AppUser>> logger)
    : DataProtectorTokenProvider<AppUser>(protection, options, logger)
{
    internal const string ProviderName = "AccountVerification";
}
