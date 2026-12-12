import { useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getBucketAccessState } from "../../shared/bucket-access";

import type { Bucket } from "../../shared/types";

export function BucketPublicAccess({ bucket }: { bucket: Bucket }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const accessState = getBucketAccessState(bucket);
  const isPublic = accessState === "public";
  const accessLabel =
    accessState === "unknown" ? "Unknown" : isPublic ? "Public" : "Private";

  const makePublic = async () => {
    setLoading(true);

    try {
      const response = await window.electron.ipc.invoke(
        "cf-enable-managed-domain",
        { bucketName: bucket.name }
      );

      if (!response?.success) {
        toast.error(
          response?.errors?.[0]?.message ??
            "Could not enable public access for this bucket.",
          { style: { fontSize: "13px" } }
        );
        return;
      }

      setOpen(false);
    } catch {
      toast.error("Could not enable public access for this bucket.", {
        style: { fontSize: "13px" },
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-secondary">{accessLabel}</span>

      {!isPublic ? (
        <Dialog
          open={open}
          onOpenChange={(nextOpen) => {
            if (!loading) {
              setOpen(nextOpen);
            }
          }}
        >
          <DialogTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              Make public
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>Make this bucket public?</DialogTitle>
              <DialogDescription className="text-sm mt-2">
                Anyone with the public r2.dev URL will be able to read every
                object in <span className="font-bold">{bucket.name}</span>. You
                can disable public access later in Cloudflare R2.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button type="button" onClick={makePublic} disabled={loading}>
                {loading ? (
                  <Loader2 className="animate-spin ml-2" />
                ) : null}
                Make public
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
