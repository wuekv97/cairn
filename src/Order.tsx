import { useState } from "react";
import { encodeFunctionData, erc20Abi, formatUnits, isAddress, maxUint256, zeroAddress } from "viem";
import { poolAbi, tokenAbi } from "../scripts/abis";
import { Coin } from "./Alpine";
import { pct } from "./Chart";
import { type AssetSymbol, precision, type Snapshot, type Source } from "./market";
import { decimal, liveTestnet, units, useData, type useWallet } from "./network";
import { hosted } from "./readWallet";
import { snapshot } from "./snapshot";
import { GasBalance } from "./TestWallet";

// The pool quote at maxUint256 already incorporates the close factor and available collateral.
function preview(symbol: AssetSymbol, target: string, amount: bigint) {
  const [limit, maxSeize] = snapshot.limits[symbol];
  const { price, risk } = snapshot.sample[symbol];
  const paid = amount < limit ? amount : limit;
  const wad = 10n ** 18n;
  const units = (paid * 10n ** BigInt(precision[symbol]) * (wad + risk.bonus)) / (price * wad);
  const valid = target.toLowerCase() === snapshot.deployment.unhealthy.toLowerCase() && units > 0n;
  return {
    data: valid ? ([paid, units < maxSeize ? units : maxSeize] as const) : undefined,
    failure: !!amount && !valid,
  };
}
export type Action =
  "Supply" | "Withdraw" | "Deposit" | "Redeem" | "Borrow" | "Repay" | "Liquidate" | "Faucet";
export type Order = { action: Action; symbol?: AssetSymbol };
export function Ticket({
  live,
  order,
  state: m,
}: {
  live?: { source: Source; wallet: ReturnType<typeof useWallet>; refresh: () => void };
  order: Order;
  state: Snapshot;
}) {
  const { action, symbol = "WETH" } = order;
  const [value, setValue] = useState("");
  const [all, setAll] = useState(false);
  const borrower = hosted ? snapshot.deployment.unhealthy : live!.source.d.unhealthy;
  const [target, setTarget] = useState<string>(borrower === zeroAddress ? "" : borrower);
  const token =
    action === "Faucet"
      ? (order.symbol ?? "USDC")
      : action === "Deposit" || action === "Redeem"
        ? symbol
        : "USDC";
  const decimals = precision[token];

  const cap = {
    Supply: m.stable,
    Withdraw: m.supplied < m.market.cash ? m.supplied : m.market.cash,
    Deposit: m[symbol].wallet,
    Redeem: m[symbol].deposited,
    Borrow: m.account?.available ?? 0n,
    Repay: m.debt,
    Liquidate: m.stable,
    Faucet: 10000n * 10n ** BigInt(decimals),
  }[action];
  let amount = 0n;
  try {
    amount = units(value, decimals);
  } catch {
    /* incomplete input */
  }
  const dynamic = useData(
    async () =>
      !hosted && live && action === "Liquidate" && isAddress(target) && amount
        ? live.source.net.client.readContract({
            ...live.source.pool,
            functionName: "previewLiquidation",
            args: [target, live.source.tokens[symbol], amount],
          })
        : undefined,
    target + ":" + String(amount),
    hosted ? 0 : 12000,
  );
  const quote = hosted ? preview(symbol, target, amount) : dynamic;
  const after = {
    Supply: m.supplied + amount,
    Withdraw: m.supplied - amount,
    Deposit: m[symbol].deposited + amount,
    Redeem: m[symbol].deposited - amount,
    Borrow: m.debt + amount,
    Repay: m.debt - amount,
    Liquidate: undefined,
    Faucet: undefined,
  }[action];
  const approved = action === "Repay" && all ? amount + amount / 10000n + 1n : amount;
  const input = ["Deposit", "Supply", "Repay", "Liquidate"].includes(action);
  const invalid =
    (liveTestnet && m.native === 0n) ||
    amount <= 0n ||
    amount > cap ||
    (action === "Liquidate" && (!quote.data || !!quote.failure));
  async function submit() {
    if (hosted || !live) return;
    const { source: s, wallet: w } = live;
    const asset = s.tokens[token];
    const { client } = s.net;
    if (!w.address || invalid) return;
    const account = w.address;
    const args = all && action === "Withdraw" && cap === m.supplied ? maxUint256 : approved;
    await w.run(async () => {
      if (action === "Faucet")
        return w.send(
          asset,
          encodeFunctionData({ abi: tokenAbi, functionName: "mint", args: [account, amount] }),
          "test token mint",
        );
      if (input) {
        const allowance = await client.readContract({
          address: asset,
          abi: erc20Abi,
          functionName: "allowance",
          args: [account, s.d.pool],
        });
        if (allowance < approved)
          await w.send(
            asset,
            encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [s.d.pool, approved] }),
            "token approval",
          );
      }
      const data =
        action === "Deposit" || action === "Redeem"
          ? encodeFunctionData({
              abi: poolAbi,
              functionName: action === "Deposit" ? "deposit" : "redeem",
              args: [asset, amount],
            })
          : action === "Liquidate" && isAddress(target) && quote.data
            ? encodeFunctionData({
                abi: poolAbi,
                functionName: "liquidate",
                args: [target, s.tokens[symbol], amount, quote.data[1]],
              })
            : encodeFunctionData({
                abi: poolAbi,
                functionName:
                  action === "Borrow"
                    ? "borrow"
                    : action === "Supply"
                      ? "supply"
                      : action === "Withdraw"
                        ? "withdraw"
                        : "repay",
                args: [args],
              });
      return w.send(s.d.pool, data, action.toLowerCase());
    });
  }
  return (
    <>
      {liveTestnet && live && (
        <p className="sample-note">{live.source.net.chain.name} · Test assets only</p>
      )}
      {liveTestnet && live?.wallet.address && m.native === 0n && (
        <GasBalance
          key={live.wallet.address}
          address={live.wallet.address}
          balance={m.native}
          refresh={live.refresh}
        />
      )}
      {hosted && <p className="sample-note">Preview only · Amounts use the sample account.</p>}
      {action === "Liquidate" && (
        <label>
          Borrower address
          <input value={target} readOnly={hosted} onChange={(e) => setTarget(e.target.value)} />
        </label>
      )}
      <div className="row">
        <label htmlFor="size">
          {action === "Liquidate" ? "Maximum repayment" : "Amount"} · {token}
        </label>
        <button
          className="link"
          onClick={() => {
            setValue(formatUnits(action === "Borrow" ? (cap * 9999n) / 10000n : cap, decimals));
            setAll(true);
          }}
        >
          Max
        </button>
      </div>
      <div className="amount-field">
        <input
          id="size"
          inputMode="decimal"
          placeholder="0.00"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setAll(false);
          }}
        />
        <Coin symbol={token} />
        {token}
      </div>
      <p className="limit">
        {action === "Faucet"
          ? "Maximum per mint"
          : action === "Borrow"
            ? "Available to borrow"
            : action === "Repay"
              ? "Current debt"
              : action === "Redeem"
                ? "Deposited"
                : action === "Withdraw"
                  ? "Withdrawable"
                  : "Available"}{" "}
        · {formatUnits(cap, decimals)} {token}
      </p>
      {value && (!amount || amount > cap) && (
        <p role="alert">Enter a positive amount within the limit, up to {decimals} decimals.</p>
      )}
      {action === "Borrow" && m.account && (
        <>
          <dl>
            <div>
              <dt>Borrow APR</dt>
              <dd>{pct(m.market.borrowAPR)}</dd>
            </div>
            <div>
              <dt>Estimated health after borrowing</dt>
              <dd>
                {amount + m.debt
                  ? decimal((m.account.threshold * 10n ** 18n) / (amount + m.debt), 18)
                  : "∞"}
              </dd>
            </div>
          </dl>
          <p>Liquidation starts below 1.00. Max leaves 0.01% for rounding and interest.</p>
        </>
      )}
      {action === "Redeem" && m.debt > 0n && (
        <p>
          Max selects the entire deposit. The pool rejects withdrawals that leave insufficient collateral
          for the outstanding debt.
        </p>
      )}
      {action === "Supply" && (
        <>
          <dl>
            <div>
              <dt>Variable supply APR</dt>
              <dd>{pct(m.market.supplyAPR)}</dd>
            </div>
          </dl>
          <p>Withdrawals depend on available liquidity. Suppliers bear bad debt.</p>
        </>
      )}
      {!hosted && action === "Repay" && all && (
        <p>
          Pay off the debt. Approval includes a 0.01% interest buffer. Only the amount due transfers.
        </p>
      )}
      {action === "Liquidate" && (
        <p>
          {quote.data
            ? "Pay " +
              formatUnits(quote.data[0], 6) +
              " USDC for at least " +
              formatUnits(quote.data[1], precision[symbol]) +
              " " +
              symbol
            : quote.failure
              ? hosted
                ? "The sample borrower only has WBTC collateral. Choose Liquidate WBTC."
                : "No eligible quote. Check the borrower, collateral and price feeds."
              : "Choose an unhealthy borrower and enter an amount."}
        </p>
      )}
      {!hosted && input && (
        <small>
          Approve up to {formatUnits(approved, decimals)} {token} if needed. The pool transaction is
          simulated before submission.
        </small>
      )}
      {hosted ? (
        <>
          {!invalid && after !== undefined && (
            <dl>
              <div>
                <dt>
                  {action === "Borrow" || action === "Repay"
                    ? "Estimated debt"
                    : action === "Deposit" || action === "Redeem"
                      ? "Estimated collateral"
                      : "Estimated supply"}
                </dt>
                <dd>
                  {formatUnits(after, decimals)} {token}
                </dd>
              </div>
            </dl>
          )}
          <button className="primary full" disabled>
            Transactions disabled
          </button>
        </>
      ) : (
        live && (
          <button
            className="primary full"
            disabled={invalid || !!live.wallet.pending || !!live.wallet.notice}
            onClick={submit}
          >
            {live.wallet.pending || "Confirm " + action.toLowerCase()}
          </button>
        )
      )}
    </>
  );
}
