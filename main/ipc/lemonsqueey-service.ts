import { ipcMain } from "electron";
import fetch from "node-fetch";
import { storeConfig, getConfig } from "../helpers";
import { log } from "../helpers/log";

ipcMain.handle("activate-license", async (evt, { license_key }) => {
  const startedAt = Date.now();
  let rsp;

  try {
    rsp = await fetch("https://api.lemonsqueezy.com/v1/licenses/activate", {
      method: "POST",
      body: JSON.stringify({ license_key, instance_name: "R2Uploader" }),
      headers: {
        "Content-Type": "application/json",
      },
    });
  } catch (error) {
    log.error("license activation request failed", {
      durationMs: Date.now() - startedAt,
      error,
    });
    throw error;
  }

  const status = rsp.status;
  const data = await rsp.json();

  if (data?.activated) {
    storeConfig({
      license: license_key,
      activated: true,
      instance_id: data?.instance?.id,
    });

    log.info("license activated", {
      status,
      instanceId: data?.instance?.id,
      durationMs: Date.now() - startedAt,
    });

    evt.sender.send("config-updated", getConfig());
  } else {
    log.warn("license activation rejected", {
      status,
      reason: data?.error,
      licenseKeyStatus: data?.license_key?.status,
      durationMs: Date.now() - startedAt,
    });
  }

  return data;
});

ipcMain.handle("deactivate-license", async (evt) => {
  const config = getConfig();
  const startedAt = Date.now();
  let rsp;

  try {
    rsp = await fetch(
      "https://api.lemonsqueezy.com/v1/licenses/deactivate",
      {
        method: "POST",
        body: JSON.stringify({
          license_key: config.license,
          instance_id: config.instance_id,
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  } catch (error) {
    log.error("license deactivation request failed", {
      durationMs: Date.now() - startedAt,
      error,
    });
    throw error;
  }

  const status = rsp.status;
  const data = await rsp.json();

  if (data?.deactivated) {
    storeConfig({
      license: "",
      activated: false,
      instance_id: "",
    });

    log.info("license deactivated", {
      status,
      instanceId: config.instance_id,
      durationMs: Date.now() - startedAt,
    });

    evt.sender.send("config-updated", getConfig());
  } else {
    log.warn("license deactivation rejected", {
      status,
      reason: data?.error,
      instanceId: config.instance_id,
      durationMs: Date.now() - startedAt,
    });
  }

  return data;
});
