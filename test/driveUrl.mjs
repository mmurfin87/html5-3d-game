import test from "node:test";
import assert from "node:assert/strict";
import {driveUrl} from "../src/driveUrl.ts";

test("retired drives resolve to a supported map without demo settings",()=>{
  const base="https://example.org/game/";
  for(const route of ["orlando","tampa","i4west","florida","beatty","breckenridge","breckinridge","highway","other"]){
    const url=driveUrl(base+"?route="+route+"&start=offramp&stream=1&trip=turnpike&debug=1#game");
    const mapped=["orlando","tampa","i4west","florida"].includes(route);
    assert.equal(url.href,base+"?"+(mapped?"route=i4west&":"")+"debug=1#game");
  }
  assert.equal(driveUrl(base).href,base);
  assert.equal(driveUrl(base,"i4west").href,base+"?route=i4west");
  assert.equal(driveUrl(base+"?route=i4west","highway").href,base);
});
