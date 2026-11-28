// Model router (spec §7): decide/draft need judgment → frontier tier;
// high-volume sub-tasks → cheap tier. Model identities themselves are config
// (src/config/models.ts); this only picks the tier.
export type BrainTask = "classify" | "detect_language" | "spam_check" | "decide" | "draft";
export type ModelTier = "frontier" | "cheap";

export function route(task: BrainTask): ModelTier {
  return task === "decide" || task === "draft" ? "frontier" : "cheap";
}
