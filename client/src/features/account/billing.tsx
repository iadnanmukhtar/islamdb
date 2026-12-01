import { SignInButton } from "./sign-in-button";
import { createResource, createSignal, For, Show, onMount } from "solid-js";
import { json, type Row } from "../../shared/data";

export function Billing(p: { filtered?: boolean; config: Row; signed: boolean }) {
  const [expanded, setExpanded] = createSignal(false),
    [buyPackage, setBuyPackage] = createSignal(""),
    [pkg, setPkg] = createSignal(""),
    [threshold, setThreshold] = createSignal(0),
    [enabled, setEnabled] = createSignal(false),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  onMount(() => {
    const q = new URLSearchParams(location.search);
    if (q.has("payments") || q.has("translation_payment")) setExpanded(true);
  });
  const [summary] = createResource(
    () => p.signed && expanded() && p.config.enabled,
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
        setBuyPackage(data.config.packages[0]?.id || "");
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
      } catch (error) {
        setMessage((error as Error).message);
        return null;
      }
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
            packageId: buyPackage(),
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
    <Show when={p.config.enabled}>
      <details
        class="settings-row ux-disclosure"
        open={expanded() || p.filtered}
        onToggle={(e) => setExpanded(e.currentTarget.open)}
      >
        <summary>
          <strong>Payments</strong>
          <span>Points &amp; billing</span>
          <i class="bi bi-chevron-down" aria-hidden="true" />
        </summary>
        <Show
          when={p.signed}
          fallback={<SignInButton>Sign in to manage points</SignInButton>}
        >
          <Show when={summary()}>
            {(d) => (
              <fieldset
                class="settings-payment-fields settings-fields"
                disabled={busy()}
              >
                <div class="settings-payment-header">
                  <p>Balance · {d().balance} points</p>
                  <button class="ux-text-action" onClick={() => void run("portal")}>
                    Manage payments
                  </button>
                </div>
                <div class="settings-payment-purchase">
                  <label>
                    Buy points{" "}
                    <select
                      onChange={(e) => setBuyPackage(e.currentTarget.value)}
                    >
                      <For each={d().config.packages}>
                        {(item: Row) => (
                          <option
                            selected={item.id === buyPackage()}
                            value={item.id}
                          >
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
                  <button class="ux-secondary-action" onClick={() => void run("buy")}>Buy</button>
                </div>
                <label class="settings-payment-switch form-check form-switch">
                  <input
                    type="checkbox"
                    class="form-check-input"
                    checked={enabled()}
                    onChange={(e) => setEnabled(e.currentTarget.checked)}
                  />{" "}
                  Auto-recharge
                </label>
                <div class="settings-payment-recharge">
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
                  <label>
                    Recharge pack{" "}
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
                  <button class="ux-secondary-action" onClick={() => void run("save")}>Save</button>
                </div>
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
