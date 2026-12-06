using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Govori.Infrastructure.Migrations
{
    /// <summary>
    /// UI texts are seeded only when a key is missing, so changing a default in ui.ru.json does not reach a database
    /// that already has the key. This brings over the defaults changed in 1.0.9: nicknames are 3–14 characters and
    /// founders have Pro for good. A text still at its old default is replaced; one edited by hand is left alone.
    /// </summary>
    public partial class UpdateChangedTexts : Migration
    {
        private static readonly (string Key, string Old, string New)[] Changes =
        [
            ("nickname.format",
                "От 3 до 20 символов: буквы, цифры и _",
                "От 3 до 14 символов: буквы, цифры и _"),
            ("medals.plan.founder",
                "Был с «Говори» ещё в платной версии. Записи бесплатны навсегда.",
                "Был с «Говори» ещё в платной версии. Про-подписка навсегда и бесплатно: 70 выступлений в месяц."),
            ("billing.founderNote",
                "Вы с нами с платной версии — записи бесплатны навсегда.",
                "Вы с нами с платной версии — у вас Про-подписка навсегда и бесплатно."),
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
