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

test("a page with a server of its own joins it unless asked for something else",()=>{
  const base="https://example.org/",home=(query="",selection)=>driveUrl(base+query,selection,true).href.slice(base.length);
  assert.equal(home(),"?online=1");
  assert.equal(home("?debug=1"),"?debug=1&online=1");
  for(const query of ["?online=1","?alone=1","?route=i4west","?vehicle=van"]) assert.equal(home(query),query);
  assert.equal(home("?online=1","i4west"),"?route=i4west&alone=1");
  assert.equal(home("?online=1","highway"),"?alone=1");
});
