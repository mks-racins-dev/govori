using Govori.Core;
using Microsoft.EntityFrameworkCore;

namespace Govori.Infrastructure;

public class GovoriDbContext(DbContextOptions<GovoriDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Topic> Topics => Set<Topic>();
    public DbSet<Attempt> Attempts => Set<Attempt>();
    public DbSet<Evaluation> Evaluations => Set<Evaluation>();
    public DbSet<UiText> UiTexts => Set<UiText>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();
    public DbSet<HiddenCategory> HiddenCategories => Set<HiddenCategory>();
    public DbSet<CreditPurchase> CreditPurchases => Set<CreditPurchase>();
    public DbSet<DailyTopic> DailyTopics => Set<DailyTopic>();
    public DbSet<LeagueMember> LeagueMembers => Set<LeagueMember>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>().HasIndex(u => u.AppleSub).IsUnique();
        modelBuilder.Entity<Category>().HasIndex(c => c.Name).IsUnique();
        modelBuilder.Entity<Topic>().HasIndex(t => new { t.CategoryId, t.Text }).IsUnique();
        modelBuilder.Entity<Evaluation>().HasKey(e => e.AttemptId);
        modelBuilder.Entity<Evaluation>().Property(e => e.Json).HasColumnType("jsonb");
        modelBuilder.Entity<Attempt>().HasOne(a => a.Evaluation).WithOne().HasForeignKey<Evaluation>(e => e.AttemptId);
        modelBuilder.Entity<Attempt>().HasIndex(a => new { a.UserId, a.CreatedAt });
        modelBuilder.Entity<UiText>().HasKey(t => new { t.Locale, t.Key });
        modelBuilder.Entity<AppSetting>().HasKey(s => s.Key);
        modelBuilder.Entity<HiddenCategory>().HasKey(h => new { h.UserId, h.CategoryId });
        modelBuilder.Entity<HiddenCategory>().HasOne<User>().WithMany().HasForeignKey(h => h.UserId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<User>().HasIndex(u => u.NicknameKey).IsUnique();
        modelBuilder.Entity<DailyTopic>().HasKey(d => d.Date);
        modelBuilder.Entity<LeagueMember>().HasKey(m => new { m.WeekStart, m.UserId });
        modelBuilder.Entity<LeagueMember>().HasIndex(m => new { m.WeekStart, m.Tier, m.Group });
        modelBuilder.Entity<LeagueMember>().HasIndex(m => m.UserId);
        modelBuilder.Entity<LeagueMember>().HasOne<User>().WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<CreditPurchase>().HasKey(p => p.TransactionId);
        modelBuilder.Entity<CreditPurchase>().HasOne<User>().WithMany().HasForeignKey(p => p.UserId).OnDelete(DeleteBehavior.Cascade);
        modelBuilder.Entity<HiddenCategory>().HasOne<Category>().WithMany().HasForeignKey(h => h.CategoryId).OnDelete(DeleteBehavior.Cascade);
    }
}
