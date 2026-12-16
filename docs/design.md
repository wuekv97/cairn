# Cairn interface

[Product page](../portfolio-assets/landing-1440.png) · [Mobile product page](../portfolio-assets/landing-390.png) · [Market](../portfolio-assets/overview-1440.png) · [Mobile market](../portfolio-assets/overview-390.png)

## From a rate to a position

The landing page shows the current supply and borrowing APRs for USDC and the maximum loan-to-value ratios for WETH and WBTC. A visitor can compare the simple interest on the same amount over 30, 90 or 365 days. The estimate uses the current contract rate, assumes a constant balance and excludes compounding, losses and fees. The calculation uses integer micro-USDC. A missing rate never becomes zero.

The application has addressable routes at `/#/overview`, `/#/markets`, `/#/portfolio` and `/#/protocol`. The wordmark returns to the product page. The menu shows the network name. Open it or select the block number for the chain ID, price source and test token details. The local wallet prompt and FAQ explain that prices are simulated and tokens have no backing.

[Morpho's vault list](https://app.morpho.org/vaults) places liquidity and rate beside exposure. [Aave's risk explanation](https://aave.com/help/borrowing/liquidations) connects a numerical factor to its liquidation boundary. Cairn separates pool capacity from account health and keeps liquidity actions beside the aggregate market. A chart shows actual pool checkpoints with an accessible text summary and date range controls. Compare [OpenZeppelin's rounding discussion](https://docs.openzeppelin.com/contracts/5.x/erc4626) and [sequencer guidance](https://docs.chain.link/data-feeds/l2-sequencer-feeds).

## Visual system

The mark stacks a pair of angular stones under an orange cap. The pixel grid repeats in the birds, pine silhouettes, chart marker and utilization bar. The [panorama](../public/summit.webp) is a decorative ImageGen illustration. A separate layer of procedural trees, clouds and birds moves independently of the market. Pause the landscape with its control or use reduced motion in the operating system. The app header settles after its short entrance. Responsive framing keeps the summit and the sun visible on small screens.

Newsreader sets headlines and rates. Jersey 10 sets the pixel lettering. DM Sans carries controls and account balances, with IBM Plex Mono for addresses and timestamps. The palette uses dark green ink on cream with an orange marker. A portfolio without an active loan shows an infinite health factor. Missing prices and unavailable account values are explicitly labeled.

## Interaction

- Choose total borrowed, total supplied or available liquidity on the chart. The latest figure stays visible during inspection. The change compares it with the first visible checkpoint, which may be more recent than the selected horizon. Pointer movement and keyboard range controls inspect checkpoint values in UTC.
- Compare supply and borrowing rates at hypothetical utilization levels in **Rate model**. The orange mark indicates the contract’s current kink. Resetting the slider restores the live utilization. This preview cannot send a transaction.
- Starting a transaction before connecting opens the wallet prompt and then resumes the intended action. Inputs stay editable after a rejected request. The order sheet shows exact approval limits, projected health or the minimum seizure where applicable. After a successful transaction, the receipt replaces the form.
- Tabs, inputs, disclosure buttons and dialogs have keyboard controls. Escape dismisses an idle dialog and restores focus. Failures provide a retry. The layout switches to stacked asset records below 861 px.

## Validation and capture

Playwright checks the calculator, network information, history controls, rate model, wallet events, rejected requests and signed transactions. It exercises four application sizes and audits selected axe WCAG A/AA rules on desktop and phone. A manual screen-reader audit remains outside this run.

Start the fresh default local stack. In a separate terminal run the following. The capture test writes real PNGs, the figure generator uses the saved overview and original typefaces, and the recording makes local transactions. It needs FFmpeg with libx264. Restart the disposable stack to discard the changes.

```bash
npx playwright install chromium
CAPTURE=1 npx playwright test landing.spec.ts product.spec.ts
node tooling/figures.mjs
node tooling/record.mjs
```

[Overview at 1440 × 900](../portfolio-assets/overview-1440.png) · [1920 × 1080](../portfolio-assets/overview-1920.png) · [1280 × 800](../portfolio-assets/overview-1280.png) · [390 × 844](../portfolio-assets/overview-390.png) · [Wallet workflow](../portfolio-assets/demo.mp4)
