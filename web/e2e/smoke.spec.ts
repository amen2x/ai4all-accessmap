import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Fail on uncaught errors; ignore third-party basemap style warnings. */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && !/openfreemap|tiles|Failed to load resource/i.test(m.text())) errors.push(m.text());
  });
  return errors;
}

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    // MapLibre's canvas and attribution controls are third-party widgets.
    .exclude(".maplibregl-ctrl")
    .analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
}

test("home page explains the project and links to every tool", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("sidewalk data");
  for (const name of ["Explore Amsterdam's sidewalk network", "Check a single segment", "Search crowd-labelled US addresses"]) {
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  }
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("explorer: presets change counts, table selects a segment, URL is shareable", async ({ page, isMobile }) => {
  const errors = trackErrors(page);
  await page.goto("/amsterdam");
  await expect(page.getByRole("heading", { name: "Amsterdam sidewalk network" })).toBeVisible();
  await expect(page.getByText(/Insufficient data\s*1,923/)).toBeVisible();

  await page.getByRole("radio", { name: /AccessMap v1 rule/ }).check();
  await expect(page.getByText(/Insufficient data\s*2 \(/)).toBeVisible();
  await expect(page).toHaveURL(/uc=1/);

  await page.getByRole("tab", { name: /Table/ }).click();
  await page.getByRole("table").getByRole("button", { name: /^#\d+$/ }).first().click();
  await expect(page.locator("#seg-title")).toBeVisible();
  await expect(page).toHaveURL(/seg=\d+/);
  if (!isMobile) await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("explorer restores state from a shared link", async ({ page }) => {
  await page.goto("/amsterdam?w=1.2&c=0.04&seg=50426");
  await expect(page.locator("#seg-title")).toBeVisible();
  await expect(page.getByLabel("Minimum clear width")).toHaveValue("1.2");
});

test("checker updates the result as inputs change", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/check");
  await page.getByLabel("Obstacle-free width").selectOption({ label: "Over 1.6 m" });
  await page.getByLabel("Maximum curb height at the crossing").selectOption({ label: "4 cm" });
  await expect(page.getByText("Meets criteria").first()).toBeVisible();
  await page.getByLabel("Maximum curb height at the crossing").selectOption({ label: "8 cm" });
  await expect(page.getByText("Curb: fails criteria.")).toBeVisible();
  await page.getByLabel("Maximum curb height at the crossing").selectOption({ label: "Not recorded" });
  await expect(page.getByText("Curb: insufficient data.")).toBeVisible();
  await expect(page.getByText(/P\(accessible\)/)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("address search classifies matches and flags uncovered addresses", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/addresses");
  const box = page.getByRole("searchbox");
  await box.fill("4210 Southwest 167th Avenue, Beaverton, OR 97007, USA");
  await expect(page.getByText("Exact match").first()).toBeVisible();
  await box.fill("4212 Southwest 167th Avenue Beaverton");
  await expect(page.getByText("This address is probably not in the dataset")).toBeVisible();
  await expect(page.getByText("Same street, different house number").first()).toBeVisible();
  await page.getByRole("button", { name: /4210 Southwest 167th Avenue/ }).click();
  await expect(page.getByRole("heading", { name: /4210 Southwest 167th Avenue/ })).toBeVisible();
  await expect(page).toHaveURL(/id=0/);
  expect(errors).toEqual([]);
});

test("research page renders generated results", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/research");
  await expect(page.getByRole("heading", { name: "Key findings" })).toBeVisible();
  await expect(page.getByText("H1 · Original Random Forest, reproduced (80/20 split)")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("about and 404 pages", async ({ page }) => {
  await page.goto("/about");
  await expect(page.getByText(/AI4ALL Ignite Group 13A/).first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  const res = await page.goto("/does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "This page isn't on the map" })).toBeVisible();
});
