import { describe, expect, it } from "vite-plus/test";
import { filterSlashCommands, SLASH_COMMANDS, TURN_INTO_COMMANDS } from "@/lib/notionCommands";

describe("notionCommands", () => {
  it("filters slash commands by English and Japanese keywords", () => {
    expect(filterSlashCommands("").length).toBe(SLASH_COMMANDS.length);
    expect(filterSlashCommands("h2").some((item) => item.id === "heading2")).toBe(true);
    expect(filterSlashCommands("見出し").length).toBeGreaterThanOrEqual(3);
    expect(filterSlashCommands("画像").some((item) => item.id === "image")).toBe(true);
    expect(filterSlashCommands("todo").some((item) => item.id === "taskList")).toBe(true);
    expect(TURN_INTO_COMMANDS.every((item) => item.turnIntoSupported)).toBe(true);
  });
});
