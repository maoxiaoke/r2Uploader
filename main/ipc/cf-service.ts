import { ipcMain, clipboard, BrowserWindow } from "electron";
import { download } from "electron-dl";
import fetch from "node-fetch";
import { getConfig } from "../helpers/get-config";
import {
  getBuckets,
  getBucket,
  getBucketPublicDomain,
} from "../helpers/buckets";
import { storeBuckets } from "../helpers/buckets";
import {
  appendBucketObjects,
  appendBucketDelimiters,
  deleteBucketObject,
} from "../helpers/data";
import fs from "node:fs";
import { createDefaultFileStream } from "../helpers/create-default-file-stream";
import { getCover } from "../helpers/getCover";
import { getCachePath } from "../helpers/cache";

const qsStringify = (params: Record<string, any>) => {
  return Object.entries(params)
    .filter(([_, value]) => !!value)
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
};

const _fetch = async <T = any>(
  url: string,
  params: any
): Promise<{
  json: () => Promise<{
    success: boolean;
    errors: Array<{
      code: number;
      message: string;
    }>;
    messages: string[];
    result_info?: {
      delimited: string[];
    };
    result: T;
  }>;
  status: number;
}> => {
  const config = getConfig();
  const accountId = config.accountId;
  const r2Token = config.r2Token;

  if (!accountId || !r2Token) {
    return {
      json: async () => ({
        success: false,
        errors: [],
        messages: [],
        result: {} as T,
      }),
      status: 0,
    };
  }

  const _url = url.replace("*", accountId);

  return fetch(_url, {
    ...params,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${r2Token}`,
      ...(params?.headers ?? {}),
    },
  });
};

/**
 * Get the buckets
 */
ipcMain.handle("cf-get-buckets", async (evt, { cacheOnly = false }) => {
  //
  const config = await getConfig();
  const accountId = config.accountId;
  const r2Token = config.r2Token;

  if (!accountId || !r2Token) {
    return {
      success: false,
      errors: [],
      messages: [],
      result: [],
    };
  }

  const buckets = getBuckets();

  if (buckets?.length && cacheOnly) {
    return {
      success: true,
      errors: [],
      messages: [],
      result: {
        buckets,
      },
    };
  }

  const response = await _fetch(
    "https://api.cloudflare.com/client/v4/accounts/*/r2/buckets",
    {
      method: "GET",
    }
  );

  const data = await response.json();

  const rspBuckets = data?.result?.buckets ?? [];

  if (!rspBuckets.length) {
    return data;
  }

  const updatedBuckets =
    data?.success && data?.result?.buckets
      ? storeBuckets(data?.result?.buckets ?? [], true)
      : [];

  let newestBuckets = updatedBuckets;

  try {
    // get Managed Domain
    // https://developers.cloudflare.com/api/resources/r2/subresources/buckets/subresources/domains/subresources/managed/
    const needGetManagedDomainsBuckets = updatedBuckets.filter(
      (bucket) => !bucket?.domains?.managed
    );

    const managedDomains = await Promise.all(
      needGetManagedDomainsBuckets.map(async (bucket) => {
        const response = await _fetch(
          `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucket.name}/domains/managed`,
          {
            method: "GET",
          }
        );
        const data = await response.json();

        if (data?.success && data?.result) {
          return {
            ...bucket,
            domains: {
              managed: data.result,
              custom: bucket.domains?.custom,
            },
          };
        }

        return bucket;
      })
    );

    newestBuckets = storeBuckets(managedDomains, false);

    // get the custom Domain
    const needGetCustomDomainsBuckets = newestBuckets.filter(
      (bucket) => !bucket?.domains?.custom
    );

    const customDomainsUpdatedBuckets = await Promise.all(
      needGetCustomDomainsBuckets.map(async (bucket) => {
        const response = await _fetch(
          `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucket.name}/domains/custom`,
          {
            method: "GET",
          }
        );
        const data = await response.json();

        if (data?.success && data?.result) {
          return {
            ...bucket,
            domains: {
              managed: bucket.domains?.managed,
              custom: {
                domains: data.result?.domains ?? [],
              },
            },
          };
        }

        return bucket;
      })
    );

    newestBuckets = storeBuckets(customDomainsUpdatedBuckets, false);
  } catch (error) {
    // do nothing..., just log
  }

  return {
    ...data,
    result: {
      buckets: newestBuckets,
    },
  };
});

/**
 * Get the bucket objects
 */
ipcMain.handle(
  "cf-get-bucket-objects",
  async (
    event,
    {
      bucketName,
      cursor,
      prefix,
      per_page = 1000,
      delimiter = "/",
    }: {
      bucketName: string;
      cursor: string;
      prefix?: string;
      per_page?: number;
      delimiter?: string;
    }
  ) => {
    const qs = qsStringify({
      cursor,
      prefix,
      per_page,
      delimiter,
    });
    const response = await _fetch(
      `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucketName}/objects${
        qs ? `?${qs}` : ""
      }`,
      {
        method: "GET",
      }
    );
    const data = await response.json();
    try {
      if (data?.result) {
        appendBucketObjects(bucketName, data?.result ?? []);
      }
      if (data?.result_info) {
        appendBucketDelimiters(
          bucketName,
          (data?.result_info?.delimited ?? []).map((delimiter) => ({
            key: delimiter,
          }))
        );
      }

      const delimiterFromPrefix =
        prefix?.split("/")?.slice(0, -1).join("/") + "/";

      if (delimiterFromPrefix !== "/") {
        const findTheFirstImageOfThisFolder = data?.result?.find((object) =>
          object.http_metadata?.contentType?.startsWith("image/")
        );
        const publicDomain = getBucketPublicDomain(bucketName);
        if (findTheFirstImageOfThisFolder) {
          const cover = `${publicDomain}/${findTheFirstImageOfThisFolder.key}`;
          appendBucketDelimiters(bucketName, [
            {
              key: delimiterFromPrefix,
              coverImage: cover,
            },
          ]);
        }
      }
    } catch (error) {
      console.log("error", error);
      // do nothing...
    }

    return data;
  }
);

/**
 * Look an object up in the bucket through the R2 API with the configured
 * token, so the answer does not depend on public read access.
 * Returns "unknown" when the API cannot answer, so that a request that failed
 * never reads as "the object does not exist".
 */
const getObjectExistence = async (
  bucketName: string,
  objectKey: string
): Promise<"exists" | "absent" | "unknown"> => {
  if (!bucketName || !objectKey) {
    return "unknown";
  }

  try {
    const response = await _fetch(
      `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucketName}/objects?prefix=${encodeURIComponent(
        objectKey
      )}&per_page=1000`,
      {
        method: "GET",
      }
    );

    if (response.status !== 200) {
      return "unknown";
    }

    const data = await response.json();

    if (!data?.success || !Array.isArray(data?.result)) {
      return "unknown";
    }

    const exists = data.result.some(
      (object: { key?: string }) => object?.key === objectKey
    );

    return exists ? "exists" : "absent";
  } catch (error) {
    return "unknown";
  }
};

/**
 * file exists: "exists", "absent", or "unknown" when the check could not run
 */
ipcMain.handle("cf-check-file-exists", async (evt, { bucketName, objectKey }) => {
  return getObjectExistence(bucketName, objectKey);
});

/**
 * Upload file to bucket
 */
ipcMain.handle(
  "cf-upload-file",
  async (
    event,
    {
      bucketName,
      fileName,
      filePath,
      fileType,
      fromPaste,
      forceUpload = false,
    }: {
      bucketName: string;
      fileName: string;
      filePath: string;
      fileType: string;
      fromPaste: boolean;
      forceUpload?: boolean;
    }
  ) => {
    if (!forceUpload) {
      const existence = await getObjectExistence(bucketName, fileName);

      if (existence !== "absent") {
        return {
          success: false,
          errors: [
            {
              code: existence === "exists" ? 409 : 503,
              message:
                existence === "exists" ? "file_exists" : "existence_check_failed",
            },
          ],
          messages: [],
          result: null,
        };
      }
    }

    let file;

    if (fromPaste) {
      const imageData = clipboard.readImage();
      // Convert NativeImage to Buffer instead of trying to use it as a file path
      const imageBuffer = imageData.toPNG();
      file = imageBuffer;
    } else {
      file = fs.createReadStream(filePath);
    }
    const response = await _fetch<{
      key: string;
      size: number;
      etag: string;
      version: string;
      uploaded: string;
      storage_class: "Standard";
    }>(
      `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucketName}/objects/${fileName}`,
      {
        method: "PUT",
        body: file,
        headers: {
          "Content-Type": fileType ?? "application/octet-stream",
        },
      }
    );
    const data = await response.json();

    try {
      if (data?.success && data?.result?.key) {
        const cover = await getCover(filePath, fileType);

        if (cover) {
          appendBucketObjects(bucketName, [
            {
              ...data?.result,
              cover: cover,
            },
          ]);
        }
      }
    } catch (error) {
      console.log("error", error);
    }

    return data;
  }
);

ipcMain.handle("cf-enable-managed-domain", async (event, { bucketName }) => {
  const response = await _fetch(
    `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucketName}/domains/managed`,
    {
      method: "PUT",
      body: JSON.stringify({
        enabled: true,
      }),
    }
  );
  const data = await response.json();

  if (data.success) {
    //
    const buckets = getBuckets();

    const updatedBuckets = buckets.map((bucket) => {
      if (bucket.name === bucketName) {
        return {
          ...bucket,
          domains: {
            managed: data.result,
          },
        };
      }

      return bucket;
    });

    const newestBuckets = storeBuckets(updatedBuckets);

    event.sender.send("buckets-updated", newestBuckets);
  }

  return data;
});

ipcMain.handle("cf-create-bucket", async (event, { name, location }) => {
  const response = await _fetch(
    "https://api.cloudflare.com/client/v4/accounts/*/r2/buckets",
    {
      method: "POST",
      body: JSON.stringify({
        name,
        locationHint: location,
        storageClass: "Standard",
        "cf-r2-jurisdiction": "default",
      }),
    }
  );

  const data = await response.json();

  if (data.success) {
    // set the bucket public access
    let managedDomainData = null;
    try {
      const managedDomainResp = await _fetch(
        `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${data.result?.name}/domains/managed`,
        {
          method: "PUT",
          body: JSON.stringify({
            enabled: true,
          }),
        }
      );
      managedDomainData = await managedDomainResp.json();
    } catch (error) {
      // do nothing...
      // We will try to enable managed domain when open this bucket
    }

    const buckets = getBuckets();

    const newestBuckets = storeBuckets([
      ...buckets,
      {
        ...data.result,
        domains: {
          managed: managedDomainData?.result,
        },
      },
    ]);

    event.sender.send("buckets-updated", newestBuckets);
  }
});

ipcMain.handle("cf-delete-bucket", async (event, { name }) => {
  const response = await _fetch(
    `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${name}`,
    {
      method: "DELETE",
    }
  );

  const data = await response.json();

  if (data.success) {
    const buckets = getBuckets();

    const updatedBuckets = buckets.filter((bucket) => bucket.name !== name);

    const newestBuckets = storeBuckets(updatedBuckets);

    event.sender.send("buckets-updated", newestBuckets);
  }

  return data;
});

ipcMain.handle("cf-delete-object", async (evt, { bucket, object }) => {
  const response = await _fetch(
    `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucket}/objects`,
    {
      method: "DELETE",
      body: JSON.stringify([object]),
    }
  );

  const data = await response.json();

  return data;
});

ipcMain.handle(
  "cf-rename-object",
  async (
    evt,
    {
      bucket,
      oldObjectKey,
      newObjectKey,
      publicDomain,
      contentType,
    }: {
      bucket: string;
      oldObjectKey: string;
      newObjectKey: string;
      publicDomain: string;
      contentType?: string;
    }
  ) => {
    let cachePath: string | null = null;

    try {
      const win = BrowserWindow.getFocusedWindow();
      const cacheDir = getCachePath();

      // Step 1: Download the old object to local cache
      const oldUrl = `${publicDomain}/${oldObjectKey}`;
      const downloadRes = await download(win, oldUrl, {
        directory: cacheDir,
      });
      cachePath = downloadRes.getSavePath();

      if (!cachePath) {
        throw new Error("Failed to download original file");
      }

      // Step 2: Upload with the new key
      const file = fs.createReadStream(cachePath);
      const uploadResponse = await _fetch(
        `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucket}/objects/${newObjectKey}`,
        {
          method: "PUT",
          body: file,
          headers: {
            "Content-Type": contentType ?? "application/octet-stream",
          },
        }
      );
      const uploadData = await uploadResponse.json();

      if (!uploadData?.success) {
        return uploadData;
      }

      // Step 3: Delete the old object
      await _fetch(
        `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucket}/objects`,
        {
          method: "DELETE",
          body: JSON.stringify([oldObjectKey]),
        }
      );

      return uploadData;
    } catch (error) {
      return {
        success: false,
        errors: [
          {
            code: 500,
            message: (error as Error)?.message ?? "Unknown error",
          },
        ],
        messages: [],
      };
    } finally {
      // Clean up cache file
      if (cachePath && fs.existsSync(cachePath)) {
        fs.unlinkSync(cachePath);
      }
    }
  }
);

ipcMain.handle("cf-create-folder", async (event, { bucketName, fileName }) => {
  const defaultFileStream = await createDefaultFileStream();

  const response = await _fetch(
    `https://api.cloudflare.com/client/v4/accounts/*/r2/buckets/${bucketName}/objects/${fileName}`,
    {
      method: "PUT",
      body: defaultFileStream,
      headers: {
        "Content-Type": "text/plain",
      },
    }
  );
  const data = await response.json();

  return data;
});
