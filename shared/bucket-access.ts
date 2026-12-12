import type { Bucket } from "./types";

export type BucketAccessState = "public" | "private" | "unknown";

export const getBucketAccessState = (
  bucket?: Bucket
): BucketAccessState => {
  const managed = bucket?.domains?.managed;
  const custom = bucket?.domains?.custom;

  if (
    managed?.enabled ||
    (custom?.domains ?? []).some((domain) => domain.enabled)
  ) {
    return "public";
  }

  if (managed && custom) {
    return "private";
  }

  return "unknown";
};
