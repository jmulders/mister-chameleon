/**
 * On a phone the split text-and-media blocks stack. Every one of them reads
 * text, then media, so a page that alternates right and left never shows two
 * images in a row.
 */

import { describe, it } from "node:test";
import assert           from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync("components/blocks/sections/TextMediaBlock.tsx", "utf8");

/** The markup of one variant, up to the next variant's marker. */
function part(start: string, end: string): string {
  const from = component.indexOf(start);
  assert.ok(from > 0, `found ${start}`);
  const to = component.indexOf(end, from);
  assert.ok(to > from, `found ${end} after ${start}`);
  return component.slice(from, to);
}

describe("split text-and-media blocks on a phone", () => {
  const left  = part('if (variant === "text_media_left")', "// ── text_media_right");
  const right = part("// ── text_media_right", "\n}\n");

  it("media left puts the text first in the markup", () => {
    assert.ok(left.indexOf("{text}") > 0 && left.indexOf("{text}") < left.indexOf("{media}"));
  });

  it("media left still draws the media on the left from lg up", () => {
    assert.match(left, /flex flex-col [^"]*lg:flex-row-reverse/);
    assert.doesNotMatch(left, /lg:flex-row[ "]/);
  });

  it("media right keeps text first as well", () => {
    assert.ok(right.indexOf("{text}") > 0 && right.indexOf("{text}") < right.indexOf("{media}"));
    assert.match(right, /flex flex-col [^"]*lg:flex-row /);
  });
});
