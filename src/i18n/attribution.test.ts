// SPDX-License-Identifier: Apache-2.0
// Copyright © 2026 Norvitex OÜ (AltaStor.com)

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const LOCALES = new URL("./locales/", import.meta.url);

// The Apache License asks to keep the attribution, so renaming the product must not reach it.
for (const locale of readdirSync(LOCALES)) {
  test(`Settings → About says in "${locale}" what SYS-PROTECT is based on`, () => {
    const settings = JSON.parse(readFileSync(new URL(`${locale}/settings.json`, LOCALES), "utf-8"));
    assert.match(settings.about.brand.basedOn, /AltaStor.*Apache.*© 2026 Norvitex OÜ/);
  });
}
