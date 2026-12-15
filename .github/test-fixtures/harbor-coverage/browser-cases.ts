test("recovers a malformed save and safely toggles player preferences", async ({page}) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("corrupt-seeded")) {
      localStorage.setItem("harbor-sprout-island", "{");
      sessionStorage.setItem("corrupt-seeded", "1");
    }
  });
  await page.goto("/");
  await expect(page.locator("#hud-task")).toContainText("Meet the island neighbors");
  expect(await page.evaluate(() => localStorage.getItem("harbor-sprout-island"))).toBeNull();
  const motion = page.locator("#motion-toggle"), audio = page.locator("#mute-toggle");
  const motionText = await motion.textContent(), audioText = await audio.textContent();
  await motion.click(); await expect(motion).not.toHaveText(motionText!);
  await motion.click(); await expect(motion).toHaveText(motionText!);
  await audio.click(); await expect(audio).not.toHaveText(audioText!);
  await page.keyboard.press("e");
  await page.keyboard.press("p");
  await audio.click(); await expect(audio).toHaveText(audioText!);
  await page.setViewportSize({width: 720, height: 600});
  await page.locator("#island-canvas").dragTo(page.locator("#island-canvas"), {
    sourcePosition:{x: 220,y:220},targetPosition:{x:320,y:220}
  });
  for (const key of ["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"]) {
    await page.keyboard.down(key);
    await page.evaluate(()=>new Promise(requestAnimationFrame));
    await page.keyboard.up(key);
  }
  await page.locator("#new-island").click();
  await expect(page.locator("#hud-task")).toContainText("Meet the island neighbors");
  await expect(page.locator("#hud-tool")).toContainText("Hands");
  expect(errors).toEqual([]);
});

test("gives clear feedback when an empty pocket has nothing to donate or sell", async ({page}) => {
  await page.goto("/");
  await page.evaluate(() => {
    const game = window.harborSproutTest!;
    game.goTo("Museum Tent");
    game.interact();
  });
  await expect(page.getByText("The museum is waiting for a new fish or bug.")).toBeVisible();
  await page.evaluate(() => {
    const game = window.harborSproutTest!;
    game.goTo("Shop Stall");
    game.interact();
  });
  await expect(page.getByText(/Sold island goods for/)).toBeVisible();
  await page.evaluate(() => window.harborSproutTest!.interact());
  await expect(page.getByText("The stall buys resources, fish, and bugs.")).toBeVisible();
});

test("gathers, retries a mistimed catch, and keeps donated catches and payments distinct", async ({ page }) => {
  test.setTimeout(65_000); // Software WebGL can take longer to advance four simulated seconds in CI.
  await page.goto("/");
  const snapshot = () => page.evaluate(() => window.harborSproutTest!.snapshot());
  await page.evaluate(() => window.harborSproutTest!.goTo("Shells"));
  await page.keyboard.press("e");
  await expect(page.getByText("Gathered Shells.")).toBeVisible();
  await expect(page.locator("#notice")).not.toHaveClass(/is-loud/, { timeout: 45_000 });
  await page.locator("#mute-toggle").click();
  await expect(page.locator("#mute-toggle")).toHaveText("Audio: off");
  await page.locator("#mute-toggle").click();
  await expect(page.locator("#mute-toggle")).toHaveText("Audio: on");

  const fishCount = (saved: Awaited<ReturnType<typeof snapshot>>) =>
    saved.pocket.find(item => item.id === "reefMinnow")?.count ?? 0;
  await page.evaluate(() => {
    const game = window.harborSproutTest!;
    game.setTool("rod");
    game.goTo("Pond");
    const original = Math.random;
    try { Math.random = () => 0; game.interact(); } finally { Math.random = original; }
  });
  await expect(page.getByText("Almost. The timing was a little early.")).toBeVisible();
  expect(fishCount(await snapshot())).toBe(0);
  await page.evaluate(() => {
    const game = window.harborSproutTest!;
    game.forceCatchSuccess(true);
    game.interact();
    game.goTo("Museum Tent");
    game.interact();
    game.goTo("Pond");
    game.interact();
  });
  await expect(page.getByText("Caught Reef Minnow.", { exact: true })).toBeVisible();
  expect((await snapshot()).donatedCreatures).toContain("reefMinnow");
  expect(fishCount(await snapshot())).toBe(1);

  await page.evaluate(() => window.harborSproutTest!.goTo("Player Tent"));
  await page.keyboard.press("e");
  const paid = await snapshot();
  expect(paid.bells).toBe(0);
  await page.keyboard.press("e");
  await expect(page.getByText("Earn a few Bells before making another loan payment.")).toBeVisible();
  expect((await snapshot()).loanPaid).toBe(paid.loanPaid);
  await expect(page.evaluate(() => {
    try { window.harborSproutTest!.goTo("unknown destination"); return ""; }
    catch (error) { return String(error); }
  })).resolves.toContain("Unknown target");
});

test("uses the equipped tool even between two animation frames and rejects catches into a full pocket", async ({ page }) => {
  await page.goto("/");
  const snapshot = await page.evaluate(() => window.harborSproutTest!.snapshot());
  await page.evaluate(saved => localStorage.setItem("harbor-sprout-island",
    JSON.stringify({ ...saved, pocket: [{ id: "branches", count: 18 }] })), snapshot);
  await page.reload();
  for (const [tool, target] of [["rod", "Pond"], ["net", "Sunwing"]] as const) {
    await page.evaluate(([tool, target]) => {
      const game = window.harborSproutTest!;
      game.setTool(tool);
      game.goTo(target);
      // Two real key handler invocations arrive before the next frame refreshes the prompt.
      for (const key of ["1", "e"]) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key }));
        window.dispatchEvent(new KeyboardEvent("keyup", { key }));
      }
    }, [tool, target] as const);
    await expect(page.getByText(`Equip the ${tool} first.`)).toBeVisible();
  }
  await page.evaluate(() => {
    const game = window.harborSproutTest!;
    game.setTool("net");
    game.goTo("Sunwing");
    game.forceCatchSuccess(true);
    game.interact();
  });
  await expect(page.getByText("Your Pocket is full. Make room before catching more.")).toBeVisible();
  await expect(page.locator("#hud-pocket")).toHaveText("18/18");
  expect(await page.evaluate(() => window.harborSproutTest!.snapshot().pocket)).toEqual([{ id: "branches", count: 18 }]);
});

test("crafts and restores a flower box and refuses a zero-count decoration from an older save", async ({ page }) => {
  await page.goto("/");
  const initial = await page.evaluate(() => window.harborSproutTest!.snapshot());
  const saved = {
    ...initial,
    pocket: [
      { id: "rod", count: 1 }, { id: "net", count: 1 }, { id: "stool", count: 1 },
      { id: "axe", count: 1 }, { id: "shovel", count: 1 }, { id: "flowerBox", count: 1 },
      { id: "softwood", count: 1 }, { id: "flowers", count: 2 }, { id: "clay", count: 1 },
    ],
  };
  await page.evaluate(value => localStorage.setItem("harbor-sprout-island", JSON.stringify(value)), saved);
  await page.reload();
  await page.evaluate(() => {
    const game = window.harborSproutTest!;
    game.goTo("Crafting Stump"); game.interact();
  });
  await expect(page.getByText("Crafted Flower Box.")).toBeVisible();
  await page.keyboard.press("p"); await expect(page.getByText("Placed Driftwood Stool.")).toBeVisible();
  await page.keyboard.press("p"); await expect(page.getByText("Placed Flower Box.")).toBeVisible();
  // Capture counters before a real reload discards the page’s runtime counters.
  const beforeReload = await page.evaluate(() => globalThis.__coverage__);
  expect(beforeReload).toBeTruthy();
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.HARBOR_COUNTERS + "/checkpoint-flower-box.json", JSON.stringify(beforeReload));
  await page.reload();
  const restored = await page.evaluate(() => window.harborSproutTest!.snapshot());
  expect(restored.placedItems.map(item => item.id)).toEqual(["stool", "flowerBox"]);
  await page.evaluate(value => localStorage.setItem("harbor-sprout-island", JSON.stringify(value)),
    { ...restored, pocket: [{ id: "stool", count: 0 }] });
  await page.reload();
  await page.keyboard.press("p");
  await expect(page.getByText("That decoration could not be placed here.")).toBeVisible();
  expect(await page.evaluate(() => window.harborSproutTest!.snapshot().placedItems)).toEqual(restored.placedItems);
});

test("keeps the avatar on the island when walking out toward the sea", async ({ page }) => {
  await page.goto("/");
  const seed = await page.evaluate(() => window.harborSproutTest!.snapshot());
  await page.evaluate(saved => localStorage.setItem("harbor-sprout-island",
    JSON.stringify({ ...saved, pocket: [{ id: "stool", count: 1 }] })), seed);
  await page.reload();
  await page.evaluate(() => window.harborSproutTest!.goTo("Shells"));
  await page.keyboard.down("s");
  await page.evaluate(async () => {
    for (let i = 0; i < 26; i++) await new Promise(requestAnimationFrame);
  });
  await page.keyboard.up("s");
  await page.keyboard.press("p");
  await expect(page.getByText("Placed Driftwood Stool.")).toBeVisible();
  const [stool] = await page.evaluate(() => window.harborSproutTest!.snapshot().placedItems);
  const decorationRadius = Math.hypot(stool.x, stool.z);
  // The avatar stops at 11.4; placing 1.2 units outward should end just short of 12.6.
  expect(decorationRadius).toBeGreaterThan(12.45);
  expect(decorationRadius).toBeLessThanOrEqual(12.61);
});

test("reports a missing app root instead of trying to start rendering", async ({ page }) => {
  await page.route("/", async route => {
    const response = await route.fetch();
    const document = await response.text();
    const missingRoot = document.replace('id="app"', 'id="missing-app"');
    expect(missingRoot).not.toBe(document);
    await route.fulfill({ response, body: missingRoot });
  });
  const [failure] = await Promise.all([page.waitForEvent("pageerror"), page.goto("/")]);
  expect(failure.message).toBe("Missing #app root");
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("names a required control that is missing from the application shell", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Document.prototype.querySelector;
    Document.prototype.querySelector = function <E extends Element = Element>(selectors: string): E | null {
      return selectors === "#mute-toggle" ? null : original.call(this, selectors) as E | null;
    };
  });
  const [failure] = await Promise.all([page.waitForEvent("pageerror"), page.goto("/")]);
  expect(failure.message).toBe("Missing #mute-toggle");
  expect(await page.evaluate(() => window.harborSproutTest)).toBeUndefined();
});
