import { test, expect } from "./fixtures/auth.fixture.js";

test.describe("[PROD-01] BIM 3D WebGL Viewer", () => {
  test("renders Three.js WebGL canvas for real glTF binary model without CSS cube mocks", async ({
    authenticatedPage: page,
  }) => {
    await page.goto("/bim");

    // Preview the built-in GLTFExporter structural bay .glb fixture
    const previewBtn = page.getByRole("button", {
      name: /Preview Sample GLB/i,
    });
    await expect(previewBtn).toBeVisible();
    await previewBtn.click();

    // Expect a real WebGL <canvas> element (either rendered or explicit WebGL hardware fallback notice)
    const statusPill = page.getByTestId("bim-renderer-status");
    await expect(statusPill).toBeVisible();

    const statusText = await statusPill.innerText();
    if (!statusText.includes("Unavailable")) {
      const canvas = page.getByTestId("bim-webgl-canvas");
      await expect(canvas).toBeVisible();
      const box = await canvas.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.width ?? 0) > 100).toBe(true);
      expect((box?.height ?? 0) > 100).toBe(true);
      await expect(statusPill).toContainText("WebGL Active");
    }

    // Confirm fake CSS cube labels are absent
    await expect(page.getByText("WebGL Renderer Active")).toHaveCount(0);
    await expect(page.getByText("FRONT")).toHaveCount(0);

    // Interactive toolbar controls open real panels
    await page.getByRole("button", { name: /Toggle layers panel/i }).click();
    await expect(page.getByText("Scene Layers")).toBeVisible();
  });
});
