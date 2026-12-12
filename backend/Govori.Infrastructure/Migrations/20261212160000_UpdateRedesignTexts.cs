using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Govori.Infrastructure.Migrations
{
    /// <summary>
    /// Brings over the UI texts changed with the redesigned Today and Profile screens (see UpdateChangedTexts for why).
    /// A text still at its old default is replaced; one edited by hand is left alone.
    /// </summary>
    public partial class UpdateRedesignTexts : Migration
    {
        private static readonly (string Key, string Old, string New)[] Changes =
        [
            ("home.heroButton", "Начать", "Получить тему"),
            ("home.heroText", "Случайная тема, 60 секунд и разбор от ИИ", "Случайная тема · 60 секунд · разбор от ИИ"),
            ("home.leagueChip", "Лига: {name}, место {rank}", "{name} лига · #{rank}"),
            ("profile.attempts", "Выступлений", "выступлений"),
            ("profile.average", "Средняя оценка", "средняя оценка"),
            ("profile.best", "Лучшая", "лучшая оценка"),
        ];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            foreach (var (key, old, @new) in Changes)
                migrationBuilder.Sql(Update(key, from: old, to: @new));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var (key, old, @new) in Changes)
                migrationBuilder.Sql(Update(key, from: @new, to: old));
        }

        private static string Update(string key, string from, string to) => $"""
            UPDATE "UiTexts" SET "Value" = '{to}', "UpdatedAt" = now()
            WHERE "Locale" = 'ru' AND "Key" = '{key}' AND "Value" = '{from}';
            """;
    }
}
