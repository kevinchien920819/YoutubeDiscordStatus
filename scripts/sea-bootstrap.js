"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const executablePath = fs.realpathSync(process.execPath);
const executableDir = path.dirname(executablePath);
const appRoot = path.join(executableDir, "app");
const packagePath = path.join(appRoot, "package.json");

if (!fs.existsSync(packagePath)) {
  console.error(`Packaged app files were not found at ${appRoot}`);
  process.exit(1);
}

process.chdir(appRoot);

const requireFromApp = createRequire(packagePath);
requireFromApp("./src/main.js");
