import type { FormattingMode, RewriteStrength } from "./settings.js";

export interface RewriteRequestPayload {
  text: string;
  rewriteStrength: RewriteStrength;
  formattingMode: FormattingMode;
  removeFillers: boolean;
}

export interface RewriteResponsePayload {
  status: "ok";
  service: "rewrite";
  rewriteStrength: RewriteStrength;
  formattingMode: FormattingMode;
  originalText: string;
  rewrittenText: string;
  changed: boolean;
  passthrough: boolean;
  note: string;
}
