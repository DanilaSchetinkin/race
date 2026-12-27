import test from "node:test";
import assert from "node:assert/strict";
import { createTouchState } from "../src/mobileTouch.js";
test("mobile gas and steering belong to independent pointer IDs",()=>{
 const t=createTouchState();
 t.press(12,"gas");t.press(5,"left");assert.equal(t.state.gas,true);assert.equal(t.state.left,true);
 t.release(5);assert.equal(t.state.gas,true);assert.equal(t.state.left,false);
 t.release(12);assert.equal(t.state.gas,false);
});
test("two fingers on the same button do not cancel each other",()=>{
 const log=[];const t=createTouchState((name,on)=>log.push([name,on]));
 t.press(1,"gas");t.press(2,"gas");t.release(1);assert.equal(t.state.gas,true);
 t.release(2);assert.equal(t.state.gas,false);assert.deepEqual(log,[["gas",true],["gas",false]]);
});
test("orientation/visibility/reset cleanup releases every held action and ignores late cancels",()=>{
 const t=createTouchState();t.press(1,"gas");t.press(2,"handbrake");t.press(3,"right");
 t.clear();assert.ok(Object.values(t.state).every(x=>!x));assert.equal(t.release(1),false);
 t.press(10,"left");t.release(1);assert.equal(t.state.left,true);
 t.press(10,"right");assert.equal(t.state.left,false);assert.equal(t.state.right,true);
 t.release(10);assert.ok(Object.values(t.state).every(x=>!x));
});

import { portraitFovBonus } from "../src/mobileTouch.js";
test("portrait phone chase view widens without touching landscape or desktop projection",()=>{
 assert.ok(portraitFovBonus(393/873,true)>10);
 assert.equal(portraitFovBonus(873/393,true),0);
 assert.equal(portraitFovBonus(393/873,false),0);
 assert.equal(portraitFovBonus(16/9,false),0);
 assert.ok(portraitFovBonus(.1,true)<=13);
});
