import { expect, test } from "@playwright/test";

test("The alpine scene preserves its native grid on standard and high-density screens", async ({
  browser,
  baseURL,
}) => {
  for (const deviceScaleFactor of [1, 2]) {
    const page = await browser.newPage({ baseURL, deviceScaleFactor, reducedMotion: "reduce" });
    try {
      await page.goto("/");
      await expect(page.locator(".figures dd").first()).toContainText("%");
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 390, 680, 786, 860, 1024, 1241, 1280, 1440, 1920, 2560]) {
        await page.setViewportSize({ width, height: 900 });
        const layers = await page.evaluate(async () =>
          Promise.all(
            [".summit", ".timberline", ".grove"].map(async (selector) => {
              const layer = document.querySelector(selector)!;
              const style = getComputedStyle(layer);
              const image = new Image();
              image.src = style.backgroundImage.split('"')[1];
              await image.decode();
              const tile = Number.parseFloat(style.getPropertyValue("--tile"));
              const box = layer.getBoundingClientRect();
              const renderWidth =
                selector === ".grove" ? Number.parseInt(style.backgroundSize, 10) : box.width;
              return {
                tile,
                renderer: style.imageRendering,
                aspect: [renderWidth / image.width, box.height / image.height],
                size: [image.width, image.height],
                x: box.x,
                y: box.y,
              };
            }),
          ),
        );
        expect(layers.map((l) => l.size)).toEqual([
          [480, 120],
          [480, 65],
          [480, 48],
        ]);
        for (const layer of layers) {
          expect(layer.renderer).toBe("pixelated");
          expect(layer.tile).toBeGreaterThanOrEqual(1);
          expect(layer.aspect).toEqual([Math.round(layer.tile), Math.round(layer.tile)]);
        }
        const { x, y, tile } = layers[0];
        expect(layers[1].x).toEqual(x);
        expect(layers[1].tile).toEqual(tile);
        expect(layers[1].y - y).toEqual(55 * tile);
        if (width !== 390 && width !== 1440) continue;

        // Sample an opaque patch of the actual rendered ridge. Every color transition
        // must land on the source grid, even when the browser doubles the density.
        const patch = await page.screenshot({
          clip: { x: x + 309 * tile, y: Math.round(y) + 20 * tile, width: 18 * tile, height: 27 * tile },
        });
        const count = await page.evaluate(
          async ({ png, step }) => {
            const img = new Image();
            img.src = "data:image/png;base64," + png;
            await img.decode();
            const canvas = document.createElement("canvas");
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(img, 0, 0);
            const pixels = new Uint32Array(ctx.getImageData(0, 0, img.width, img.height).data.buffer);
            // The crop starts at a CSS pixel. A fractional text line may place
            // the first complete source row one physical pixel into the crop.
            const rows = new Set<number>();
            const columns = new Set<number>();
            for (let i = 0; i < pixels.length; i++) {
              const x = i % img.width;
              const y = Math.floor(i / img.width);
              if (x && pixels[i] !== pixels[i - 1]) columns.add(x % step);
              if (y && pixels[i] !== pixels[i - img.width]) rows.add(y % step);
            }
            return { colors: new Set(pixels).size, columns: columns.size, rows: rows.size };
          },
          { png: patch.toString("base64"), step: tile * deviceScaleFactor },
        );
        expect(count.rows).toEqual(1);
        expect(count.columns).toEqual(1);
        expect(count.colors).toBeGreaterThanOrEqual(6);
        expect(count.colors).toBeLessThanOrEqual(15);
        if (process.env.CAPTURE === "1" && deviceScaleFactor === 1) {
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
          await page.screenshot({
            path: "portfolio-assets/footer-" + width + ".png",
            clip: { x: 0, y: 540, width, height: 360 },
          });
          await page.evaluate(() => window.scrollTo(0, 0));
        }
      }
    } finally {
      await page.close();
    }
  }
});
