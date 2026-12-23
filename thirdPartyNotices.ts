// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

/** Where Settings → About links to; at the root of the built console. */
export const NOTICES_FILE = "THIRD-PARTY-NOTICES.txt";

// Tailwind and its plugin write the stylesheet, so their code is in it without
// being a module of the bundle.
const STYLESHEET_PACKAGES = ["tailwindcss", "tailwindcss-animate"];

const LICENSE_FILE = /^(licen[cs]e|copying|notice|ofl)([.-].*)?$/i;

/** The folder of the npm package a file belongs to, or undefined for our own. */
function packageFolder(file: string): string | undefined {
  return file.match(/^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
}

/** One package's entry: its name, its license, and the license's text. */
function notice(folder: string): { title: string; text: string } {
  const manifest = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf-8"));
  const title = `${manifest.name} ${manifest.version}`;
  if (!manifest.license) throw new Error(`${title} names no license; look it up before shipping it.`);

  const author = typeof manifest.author === "string" ? manifest.author : manifest.author?.name;
  const repository = typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
  const texts = readdirSync(folder)
    .filter((name) => LICENSE_FILE.test(name))
    .sort()
    .map((name) => readFileSync(path.join(folder, name), "utf-8").trim());
  const text = [
    `License: ${manifest.license}`,
    author && `Author: ${author}`,
    repository && `Source: ${repository}`,
    "",
    texts.length > 0 ? texts.join("\n\n") : "The package comes without a license text of its own.",
  ];
  return { title, text: text.filter((line) => line !== undefined).join("\n") };
}

/**
 * Writes the licenses of the npm packages and fonts that are built into the
 * console next to it. Their licenses (MIT, ISC, the SIL Open Font License and
 * others) ask for that in every copy, and minifying drops their comments.
 */
export function thirdPartyNotices(): Plugin {
  return {
    name: "third-party-notices",
    apply: "build",
    generateBundle() {
      const folders = new Set(STYLESHEET_PACKAGES.map((name) => path.resolve(__dirname, "node_modules", name)));
      // The modules of the bundle, and the files the stylesheet imports: the fonts.
      for (const file of [...this.getModuleIds(), ...this.getWatchFiles()]) {
        const folder = packageFolder(file);
        if (folder && existsSync(path.join(folder, "package.json"))) folders.add(folder);
      }
      const notices = new Map([...folders].map(notice).map(({ title, text }) => [title, text]));
      const rule = "=".repeat(80);
      const entries = [...notices]
        .sort(([a], [b]) => a.localeCompare(b, "en"))
        .map(([title, text]) => `${rule}\n${title}\n${rule}\n\n${text}\n`);
      this.emitFile({
        type: "asset",
        fileName: NOTICES_FILE,
        source:
          "Third-party software in the SYS-PROTECT web console\n\n" +
          "The console is built with the packages and fonts below, which keep their own licenses.\n\n" +
          entries.join("\n"),
      });
    },
  };
}
