import { defineHandler } from "void";
import { getOptionalSession } from "@/server/auth";
import { getEditorConfig, toPublicConfigStatus } from "@/server/config";

export const GET = defineHandler(async (c) => {
  const config = getEditorConfig();
  const session = await getOptionalSession(c.req.raw, config);
  c.header("Cache-Control", "no-store");
  return c.json({
    authenticated: Boolean(session),
    user: session?.user ?? null,
    config: toPublicConfigStatus(config),
  });
});
