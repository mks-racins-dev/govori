using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Govori.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class Founders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsFounder",
                table: "Users",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // Everyone who has an account now bought the app while it was paid.
            migrationBuilder.Sql("UPDATE \"Users\" SET \"IsFounder\" = TRUE;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsFounder",
                table: "Users");
        }
    }
}
