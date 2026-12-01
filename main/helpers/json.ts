import fs from "fs";
import { log } from "./log";

export const safeParse = (json: string, defaultOuput = {}) => {
  if (!fs.existsSync(json)) {
    return defaultOuput;
  }

  const content = fs.readFileSync(json, "utf-8");

  try {
    return JSON.parse(content);
  } catch (error) {
    log.error("json file could not be parsed, using the default value", {
      path: json,
      error,
    });
    return defaultOuput;
  }
};
