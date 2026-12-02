using System.Runtime.CompilerServices;
using System.Text;
using API.Data;
using API.Entities;
using API.Interfaces;
using API.Services;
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
    app.Logger.LogInformation("Checking application startup data.");
    await IdentitySeeder.SeedAsync(services, builder.Configuration);
    await InvestmentScenarioSeeder.SeedAsync(services);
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

        builder.Services.AddIdentityCore<AppUser>(options =>
        {
            options.Lockout.AllowedForNewUsers = true;
            options.Lockout.MaxFailedAccessAttempts = 5;
            options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
        })
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<AppDbContext>()
            .AddSignInManager();

        builder.Services.AddScoped<ITokenService>(services => new TokenService(
            builder.Configuration, services.GetRequiredService<UserManager<AppUser>>(), jwtLifetime));
        builder.Services.AddScoped<IDashboardService, DashboardService>();
        builder.Services.AddScoped<IAlternativesService, AlternativesService>();
        builder.Services.AddScoped<IInvestmentsService, InvestmentsService>();

        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,

                    IssuerSigningKey = new SymmetricSecurityKey(
                        Encoding.UTF8.GetBytes(
                            builder.Configuration["Jwt:Key"]!
                        )
                    ),

                    ValidateIssuer = true,
                    ValidIssuer = builder.Configuration["Jwt:Issuer"],

                    ValidateAudience = true,
                    ValidAudience = builder.Configuration["Jwt:Audience"],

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
        app.UseCors("AngularClient");
        app.UseRateLimiter();

        app.UseAuthentication();
        app.UseAuthorization();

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
