import { useEffect, useState } from "react";
import type { EIP1193Provider } from "viem";
export function useProviders() {
  const [choices, setChoices] = useState<
    ({ provider: EIP1193Provider; name: string } & { id: number })[]
  >([]);
  useEffect(() => {
    let nextID = 0;
    function add(provider: EIP1193Provider | undefined, name: string) {
      if (!provider || typeof provider.request !== "function") return;
      const id = ++nextID;
      setChoices((list) => [...list.filter((c) => c.provider !== provider), { provider, name, id }]);
    }
    function announce(event: Event) {
      const detail = (event as CustomEvent).detail;
      if (typeof detail?.info?.name === "string" && detail.info.name.trim())
        add(detail.provider, detail.info.name.trim().slice(0, 60));
    }
    window.addEventListener("eip6963:announceProvider", announce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const fallback = window.ethereum;
    if (fallback && typeof fallback.request === "function")
      setChoices((list) =>
        list.length ? list : [{ id: 0, name: "Browser wallet", provider: fallback }],
      );
    return () => window.removeEventListener("eip6963:announceProvider", announce);
  }, []);
  return choices;
}
