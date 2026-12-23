import assert from "node:assert/strict";
import { test } from "node:test";
import { InputState } from "../input.js";

test("holding Space queues one jump until it is released", () => {
  const input = new InputState();
  input.keyDown("Space");
  input.keyDown("Space");
  assert.equal(input.take().jump, true);
  input.keyDown("Space");
  assert.equal(input.take().jump, false);
  input.keyUp("Space");
  input.keyDown("Space");
  assert.equal(input.take().jump, true);
});

test("losing focus clears held keys and queued presses", () => {
  const input = new InputState();
  input.keyDown("KeyW");
  input.keyDown("Space");
  input.snap();
  input.clear();
  const { moveX, moveZ, jump, snap } = input.take();
  assert.deepEqual({ moveX, moveZ, jump, snap }, { moveX: 0, moveZ: 0, jump: false, snap: false });
});

test("opposite keys cancel and mouse right turns right", () => {
  const input = new InputState();
  input.keyDown("KeyA");
  input.keyDown("KeyD");
  input.keyDown("KeyW");
  input.look(100, 0);
  const { moveX, moveZ, yaw } = input.take();
  assert.deepEqual([moveX, moveZ], [0, 1]);
  assert.ok(yaw < 0);
});
