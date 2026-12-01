export const encodeObjectKey = (key: string): string =>
  String(key)
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

export const buildPublicUrl = (publicDomain: string, key: string): string =>
  `${String(publicDomain).replace(/\/+$/, "")}/${encodeObjectKey(key)}`;
