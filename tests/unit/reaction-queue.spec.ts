import { expect, it } from "vitest";
import { createReactionQueue } from "@/components/client-experience/reaction-queue";

it("keeps a rapid save after like and merges duplicate pending saves", async () => {
  const q = createReactionQueue();
  const events: string[] = [];
  const like = q.enqueue("like", "post", async () => {
    events.push("like");
    await Promise.resolve();
    events.push("liked");
    return true;
  });
  const save = q.enqueue("save", "post", async () => {
    events.push("save");
    return true;
  });
  expect(q.enqueue("save", "post", async () => false)).toBe(save);
  await Promise.all([like, save]);
  expect(events).toEqual(["like", "liked", "save"]);
  expect(q.hasPending()).toBe(false);
});

it("cancels queued writes when access ends", async () => {
  const q = createReactionQueue();
  void q.enqueue("like", "post", async () => {
    q.close();
    return false;
  });
  expect(await q.enqueue("save", "post", async () => true)).toBe(false);
});
