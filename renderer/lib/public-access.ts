import toast from "react-hot-toast";

export const NO_PUBLIC_DOMAIN_MESSAGE =
  "This bucket has no public domain, so files cannot be shared. Enable public access for the bucket in Cloudflare R2.";

export const warnNoPublicDomain = () =>
  toast.error(NO_PUBLIC_DOMAIN_MESSAGE, {
    style: {
      fontSize: "13px",
    },
  });
