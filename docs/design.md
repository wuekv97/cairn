# Cairn interface
[Morpho's vault list](https://app.morpho.org/vaults) places liquidity and rate beside exposure. [Aave's risk explanation](https://aave.com/help/borrowing/liquidations) connects a numerical factor to its liquidation boundary. Cairn separates pool capacity from account health and keeps liquidity actions beside the aggregate market. A chart shows actual pool checkpoints with an accessible text summary and date range controls. Compare [OpenZeppelin's rounding discussion](https://docs.openzeppelin.com/contracts/5.x/erc4626) and [sequencer guidance](https://docs.chain.link/data-feeds/l2-sequencer-feeds).
 
DM Sans at 13–16 px for data, 32–44 px for key values, Plex Mono for technical identifiers. Warm paper, green ink, spruce primary, mint for rates and amber for warnings. Stacked stones mark the pool. 4 px spacing scale, 12-column desktop with an 8/4 split, thin rules and restrained corners. No floating shadows outside native modal surfaces. Stack at tablet widths. Keep labels visible on phones and let long identifiers wrap. Selected tabs have a line or filled surface. Use keyboard-operable controls, labeled fields, visible focus, native dialog dismissal, explicit approval, pending and receipt states. Unavailable reads get an explanation and retry. Never render missing prices as zero.

## Interface contract

| Surface | Rule |
| --- | --- |
| Navigation | Paper header, dark underline and aria-current. Move to two rows at 860 px. Keep all four destinations visible at phone width. |
| Color | Use #f6f7f2 canvas, #fffffc sheets, #183f30 actions, #5e6d65 secondary text and #dbe0d9 rules. The utilization gauge uses #153e30 with #c6ee9e active segments and a labeled #ffce88 rate kink. |
| Layout | Cap content at 1160 px. Use 20 px between principal sections, 16 px sheet radii, 9 px controls and 40 px standard height. Compress vertical gaps on shorter desktops. Below 861 px, show inline labels for stacked asset records. |
| Data | Present the current total, range and UTC dates. Use pointer movement or the focused range input to inspect actual checkpoint values in place of a floating tooltip. Coalesce checkpoints within one minute and bound history to the recent block window. Include an explicit no-history state. |
| Transactions | Collect native decimal amounts, reject invalid precision, preview borrow health or liquidation minimum, and disable confirmation while pending. A rejected request stays in the dialog. Escape restores the opener outside an in-flight action. A changed wallet disconnects until reconnection. |
| Failures | Surface retry on RPC failure, separate price unavailability from a zero balance, and preserve access to debt reduction when risk reads fail. An empty portfolio prompts connection. |

## Validation and capture

Review moved the kink label onto the gauge, added chart extent and freshness labels, tightened the desktop layout to show both collateral rows and restored keyboard focus on Escape. Playwright checks four sizes, forces a transport error and audits selected axe WCAG A/AA rules on desktop and phone. This is automated coverage, without manual screen-reader certification.

Start the fresh default local stack. In a separate terminal run the following. The capture test writes real PNGs, the figure generator uses the saved overview and original typefaces, and the recording makes local transactions. It needs FFmpeg with libx264. Restart the disposable stack to discard the changes.

```bash
npx playwright install chromium
CAPTURE=1 npx playwright test product.spec.ts
node tooling/figures.mjs
node tooling/record.mjs
```

[Overview at 1440 × 900](../portfolio-assets/overview-1440.png) · [1920 × 1080](../portfolio-assets/overview-1920.png) · [1280 × 800](../portfolio-assets/overview-1280.png) · [390 × 844](../portfolio-assets/overview-390.png) · [Wallet workflow](../portfolio-assets/demo.mp4)
