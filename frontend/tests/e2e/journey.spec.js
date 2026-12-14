import { expect, test } from "@playwright/test";

// One real browser journey: load the demo student, build a plan, open the
// exact planned activity, complete it, then rerun and see the evidence change.
test("a planned activity routes to its exact concept and changes the next run", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Demo . synthetic student/)).toBeVisible();

  await page.getByRole("tab", { name: "Intelligence" }).click();
  await page.getByRole("button", { name: /Run the intelligence loop/ }).click();
  await expect(page.getByText("Your next steps")).toBeVisible({ timeout: 90000 });
  await expect(page.getByText(/Synthetic scenarios show the workflow/)).toBeVisible();

  const stepCard = page.locator(".plan-step").filter({ has: page.getByRole("button", { name: /Practise in Academics/ }) }).first();
  const conceptLabel = (await stepCard.locator("strong").first().textContent()).trim();
  await stepCard.getByRole("button", { name: /Practise in Academics/ }).click();

  await expect(page.locator(".concept-chip.selected")).toContainText(conceptLabel);

  for (let i = 0; i < 3; i += 1) {
    await page.locator(".choice-btn").first().click();
    const next = page.getByRole("button", { name: "Next question" });
    if (await next.count()) {
      await next.click();
    } else {
      await page.getByRole("button", { name: "See how I did" }).click();
    }
  }
  await expect(page.locator(".practice-review")).toBeVisible();

  await page.getByRole("tab", { name: "Intelligence" }).click();
  await page.getByRole("button", { name: /Run the intelligence loop/ }).click();
  await expect(page.getByText(/Since your last run/)).toBeVisible({ timeout: 90000 });
  await expect(page.getByText(/evidence \+\d+/)).toBeVisible();
});

test("real-only mode discloses a thin sample instead of filling it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Intelligence" }).click();
  await page.getByRole("button", { name: "Real listings only" }).click();
  await page.getByRole("button", { name: /Run the intelligence loop/ }).click();
  await expect(page.getByText(/Real listings only\. No synthetic scenarios/)).toBeVisible({ timeout: 90000 });
  await expect(page.getByText(/0 demo scenarios/)).toBeVisible();
});