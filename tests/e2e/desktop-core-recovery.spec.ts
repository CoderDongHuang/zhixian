import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { login, resetFixtures } from "./helpers";

test.beforeEach(async ({ request }) => { await resetFixtures(request); });

for (const failure of ["network", "non-json"] as const) {
  test(`bookmark can retry a ${failure} failure`, async ({ page }) => {
    await login(page);
    await page.goto("/events/e2e-event-ai");
    await page.route("**/api/feed/e2e-feed-ai/bookmark", route => failure === "network" ? route.abort() : route.fulfill({ status: 502, contentType: "text/html", body: "Unavailable" }));
    await page.getByRole("button", { name: "收藏", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("收藏操作失败");
    await page.unroute("**/api/feed/e2e-feed-ai/bookmark");
    await page.getByRole("button", { name: "收藏", exact: true }).click();
    await expect(page.getByRole("button", { name: "已收藏", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "已收藏", exact: true })).toBeVisible();
  });

  test(`learning replan releases its button after a ${failure} failure`, async ({ page }) => {
    await login(page);
    await page.goto("/learning");
    await page.route("**/api/learning/path/regenerate", route => failure === "network" ? route.abort() : route.fulfill({ status: 502, contentType: "text/html", body: "Unavailable" }));
    await page.getByRole("button", { name: "重新规划路线", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("重新规划失败");
    await expect(page.getByRole("button", { name: "重新规划路线", exact: true })).toBeEnabled();
    await page.unroute("**/api/learning/path/regenerate");
    const completed = page.waitForResponse(response => response.url().endsWith("/api/learning/path/regenerate"));
    await page.getByRole("button", { name: "重新规划路线", exact: true }).click();
    expect((await completed).ok()).toBe(true);
    await expect(page.getByRole("button", { name: "重新规划路线", exact: true })).toBeEnabled();
  });
}

test("search survives reload and shows empty results and recoverable errors", async ({ page }) => {
  await login(page);
  await page.goto("/search");
  await page.getByLabel("搜索词", { exact: true }).fill("E2E Company");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page.getByRole("link", { name: "E2E Company", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("搜索词", { exact: true })).toHaveValue("E2E Company");
  await expect(page.getByRole("link", { name: "E2E Company", exact: true })).toBeVisible();
  await page.route("**/api/search?**", route => route.fulfill({ json: { items: [] } }));
  await page.getByLabel("搜索词", { exact: true }).fill("不存在的研究对象");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("没有找到相关内容");
  await page.unroute("**/api/search?**");
  await page.route("**/api/search?**", route => route.abort());
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "搜索服务暂时不可用" })).toBeVisible();
  await expect(page.getByRole("button", { name: "搜索", exact: true })).toBeEnabled();
  await page.unroute("**/api/search?**");
  await page.getByLabel("搜索词", { exact: true }).fill("E2E Company");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await expect(page.getByRole("link", { name: "E2E Company", exact: true })).toBeVisible();
});

test("lost export response retries the persisted export after reload", async ({ page }) => {
  const db = new PrismaClient();
  try {
    await login(page);
    await page.goto("/digests/e2e-digest");
    await page.getByRole("combobox", { name: "格式", exact: true }).selectOption("markdown");
    const keys: string[] = [];
    await page.route("**/api/reports/e2e-digest/export", async route => {
      keys.push(route.request().headers()["idempotency-key"]);
      const response = await route.fetch();
      if (keys.length === 1) await route.abort(); else await route.fulfill({ response });
    });
    await page.getByRole("button", { name: "下载", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("导出失败");
    await page.reload();
    await page.getByRole("combobox", { name: "格式", exact: true }).selectOption("markdown");
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载", exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/\.md$/);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(await db.reportExport.count({ where: { userId: "e2e-user-a", digestId: "e2e-digest" } })).toBe(1);
  } finally { await db.$disconnect(); }
});

test("lost collection response retries once across reload", async ({ page }) => {
  const db = new PrismaClient();
  try {
    await login(page);
    await page.goto("/research");
    const keys: string[] = [];
    await page.route("**/api/research/collections", async route => {
      if (route.request().method() !== "POST") return route.continue();
      keys.push(route.request().headers()["idempotency-key"]);
      const response = await route.fetch();
      if (keys.length === 1) await route.abort(); else await route.fulfill({ response });
    });
    await page.getByLabel("专题名称", { exact: true }).fill("可恢复专题");
    await page.getByRole("button", { name: "新建专题", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("创建结果尚未确认");
    await page.reload();
    await page.getByLabel("专题名称", { exact: true }).fill("可恢复专题");
    await page.getByRole("button", { name: "新建专题", exact: true }).click();
    await expect(page.getByRole("heading", { name: "可恢复专题", exact: true })).toHaveCount(1);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    expect(await db.researchCollection.count({ where: { userId: "e2e-user-a", title: "可恢复专题" } })).toBe(1);
  } finally { await db.$disconnect(); }
});

test("collection keys isolate owners and reject changed payloads under concurrency", async ({ page, browser }) => {
  await login(page);
  const headers = { "Idempotency-Key": "desktop-concurrent-collection" };
  const data = { title: "并发专题", description: "同一个创建请求" };
  const responses = await Promise.all(Array.from({ length: 6 }, () => page.request.post("/api/research/collections", { headers, data })));
  expect(responses.every(response => response.status() === 201)).toBe(true);
  const ids = await Promise.all(responses.map(async response => (await response.json()).collection.id));
  expect(new Set(ids).size).toBe(1);
  expect((await page.request.post("/api/research/collections", { headers, data: { ...data, title: "不同内容" } })).status()).toBe(409);
  expect((await page.request.post("/api/research/collections", { headers: { "Idempotency-Key": "!" }, data })).status()).toBe(400);
  const legacy = await page.request.post("/api/research/collections", { data });
  expect(legacy.status()).toBe(201);
  expect((await legacy.json()).collection.id).not.toBe(ids[0]);
  const otherContext = await browser.newContext();
  try {
    const other = await otherContext.newPage();
    await login(other, "e2e-b@example.com");
    const response = await other.request.post("/api/research/collections", { headers, data });
    expect(response.status()).toBe(201);
    expect((await response.json()).collection.id).not.toBe(ids[0]);
    expect((await other.request.patch(`/api/research/collections/${ids[0]}`, { data: { title: "越权" } })).status()).toBe(404);
  } finally { await otherContext.close(); }
});

test("collection loading and note submission recover without losing input", async ({ page }) => {
  await login(page);
  const created = await page.request.post("/api/research/collections", { data: { title: "恢复笔记" } });
  const id = (await created.json()).collection.id;
  await page.goto("/events/e2e-event-ai");
  await page.route("**/api/research/collections", route => route.abort());
  await page.getByRole("button", { name: "加入研究专题", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("专题加载失败");
  await page.unroute("**/api/research/collections");
  await page.getByRole("button", { name: "重试加载专题" }).click();
  await expect(page.getByLabel("研究专题", { exact: true })).toHaveValue(id);
  await expect(page.getByLabel("研究专题", { exact: true })).toBeEnabled();
  const note = page.getByPlaceholder("添加个人笔记（可选）");
  await note.fill("断网后保留的判断");
  await page.route(`**/api/research/collections/${id}/items`, route => route.abort());
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("添加失败");
  await expect(note).toHaveValue("断网后保留的判断");
  await page.unroute(`**/api/research/collections/${id}/items`);
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("已加入研究专题");
  await page.goto("/research");
  const editor = page.getByLabel("个人笔记", { exact: true });
  await expect(editor).toHaveValue("断网后保留的判断");
  await editor.fill("保存失败后保留修改");
  await page.route("**/api/research/items/*", route => route.abort());
  await page.getByRole("button", { name: "保存笔记" }).click();
  await expect(page.getByRole("status")).toContainText("保存失败");
  await expect(editor).toHaveValue("保存失败后保留修改");
  await page.unroute("**/api/research/items/*");
  await page.getByRole("button", { name: "保存笔记" }).click();
  await expect(page.getByRole("status")).toContainText("笔记已保存");
  await page.reload();
  await expect(editor).toHaveValue("保存失败后保留修改");
});

test("file download failure preserves the report page and reuses its export", async ({ page }) => {
  const db = new PrismaClient();
  try {
    await login(page);
    await page.goto("/digests/e2e-digest");
    await page.getByRole("combobox", { name: "格式", exact: true }).selectOption("json");
    await page.route("**/api/reports/e2e-digest/export/*", route => route.fulfill({ status: 503, body: "Unavailable" }));
    await page.getByRole("button", { name: "下载", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("文件下载失败");
    await expect(page).toHaveURL(/\/digests\/e2e-digest$/);
    await page.unroute("**/api/reports/e2e-digest/export/*");
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "下载", exact: true }).click();
    const download = await downloaded;
    expect(download.suggestedFilename()).toMatch(/^zhixian-weekly-\d{4}-\d{2}-\d{2}\.json$/);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    expect(JSON.parse(Buffer.concat(chunks).toString()).title).toBe("E2E 周报");
    expect(await db.reportExport.count({ where: { userId: "e2e-user-a", digestId: "e2e-digest" } })).toBe(1);
  } finally { await db.$disconnect(); }
});

test("review network recovery and concurrent submissions advance the schedule once", async ({ page }) => {
  const db = new PrismaClient();
  try {
    await login(page);
    const review = await db.learningReview.create({ data: { userId: "e2e-user-a", taskId: "e2e-task", concept: "恢复复习", prompt: "选择正确答案", options: ["正确", "错误"], correctAnswers: ["正确"], dueAt: new Date(0) } });
    await page.goto("/learning");
    const card = page.locator(".review-card", { hasText: "恢复复习" });
    await card.getByLabel("正确", { exact: true }).check();
    await page.route(`**/api/learning/reviews/${review.id}`, route => route.abort());
    await card.getByRole("button", { name: "提交复习" }).click();
    await expect(card.getByRole("status")).toContainText("提交结果尚未确认");
    await expect(card.getByLabel("正确", { exact: true })).toBeChecked();
    await expect(card.getByRole("button", { name: "提交复习" })).toBeEnabled();
    await page.unroute(`**/api/learning/reviews/${review.id}`);
    const responses = await Promise.all(Array.from({ length: 6 }, () => page.request.post(`/api/learning/reviews/${review.id}`, { data: { answers: ["正确"] } })));
    expect(responses.filter(response => response.ok())).toHaveLength(1);
    expect(responses.every(response => response.ok() || response.status() === 409)).toBe(true);
    expect((await db.learningReview.findUniqueOrThrow({ where: { id: review.id } })).repetition).toBe(1);
    expect(await db.syncChange.count({ where: { userId: "e2e-user-a", resource: "learning_review", resourceId: review.id } })).toBe(1);
    await page.reload();
    await expect(page.locator(".review-card", { hasText: "恢复复习" })).toHaveCount(0);
  } finally { await db.$disconnect(); }
});

test("desktop session connects feed, evidence, research report, export and learning", async ({ page }) => {
  await login(page);
  await page.goto("/");
  await page.getByRole("link", { name: "E2E AI 深度分析", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "证据对照", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "收藏", exact: true }).click();
  await expect(page.getByRole("button", { name: "已收藏", exact: true })).toBeVisible();
  await page.goto("/research");
  await page.getByLabel("专题名称", { exact: true }).fill("连续研究流程");
  await page.getByRole("button", { name: "新建专题", exact: true }).click();
  await expect(page.getByRole("heading", { name: "连续研究流程", exact: true })).toBeVisible();
  await page.goto("/saved");
  await page.getByRole("link", { name: "E2E AI 深度分析", exact: true }).click();
  await page.getByRole("button", { name: "加入研究专题", exact: true }).click();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByText("已加入研究专题", { exact: true })).toBeVisible();
  await page.goto("/search");
  await page.getByLabel("搜索词", { exact: true }).fill("E2E Company");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  await page.getByRole("link", { name: "E2E Company", exact: true }).click();
  await page.getByRole("button", { name: "加入研究专题", exact: true }).click();
  await page.getByRole("button", { name: "添加", exact: true }).click();
  await expect(page.getByText("已加入研究专题", { exact: true })).toBeVisible();
  await page.goto("/research");
  await page.getByRole("link", { name: "打开 AI 问答与研究代理", exact: true }).click();
  await page.getByLabel("研究问题", { exact: true }).fill("整理 E2E AI 事件与公司证据");
  await page.route("**/api/research/agent/tasks", route => route.abort());
  await page.getByRole("button", { name: "生成大纲与证据", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "创建结果尚未确认" })).toBeVisible();
  await expect(page.getByLabel("研究问题", { exact: true })).toHaveValue("整理 E2E AI 事件与公司证据");
  await page.unroute("**/api/research/agent/tasks");
  await page.getByRole("button", { name: "生成大纲与证据", exact: true }).click();
  await expect(page.getByRole("heading", { name: "研究大纲", exact: true })).toBeVisible();
  await page.route("**/api/research/agent/tasks/*/confirm", route => route.abort());
  await page.getByRole("button", { name: "确认并生成报告", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "操作结果尚未确认" })).toBeVisible();
  await page.unroute("**/api/research/agent/tasks/*/confirm");
  await page.getByRole("button", { name: "确认并生成报告", exact: true }).click();
  await expect(page.locator(".agent-report")).toBeVisible();
  await page.reload();
  await expect(page.locator(".agent-report")).toBeVisible();
  await page.goto("/digests");
  await page.getByRole("link", { name: "E2E 周报", exact: true }).click();
  await page.getByRole("combobox", { name: "格式", exact: true }).selectOption("markdown");
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载", exact: true }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.md$/);
  await page.goto("/learning");
  await page.getByLabel("实践产出", { exact: true }).fill("这是研究证据与报告导出后形成的实践产出，用于验证整个桌面学习流程的数据保存。");
  await page.getByLabel("E2E AI Event", { exact: true }).check();
  await page.getByLabel("验证推荐和交互", { exact: true }).check();
  await page.getByLabel("复盘", { exact: true }).fill("我会继续核对原始证据和冲突来源，并记录后续需要验证的研究问题。");
  await page.getByRole("button", { name: "提交并评分", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("质量得分");
  await page.reload();
  await expect(page.getByRole("button", { name: "再次提交", exact: true })).toBeVisible();
});
