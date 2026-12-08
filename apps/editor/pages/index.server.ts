import { defineHandler, type InferProps } from "void";
import { getOptionalSession } from "@/server/auth";
import { getEditorConfig, toPublicConfigStatus } from "@/server/config";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const config = getEditorConfig();
  const session = await getOptionalSession(c.req.raw, config);
  const url = new URL(c.req.url);
  const authError = url.searchParams.get("authError") || null;

  c.header("Cache-Control", "no-store");
  return {
    authenticated: Boolean(session),
    user: session?.user ?? null,
    authError,
    config: toPublicConfigStatus(config),
  };
});
