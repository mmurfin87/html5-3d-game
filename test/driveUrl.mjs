import test from "node:test";
import assert from "node:assert/strict";
import {driveUrl} from "../src/driveUrl.ts";

test("retired drives resolve to a supported map without demo settings",()=>{
  const base="https://example.org/game/";
  for(const route of ["orlando","tampa","i4west","florida","beatty","breckenridge","breckinridge","highway","other"]){
    const url=driveUrl(base+"?route="+route+"&start=offramp&stream=1&trip=turnpike&debug=1#game");
    assert.equal(url.href,base+"?route="+(route==="highway"?"highway":"i4west")+"&debug=1#game");
  }
  assert.equal(driveUrl(base,"i4west").href,base+"?route=i4west");
  assert.equal(driveUrl(base+"?route=i4west","highway").href,base+"?route=highway");
});

test("a drive starts in Florida unless it asks for the highway",()=>{
  const base="https://example.org/game/";
  assert.equal(driveUrl(base).href,base+"?route=i4west");
  assert.equal(driveUrl(base+"?debug=1").href,base+"?debug=1&route=i4west");
  assert.equal(driveUrl(base+"?route=highway").href,base+"?route=highway");
  // The van and semi have only ever started on the highway.
  assert.equal(driveUrl(base+"?vehicle=van").href,base+"?vehicle=van&route=highway");
  assert.equal(driveUrl(base+"?route=i4west&vehicle=van").href,base+"?route=i4west&vehicle=van");
  // A server's world is in Florida too, unless the page was sent to another.
  assert.equal(driveUrl(base+"?online=1&route=i4west").href,base+"?online=1&route=i4west");
  assert.equal(driveUrl(base+"?online=1&route=highway").href,base+"?online=1&route=highway");
  assert.equal(driveUrl(base+"?online=1&vehicle=van").href,base+"?online=1&vehicle=van&route=i4west");
});

test("a page with a server of its own joins it unless asked for something else",()=>{
  const base="https://example.org/",home=(query="",selection)=>driveUrl(base+query,selection,true).href.slice(base.length);
  assert.equal(home(),"?online=1&route=i4west");
  assert.equal(home("?debug=1"),"?debug=1&online=1&route=i4west");
  for(const query of ["?online=1&route=i4west","?online=1&route=highway","?route=i4west","?route=highway"]) assert.equal(home(query),query);
  assert.equal(home("?online=1"),"?online=1&route=i4west");
  assert.equal(home("?alone=1"),"?alone=1&route=i4west");
  assert.equal(home("?vehicle=van"),"?vehicle=van&route=highway");
  assert.equal(home("?online=1","i4west"),"?alone=1&route=i4west");
  assert.equal(home("?online=1","highway"),"?alone=1&route=highway");
});
