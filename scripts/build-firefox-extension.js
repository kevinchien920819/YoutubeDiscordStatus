"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const sourceDir = path.join(root, "extension");
const targetDir = path.join(root, "dist", "firefox-extension");

const copyFile = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};

const copyDirectory = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const sourcePath = path.join(from, entry.name);
    const targetPath = path.join(to, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath);
    } else if (entry.isFile()) {
      copyFile(sourcePath, targetPath);
    }
  }
};

fs.rmSync(targetDir, { recursive: true, force: true });
copyDirectory(path.join(sourceDir, "src"), path.join(targetDir, "src"));
copyFile(path.join(sourceDir, "manifest.firefox.json"), path.join(targetDir, "manifest.json"));

console.log(`Firefox extension written to ${path.relative(root, targetDir)}`);
