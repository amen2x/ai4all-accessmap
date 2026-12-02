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

test("home page leads into the product", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("doesn't show you the step");
  await expect(page.getByRole("link", { name: "Take the 90-second tour" })).toBeVisible();
  await expect(page.getByRole("slider", { name: /Compare a typical map/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Seattle Central College/ })).toHaveAttribute("href", /dest=seattle-central-college/);
  const demo = page.getByRole("radiogroup", { name: "How do you get around?" });
  await demo.scrollIntoViewIfNeeded();
  await demo.getByRole("radio", { name: /can't use steps/ }).click();
  await expect(page.getByText(/(longer than the shortest walk|As short as the shortest walk)/)).toBeVisible({ timeout: 30_000 });
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("home search hands a place to the explorer", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Look up a real place").fill("Tenement Museum");
  await page.getByRole("button", { name: "Explore", exact: true }).click();
  await expect(page).toHaveURL(/region=nyc-lower-east-side/, { timeout: 30_000 });
  await expect(page.getByRole("region", { name: /The last 300 m to Lower East Side Tenement Museum/ })).toBeVisible({ timeout: 30_000 });
});

test("explore: region analysis, layers, search and shareable URL", async ({ page, isMobile }) => {
  const errors = trackErrors(page);
  await page.goto("/explore?region=seattle-capitol-hill");
  await expect(page.getByRole("combobox", { name: /Search a place/ })).toBeVisible();
  await expect(page.getByText(/Loading Seattle data/)).toBeHidden({ timeout: 30_000 });

  await page.getByRole("button", { name: "Use map centre" }).click();
  await expect(page.getByRole("region", { name: "Area summary" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Crossings \(\d+\)$/ })).toBeVisible();
  await expect(page).toHaveURL(/at=-122\./);

  await page.getByRole("checkbox", { name: /Project Sidewalk labels/ }).check();
  await expect(page).toHaveURL(/layers=[^&]*ps/);

  const box = page.getByRole("combobox", { name: /Search a place/ });
  await box.fill("broadway");
  const option = page.getByRole("option", { name: /Broadway/ }).first();
  await expect(option).toBeVisible({ timeout: 15_000 });
  await option.click();
  await expect(page.getByRole("region", { name: "Area summary" })).toBeVisible();

  if (!isMobile) await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("explore restores an analysis from a shared link and compares two spots", async ({ page }) => {
  await page.goto("/explore?region=washington-dc-downtown&at=-77.03000,38.90300&vs=-77.02000,38.90800&r=500");
  await expect(page.getByRole("heading", { name: /Comparison \(500 m radius\)/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("columnheader", { name: "Area B" })).toBeVisible();
});

test("coverage page shows every region with its gaps", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/coverage");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("missing");
  await expect(page.getByRole("article")).toHaveCount(5);
  await expect(page.getByRole("img", { name: /OSM documentation index.*Seattle/ })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("journeys compare four profiles on real sidewalks", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/journey");
  const group = page.getByRole("radiogroup", { name: "Highlight a journey" });
  await expect(group).toBeVisible({ timeout: 30_000 });
  await expect(group.getByRole("radio")).toHaveCount(4);
  await expect(group.getByRole("radio", { name: /Shortest walk.*km/ })).toBeVisible();
  await group.getByRole("radio", { name: /Gentle slopes/ }).click();
  await expect(page).toHaveURL(/p=gentle/);
  await expect(page.getByRole("slider", { name: /Elevation profile, Gentle slopes/ })).toBeVisible();
  await page.getByRole("combobox", { name: "Example trip" }).selectOption({ label: "Washington, DC: Metro Center → Convention Center" });
  await expect(page).toHaveURL(/region=washington-dc-downtown/);
  await expect(group.getByRole("radio", { name: /Shortest walk.*km/ })).toBeVisible({ timeout: 30_000 });
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("journeys show the trade-offs between paths", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/journey?preset=sea-library-hospital");
  const paths = page.getByRole("radiogroup", { name: "Trade-off paths" });
  await expect(paths).toBeVisible({ timeout: 30_000 });
  expect(await paths.getByRole("radio").count()).toBeGreaterThan(1);
  await paths.getByRole("radio").nth(1).click();
  await expect(page.getByText(/^Showing: .*climb/)).toBeVisible();
  await expect(page.getByRole("heading", { name: /Elevation · Chosen trade-off/ })).toBeVisible();
  await page.getByRole("radiogroup", { name: "Highlight a journey" }).getByRole("radio", { name: /Shortest walk/ }).click();
  await expect(page.getByRole("heading", { name: /Elevation · Shortest walk/ })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("explore: weak links and evidence status explain themselves", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/explore?region=seattle-capitol-hill&layers=paths,weak&sel=weak:0");
  await expect(page.getByText(/^Critical link/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Step-free network behind it")).toBeVisible();
  await page.goto("/explore?region=seattle-capitol-hill&layers=paths,evidence&sel=evidence:30");
  await expect(page.getByText("Decision rule")).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

test("guided tour walks through real places", async ({ page }) => {
  await page.goto("/explore?tour=1");
  const tour = page.getByRole("region", { name: "Guided tour" });
  await expect(tour).toContainText("A street map");
  await tour.getByRole("button", { name: "Next", exact: true }).click();
  await expect(tour).toContainText("Within 300 m of Seattle Central College", { timeout: 30_000 });
  await expect(page).toHaveURL(/tour=2/);
  await tour.getByRole("button", { name: "Exit tour" }).click();
  await expect(tour).toBeHidden();
});

test("neighbourhood comparison shows districts with intervals", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/divide");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("neighbourhood");
  const table = page.getByRole("table");
  await expect(table.getByRole("row")).toHaveCount(14);
  await page.getByRole("radio", { name: "Corners without a curb ramp" }).click();
  await expect(page.getByText(/Corners without a curb ramp:/)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("survey planner simulates a budget against random choice", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/survey?region=seattle-capitol-hill");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("check first");
  const result = page.locator("[aria-live=polite]").filter({ hasText: "held-out sample trips" });
  await expect(result).toContainText("places", { timeout: 30_000 });
  await page.getByLabel(/Survey budget/).fill("5");
  await expect(result).toContainText("surveying 5 places");
  await expect(page.getByRole("list").filter({ hasText: "1." }).first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  expect(errors).toEqual([]);
});

test("methodology renders sources, experiments and the research archive", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/methodology");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("How AccessMap knows");
  await expect(page.getByRole("heading", { name: /X1 · How far do independent sources agree/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /X2 · Can open street data predict/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /X3 · Could AccessMap estimate kerbs/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /How sure are we\? Evidence status/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Trade-offs and weak links/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Survey planning \(simulation\)/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Amsterdam PMR explorer/ })).toBeVisible();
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
