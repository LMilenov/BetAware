using System.Runtime.CompilerServices;
using System.Text;
using API.Data;
using API.Entities;
using API.Interfaces;
using API.Services;
using API.Services.Accounts;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using API.Security;
using API.Operations;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.IdentityModel.Tokens;

[assembly: InternalsVisibleTo("API.Tests")]

var builder = WebApplication.CreateBuilder(args);
var app = BuildApplication(builder);

try
{
    using var scope = app.Services.CreateScope();
    var services = scope.ServiceProvider;
    if (services.GetRequiredService<AccountEmailSettings>().UsesRemoteTransport)
    {
        var probe = services.GetRequiredService<IDataProtectionProvider>().CreateProtector("BetAware.Accounts.StartupProbe");
        if (probe.Unprotect(probe.Protect("ready")) != "ready" ||
            services.GetRequiredService<IKeyManager>().GetAllKeys().Count == 0)
        {
            throw new InvalidOperationException("Persistent account key verification failed.");
        }
    }
    app.Logger.LogInformation("Checking application startup data.");
    await IdentitySeeder.SeedAsync(services, builder.Configuration);
    if (app.Environment.IsDevelopment() && builder.Configuration.GetValue<bool>("InvestmentCatalog:SeedExpansion"))
    {
        await InvestmentScenarioSeeder.SeedExpandedAsync(services);
    }
    else
    {
        await InvestmentScenarioSeeder.SeedAsync(services);
    }
    app.Logger.LogInformation("Application startup data checks complete.");
}
catch (Exception exception)
{
    app.Logger.LogCritical("Application startup data checks failed ({ExceptionType}).", exception.GetType().Name);
    await app.DisposeAsync();
    Environment.ExitCode = 1;
    return;
}

app.Run();

internal partial class Program
{
    internal static WebApplication BuildApplication(WebApplicationBuilder builder)
    {
        var jwtLifetime = TokenService.ReadLifetime(builder.Configuration);
        var proxyOptions = AccountRateLimiting.ReadTrustedProxyOptions(builder.Configuration);
        var signingKey = builder.Configuration["Jwt:Key"];
        var issuer = builder.Configuration["Jwt:Issuer"];
        var audience = builder.Configuration["Jwt:Audience"];
        if (string.IsNullOrWhiteSpace(signingKey) || Encoding.UTF8.GetByteCount(signingKey) < 64)
        {
            throw new InvalidOperationException("Jwt:Key must contain at least 64 UTF-8 bytes for HS512.");
        }

        if (string.IsNullOrWhiteSpace(issuer) || string.IsNullOrWhiteSpace(audience))
        {
            throw new InvalidOperationException("Jwt:Issuer and Jwt:Audience must be configured.");
        }

        var issuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey));

        // Provider exceptions may contain addresses, SQL or values. Log safe diagnostics at the application boundary.
        if (builder.Environment.IsProduction())
        {
            builder.Logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.None);
            builder.Logging.AddFilter("Npgsql", LogLevel.None);
        }
        builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);

        // Add services to the container
        builder.Services.TryAddSingleton(TimeProvider.System);
        builder.Services.AddControllers()
            .AddJsonOptions(options =>
            {
                options.JsonSerializerOptions.Converters.Add(
                    new System.Text.Json.Serialization.JsonStringEnumConverter()
                );
            });

        var allowedOrigins = builder.Configuration
            .GetSection("Cors:AllowedOrigins")
            .Get<string[]>() ?? new[] { "http://localhost:4200" };
        if (allowedOrigins.Any(origin =>
                !Uri.TryCreate(origin, UriKind.Absolute, out var uri) ||
                uri.Scheme is not ("http" or "https") || !string.IsNullOrEmpty(uri.UserInfo) ||
                origin.Contains('*') || uri.GetLeftPart(UriPartial.Authority) != origin))
        {
            throw new InvalidOperationException("Cors:AllowedOrigins must contain explicit HTTP or HTTPS origins.");
        }

        builder.Services.AddCors(options =>
        {
            options.AddPolicy("AngularClient", policy =>
            {
                policy
                    .WithOrigins(allowedOrigins)
                    .AllowAnyHeader()
                    .AllowAnyMethod()
                    .WithExposedHeaders("Retry-After");
            });
        });

        builder.Services.AddDbContext<AppDbContext>(options =>
            options.UseNpgsql(
                builder.Configuration.GetConnectionString("DefaultConnection")
            )
        );

        var accountKeyCertificate = AccountEmailSettings.Configure(builder);
        builder.Services.AddIdentityCore<AppUser>(options =>
        {
            options.Tokens.PasswordResetTokenProvider = RecoveryTokenProvider.ProviderName;
            options.Tokens.EmailConfirmationTokenProvider = VerificationTokenProvider.ProviderName;
            options.Lockout.AllowedForNewUsers = true;
            options.Lockout.MaxFailedAccessAttempts = 5;
            options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
        })
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddSignInManager()
            .AddTokenProvider<RecoveryTokenProvider>(RecoveryTokenProvider.ProviderName)
            .AddTokenProvider<VerificationTokenProvider>(VerificationTokenProvider.ProviderName);

        builder.Services.AddScoped<ITokenService>(services => new TokenService(
            services.GetRequiredService<UserManager<AppUser>>(), issuerSigningKey, issuer, audience, jwtLifetime));
        builder.Services.AddScoped<IDashboardService, DashboardService>();
        builder.Services.AddScoped<FinancialGoalsService>();
        builder.Services.AddScoped<WhatIfHistoricalBaselineService>();
        builder.Services.AddScoped<SmartInsightsService>();
        builder.Services.AddScoped<IAnalyticsService, AnalyticsService>();
        builder.Services.AddScoped<IAlternativesService, AlternativesService>();
        builder.Services.AddScoped<IInvestmentsService, InvestmentsService>();

        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.IncludeErrorDetails = false;
                options.Events = new JwtBearerEvents { OnTokenValidated = AccountSessionStamp.ValidateAsync };
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,

                    IssuerSigningKey = issuerSigningKey,
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha512],

                    ValidateIssuer = true,
                    ValidIssuer = issuer,

                    ValidateAudience = true,
                    ValidAudience = audience,

                    ValidateLifetime = true,

                    ClockSkew = TimeSpan.Zero
                };
            });

        builder.Services.AddAuthorization();
        builder.Services.AddAccountRateLimiting();

        builder.Services.AddHealthChecks()
            .AddCheck<PostgresReadinessCheck>("postgres", tags: ["ready"]);
        builder.Services.AddOpenApi();

        var app = builder.Build();
        if (accountKeyCertificate is not null)
        {
            app.Lifetime.ApplicationStopped.Register(accountKeyCertificate.Dispose);
        }

        // Configure the HTTP request pipeline
        if (proxyOptions is not null)
        {
            // A missing transport address cannot establish proxy trust.
            app.UseWhen(context => context.Connection.RemoteIpAddress is not null,
                branch => branch.UseForwardedHeaders(proxyOptions));
        }

        if (app.Environment.IsDevelopment())
        {
            app.MapOpenApi();
            app.UseHttpsRedirection();
        }

        app.UseMiddleware<ApiRequestDiagnostics>();
        app.UseRouting();
        app.Use(async (context, next) =>
        {
            context.Response.OnStarting(() =>
            {
                context.Response.Headers.TryAdd("X-Content-Type-Options", "nosniff");
                context.Response.Headers.TryAdd("Referrer-Policy", "no-referrer");
                if (context.GetEndpoint()?.Metadata.GetMetadata<Microsoft.AspNetCore.Mvc.Controllers.ControllerActionDescriptor>()
                    is not null)
                {
                    context.Response.Headers.CacheControl = "no-store";
                }
                return Task.CompletedTask;
            });
            await next(context);
        });
        app.UseCors("AngularClient");
        // Existing account rules are evaluated before authentication. Financial rules require a validated owner.
        app.UseWhen(context => !FinancialRateLimiting.AppliesTo(context), branch => branch.UseRateLimiter());

        app.UseAuthentication();
        app.UseAuthorization();
        app.UseWhen(FinancialRateLimiting.AppliesTo, branch => branch.UseRateLimiter());

        app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false })
            .AllowAnonymous();
        app.MapHealthChecks("/health/ready", new HealthCheckOptions
        {
            Predicate = check => check.Tags.Contains("ready")
        }).AllowAnonymous();
        app.MapControllers();
        return app;
    }
}
