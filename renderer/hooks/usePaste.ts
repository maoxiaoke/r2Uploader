import { useEffect, useRef } from "react";
import { v4 as uuidv4 } from 'uuid';

type PasteOptions = {
  publicDomain: string;
  delimiter: string;
  enabled?: boolean;
};

export const usePaste = (
  callback: (files: File[]) => Promise<void>,
  { publicDomain, delimiter, enabled = true }: PasteOptions
) => {
  // The document listener is registered once per page, so it reads the folder,
  // the public domain and the callback of the latest render from this ref.
  const onPasteRef = useRef<(event: ClipboardEvent) => Promise<void>>();

  onPasteRef.current = async (event: ClipboardEvent) => {
    const imageItems = Array.from(event.clipboardData?.items ?? []).filter(
      (item) => item.type.indexOf('image') !== -1
    );

    // Leave every other paste to the focused input.
    if (!imageItems.length) return;

    event.preventDefault();

    for (const item of imageItems) {
      let file = item.getAsFile();

      if (!file) continue;

      const fileName = delimiter + file.name;

      const exists = await window.electron.ipc.invoke("cf-check-file-exists", {
        url: `${publicDomain}/${fileName}`,
      });

      if (exists) {
        // generate a unique file name
        file = new File([file], `${uuidv4()}.${file.type.split('/')[1]}`, {
          type: file.type,
        });
      }

      try {
        await callback([file]);
      } catch (error) {
        console.error('上传失败:', error);
      }
    }
  };

  useEffect(() => {
    if (!enabled) return;

    const onPaste = (event: ClipboardEvent) => {
      onPasteRef.current?.(event);
    };

    document.addEventListener('paste', onPaste);

    return () => {
      document.removeEventListener('paste', onPaste);
    };
  }, [enabled]);
};
