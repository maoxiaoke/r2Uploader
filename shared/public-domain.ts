import type { Bucket } from "./types";

const getEnabledCustomDomain = (bucket?: Bucket): string | undefined =>
  (bucket?.domains?.custom?.domains ?? []).find((domain) => domain.enabled)
    ?.domain;

export const getBucketPublicHost = (bucket?: Bucket): string | undefined => {
  const customDomain = getEnabledCustomDomain(bucket);

  if (customDomain) {
    return `https://${customDomain}`;
  }

  const managed = bucket?.domains?.managed;

  if (managed?.enabled && managed?.domain) {
    return `https://${managed.domain}`;
  }

  return undefined;
};

export const getPublicObjectUrl = (
  bucket: Bucket | undefined,
  key: string
): string | undefined => {
  const host = getBucketPublicHost(bucket);

  return host ? `${host}/${key}` : undefined;
};
