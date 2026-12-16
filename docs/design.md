# Cairn interface

[Product page](../portfolio-assets/landing-1440.png) · [Mobile product page](../portfolio-assets/landing-390.png) · [Market](../portfolio-assets/overview-1440.png) · [Mobile market](../portfolio-assets/overview-390.png)

## Public address lookup

The [Aave V3 check](aave.md) shows a [desktop](../portfolio-assets/aave-1440.png) or [mobile](../portfolio-assets/aave-390.png) address form with its provider and a read-only Base mainnet label. The static landing page describes the scope of the lookup. The test market links to it from the rates section and Portfolio. Results keep the exact checked address and block visible alongside the health factor.

## From a rate to a position

The landing page shows the current supply and borrowing APRs for USDC and the maximum loan-to-value ratios for WETH and WBTC. A visitor can compare the simple interest on the same amount over 30, 90 or 365 days. The estimate uses the current contract rate, assumes a constant balance and excludes compounding, losses and fees. The calculation uses integer micro-USDC. A missing rate never becomes zero.

The application has addressable routes at `/#/overview`, `/#/markets`, `/#/portfolio` and `/#/protocol`. The wordmark returns to the product page. The menu shows the network name. Open it or select the block number for the chain ID, price source and test token details. The local wallet prompt and FAQ explain that prices are simulated and tokens have no backing.

[Morpho's vault list](https://app.morpho.org/vaults) places liquidity and rate beside exposure. [Aave's risk explanation](https://aave.com/help/borrowing/liquidations) connects a numerical factor to its liquidation boundary. Cairn separates pool capacity from account health and keeps liquidity actions beside the aggregate market. A chart shows actual pool checkpoints with an accessible text summary and date range controls. Compare [OpenZeppelin's rounding discussion](https://docs.openzeppelin.com/contracts/5.x/erc4626) and [sequencer guidance](https://docs.chain.link/data-feeds/l2-sequencer-feeds).

## Visual system

The [16 × 16 mark](../public/mark.svg) stacks two angular stones under an orange cap. The same stepped forms appear in the 8 × 8 arrows, chart marker and utilization bar. The word “lending” and its orange full stop sit on a custom 48 × 12 grid. The underlying text stays selectable and appears in forced-colors mode. Newsreader sets headlines and rates. Jersey 10 supplies supporting pixel type, DM Sans carries controls and balances, and IBM Plex Mono sets addresses and timestamps.

The [landscape source](../tooling/alpine.mjs) draws the sun, snowfields, rock faces and river valley on a 480 × 120 grid. Greens deepen from distant ridges to the near treeline. A 16-entry palette includes transparency, so the sky inherits the page background. Three indexed PNGs carry the [mountains](../public/summit.png), the [480 × 65 foreground](../public/timberline.png) and a separate [480 × 48 stand of spruce](../public/grove.png) above the footer. See the [desktop](../portfolio-assets/footer-1440.png) and [phone](../portfolio-assets/footer-390.png) renderings. Run `node tooling/alpine.mjs` to regenerate the files.

The layout crops around the peak at column 320 and scales both axes by the same integer. On a phone the composition sits below the actions. On larger displays the open valley leaves room for the headline. Scrolling moves the mountains in whole pixels behind the near trees. Each [17 × 11 bird](../src/Alpine.tsx) cycles through six wing poses around a fixed body. Pause the landscape with its control or use reduced motion in the operating system. The app header settles after its short entrance.

## Interaction

- Choose total borrowed, total supplied or available liquidity on the chart. The latest figure stays visible during inspection. The change compares it with the first visible checkpoint, which may be more recent than the selected horizon. Pointer movement and keyboard range controls inspect checkpoint values in UTC.
- Compare supply and borrowing rates at hypothetical utilization levels in **Rate model**. The orange mark indicates the contract’s current kink. Resetting the slider restores the live utilization. This preview cannot send a transaction.
- Starting a transaction before connecting opens the wallet prompt and then resumes the intended action. Inputs stay editable after a rejected request. The order sheet shows exact approval limits, projected health or the minimum seizure where applicable. After a successful transaction, the receipt replaces the form.
- Tabs, inputs, disclosure buttons and dialogs have keyboard controls. Escape dismisses an idle dialog and restores focus. Failures provide a retry. The layout switches to stacked asset records below 861 px.

## Validation and capture

The [panorama checks](../tests/panorama.spec.ts) verify the three grids at 11 viewport widths from 320 to 2,560 CSS pixels at both 1× and 2× density. At 390 and 1,440 pixels, they sample a screenshot of the ridge and check the spacing of color changes in both directions. The [landing tests](../tests/landing.spec.ts) inspect all six wing poses, pause behavior, reduced motion and SVG scaling.

Playwright checks the calculator, network information, history controls, rate model, wallet events, rejected requests and signed transactions. It exercises four application sizes and audits selected axe WCAG A/AA rules on desktop and phone. A manual screen-reader audit remains outside this run.

Start a fresh local stack. The recorder and Playwright use `PLAYWRIGHT_BASE_URL` for [alternate local ports](local.md). In a separate terminal run the following. The capture test writes real PNGs, the figure generator uses the saved overview and original typefaces, and the recording makes local transactions. It needs FFmpeg with libx264. Restart the disposable stack to discard the changes.

```bash
npx playwright install chromium
CAPTURE=1 npx playwright test aave.spec.ts landing.spec.ts panorama.spec.ts product.spec.ts
node tooling/figures.mjs
node tooling/record.mjs
```

[Overview at 1440 × 900](../portfolio-assets/overview-1440.png) · [1920 × 1080](../portfolio-assets/overview-1920.png) · [1280 × 800](../portfolio-assets/overview-1280.png) · [390 × 844](../portfolio-assets/overview-390.png) · [Wallet workflow](../portfolio-assets/demo.mp4)
