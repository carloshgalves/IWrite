import { beforeEach, expect, test, vi } from "vitest";
import {
  adoptRestoreNoticeScope, clearRestoreNotice, readRestoreNotice, settleRestoreNotice, startRestoreNotice, subscribeRestoreNotice,
} from "@/features/scenes/restore-notice";

const target = { scope: "scope-a", bookId: "book-1", sceneId: "scene-1", keepsLocalText: false };
const read = () => readRestoreNotice("scope-a", "book-1", "scene-1");

beforeEach(() => adoptRestoreNoticeScope("scope-none"));

test("answers only for the account, book and scene that started it", () => {
  const notice = startRestoreNotice(target);
  expect(read()).toBe(notice);
  expect(readRestoreNotice("scope-b", "book-1", "scene-1")).toBeNull();
  expect(readRestoreNotice("scope-a", "book-2", "scene-1")).toBeNull();
  expect(readRestoreNotice("scope-a", "book-1", "scene-2")).toBeNull();
});

test("keeps one notice for each scene", () => {
  startRestoreNotice(target);
  clearRestoreNotice(startRestoreNotice({ ...target, sceneId: "scene-2" }));
  expect(read()).not.toBeNull();
});

test("an older restore neither settles nor clears a newer one of the same scene", () => {
  const older = startRestoreNotice(target);
  const newer = startRestoreNotice(target);
  settleRestoreNotice(older, "unknown");
  clearRestoreNotice(older);
  expect(read()).toBe(newer);
});

test("another account ends it for good, and a missing session does not", () => {
  const notice = startRestoreNotice(target);
  adoptRestoreNoticeScope(null);
  adoptRestoreNoticeScope("scope-a");
  expect(read()).toBe(notice);
  adoptRestoreNoticeScope("scope-b");
  settleRestoreNotice(notice, "unknown");
  expect(read()).toBeNull();
});

test("tells its readers about each change until they leave", () => {
  const listener = vi.fn();
  const unsubscribe = subscribeRestoreNotice(listener);
  const notice = startRestoreNotice(target);
  settleRestoreNotice(notice, "unknown");
  clearRestoreNotice(notice);
  expect(listener).toHaveBeenCalledTimes(2);
  clearRestoreNotice(read());
  expect(listener).toHaveBeenCalledTimes(3);
  unsubscribe();
  startRestoreNotice(target);
  expect(listener).toHaveBeenCalledTimes(3);
});
