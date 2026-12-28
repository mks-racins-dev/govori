using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Govori.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AttemptChargedTo : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ChargedTo",
                table: "Attempts",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // 3 is Charge.Free.
            migrationBuilder.Sql("""UPDATE "Attempts" SET "ChargedTo" = 3 WHERE "UsedFreeRecording";""");

            migrationBuilder.DropColumn(
                name: "UsedFreeRecording",
                table: "Attempts");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "UsedFreeRecording",
                table: "Attempts",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql("""UPDATE "Attempts" SET "UsedFreeRecording" = TRUE WHERE "ChargedTo" = 3;""");

            migrationBuilder.DropColumn(
                name: "ChargedTo",
                table: "Attempts");
        }
    }
}
