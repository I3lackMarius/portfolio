import process from "node:process";
import { mergeConfig } from "vite";
import viteConfig from "./vite.config.js";

const envDir = process.env.LIFE2_P03_EMPTY_ENV;
if (!envDir) {
  throw new Error("LIFE2_P03_EMPTY_ENV must point to an empty directory");
}

export default mergeConfig(viteConfig, { envDir });
