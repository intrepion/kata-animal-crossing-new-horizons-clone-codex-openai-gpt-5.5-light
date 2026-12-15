import { removeItem } from "../src/state";
it("rejects invalid inventory operations without charging Bells or changing the pocket", () => {
  const island = createIslandState();
  const before = serializeIslandState(island);
  expect(addItem(island, "shells", 0)).toBe(false);
  expect(removeItem(island, "shells", -1)).toBe(false);
  expect(removeItem(island, "shells", 2)).toBe(false);
  expect(removeItem(island, "reefMinnow")).toBe(false);
  expect(sellItem(island, "rod")).toBe(0);
  expect(sellItem(island, "shells", 2)).toBe(0);
  expect(donateCreature(island, "shells")).toBe(false);
  expect(donateCreature(island, "reefMinnow")).toBe(false);
  expect(placeItem(island, "stool", 0, 0)).toBe(false);
  expect(repayLoan(island, -100)).toBe(0);
  expect(serializeIslandState(island)).toEqual(before);
});

it("does not consume duplicate donations or finish merely by paying the loan", () => {
  const island = createIslandState();
  expect(addItem(island, "pondSkipper", 2)).toBe(true);
  expect(donateCreature(island, "pondSkipper")).toBe(true);
  expect(donateCreature(island, "pondSkipper")).toBe(false);
  expect(itemCount(island, "pondSkipper")).toBe(1);
  island.bells = 1300;
  expect(repayLoan(island, 5000)).toBe(1200);
  expect(island.bells).toBe(100);
  expect(island.completed).toBe(false);
  expect(repayLoan(island, 100)).toBe(0);
});

it("rejects unavailable recipes and preserves the pocket", () => {
  const island = createIslandState();
  island.knownRecipes.delete("rod");
  const before = serializeIslandState(island);
  expect(craftItem(island, "rod")).toBe(false);
  expect(serializeIslandState(island)).toEqual(before);
  expect(removeItem(island, "branches", itemCount(island, "branches"))).toBe(true);
  expect(craftItem(island, "net")).toBe(false);
});

it("starts a missing legacy craft counter at zero and preserves unrelated progress", () => {
  const saved = serializeIslandState(createIslandState());
  delete saved.taskProgress.craftTools;
  saved.taskProgress.meetNeighbors = 2;
  const restored = hydrateIslandState(saved);
  expect(craftItem(restored, "rod")).toBe(true);
  expect(restored.taskProgress.craftTools).toBe(1);
  expect(restored.taskProgress.meetNeighbors).toBe(2);
  expect(itemCount(restored, "rod")).toBe(1);
});

it("shows the evening wrap-up when a restored save has no pending tasks", () => {
  const saved = serializeIslandState(createIslandState());
  saved.taskProgress = {
    meetNeighbors: 3, craftTools: 2, firstDonation: 1, decorateIsland: 1, repayLoan: 1200,
  };
  expect(currentTask(hydrateIslandState(saved))).toBe("Enjoy the evening wrap-up");
});
