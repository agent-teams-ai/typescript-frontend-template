import type { QuotaPlugin, ReviewPlugin } from "@ef-qualification/document-review-contract";
import { titleFinding } from "./title-finding.js";

/** The semantic author receives only the capabilities in the selected owner contract. */
export const review: ReviewPlugin["review"] = (title, settings, format) => {
  const finding = titleFinding(title, settings.limit);
  if (finding === null || format === undefined) {
    return finding;
  }
  return format(finding);
};

export const publishFinding: ReviewPlugin["publishFinding"] = (finding, receive) => {
  return receive(finding);
};

export const admitQueue: QuotaPlugin["admitQueue"] = (queue, occupied, settings) => {
  const free = settings.capacity - occupied;
  return { allowed: settings.queues.includes(queue) && free > 0, free };
};
