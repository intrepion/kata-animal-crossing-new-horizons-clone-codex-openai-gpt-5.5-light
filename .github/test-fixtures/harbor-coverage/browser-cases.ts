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
