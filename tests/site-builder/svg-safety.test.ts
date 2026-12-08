import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { unsafeSvgReason } from "@/lib/site-builder/svg-safety";

describe("unsafeSvgReason", () => {
  it("passes a plain logo", () => {
    assert.equal(unsafeSvgReason('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h10v10z" fill="#123"/></svg>'), null);
  });
  it("refuses script, handlers, javascript: links and embedded HTML", () => {
    assert.match(unsafeSvgReason("<svg><script>alert(1)</script></svg>")!, /script/);
    assert.match(unsafeSvgReason('<svg onload="x()"></svg>')!, /event handler/);
    assert.match(unsafeSvgReason('<svg><a href="javascript:x()">a</a></svg>')!, /javascript:/);
    assert.match(unsafeSvgReason("<svg><foreignObject><div/></foreignObject></svg>")!, /HTML/);
  });
});
