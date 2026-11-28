import { createResource, createSignal, For, Show, onMount } from "solid-js";
import { auth, json, type Row } from "./data";

export function Billing() {
  const [signed, setSigned] = createSignal(false),
    [expanded, setExpanded] = createSignal(false),
    [pkg, setPkg] = createSignal(""),
    [threshold, setThreshold] = createSignal(0),
    [enabled, setEnabled] = createSignal(false),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  onMount(() => {
    setSigned(!!auth());
    const q = new URLSearchParams(location.search);
    if (q.has("payments") || q.has("translation_payment")) setExpanded(true);
  });
  const [config] = createResource(() =>
    json("/payments/config").catch(() => null),
  );
  const [summary] = createResource(
    () => signed() && expanded() && config()?.enabled,
    async () => {
      try {
      const q = new URLSearchParams(location.search);
      if (q.get("translation_payment") === "success" && q.get("session_id")) {
        await json(
          "/payments/checkout-session/" +
            encodeURIComponent(q.get("session_id")!),
          "POST",
          {},
        );
        q.delete("translation_payment");
        q.delete("session_id");
        history.replaceState(
          history.state,
          "",
          location.pathname + (q.size ? "?" + q : "") + location.hash,
        );
      }
      const data = await json("/payments/summary");
      setPkg(
        data.profile.autoRechargePackageId ||
          data.config.autoRechargeDefaults.packageId ||
          data.config.packages[0]?.id,
      );
      setThreshold(
        data.profile.autoRechargeThreshold ??
          data.config.autoRechargeDefaults.thresholdPoints,
      );
      setEnabled(!!data.profile.autoRechargeEnabled);
      return data;
      } catch(error){setMessage((error as Error).message);return null;}
    },
  );
  async function run(action: "save" | "buy" | "portal") {
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      if (action === "save") {
        const result = await json("/payments/auto-recharge", "PUT", {
          enabled: enabled(),
          thresholdPoints: threshold(),
          packageId: pkg(),
        });
        setMessage(
          result.requiresCheckout
            ? "Buy points with auto-recharge enabled to save a payment method."
            : "Auto-recharge settings saved.",
        );
      } else {
        const result = await json(
          "/payments/" + (action === "buy" ? "checkout" : "portal"),
          "POST",
          {
            packageId: pkg(),
            autoRecharge: enabled(),
            autoRechargeThreshold: threshold(),
            returnPath: location.pathname,
          },
        );
        location.assign(result.url);
      }
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Show when={config()?.enabled}>
      <details
        open={expanded()}
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>Points &amp; billing</summary>
        <Show
          when={signed()}
          fallback={<a href="/account">Sign in to manage points</a>}
        >
          <Show when={summary()}>
            {(d) => (
              <fieldset disabled={busy()}>
                <p>Balance · {d().balance} points</p>
                <label>
                  Package{" "}
                  <select onChange={(e) => setPkg(e.currentTarget.value)}>
                    <For each={d().config.packages}>
                      {(item: Row) => (
                        <option selected={item.id === pkg()} value={item.id}>
                          {item.label} · {item.points} points ·{" "}
                          {new Intl.NumberFormat(undefined, {
                            style: "currency",
                            currency: d().config.currency,
                          }).format(item.amount / 100)}
                        </option>
                      )}
                    </For>
                  </select>
                </label>
                <button onClick={() => void run("buy")}>Buy</button>
                <label>
                  <input
                    type="checkbox"
                    checked={enabled()}
                    onChange={(e) => setEnabled(e.currentTarget.checked)}
                  />{" "}
                  Auto-recharge
                </label>
                <label>
                  Threshold{" "}
                  <input
                    type="number"
                    min="0"
                    value={threshold()}
                    onChange={(e) =>
                      setThreshold(Math.max(0, Number(e.currentTarget.value)))
                    }
                  />
                </label>
                <button onClick={() => void run("save")}>Save</button>
                <button onClick={() => void run("portal")}>
                  Manage billing
                </button>
                <For each={d().ledger}>
                  {(entry: Row) => (
                    <p>
                      {entry.description || entry.reason} · {entry.delta_points}
                    </p>
                  )}
                </For>
              </fieldset>
            )}
          </Show>
        </Show>
        <p role="status">{message()}</p>
      </details>
    </Show>
  );
}
