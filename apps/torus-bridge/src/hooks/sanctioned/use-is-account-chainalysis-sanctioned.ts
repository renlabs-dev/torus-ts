import { useEthereumAccount } from "@hyperlane-xyz/widgets";
import { useQuery } from "@tanstack/react-query";
import { isAddress } from "viem";
import { useMultiProvider } from "../use-multi-provider";

// Chainalysis stopped updating its public sanctions oracle contract
// (0x40C57923924B5c5c5455c48D93317139ADDaC8fb) in March 2026.
// Keyless CORS GET endpoint covering 10 official government sanctions lists
// (no Authorization header from browser origins).
// Docs: https://eaglevirtual.com/api#chainalysis-migration
const SANCTIONS_API_BASE = "https://eaglevirtual.com";
const REQUEST_TIMEOUT_MS = 5_000;

interface SanctionsCheckPayload {
  sanctions?: {
    complete?: unknown;
    status?: unknown;
  };
}

async function fetchSanctionsStatus(address: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${SANCTIONS_API_BASE}/v1/check/${encodeURIComponent(address)}?only=sanctions`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      },
    );
    if (!res.ok) {
      throw new Error(`Sanctions API returned HTTP ${res.status}`);
    }
    const payload = (await res.json()) as SanctionsCheckPayload;
    if (payload.sanctions?.complete !== true) {
      throw new Error("Sanctions API coverage was incomplete");
    }
    if (payload.sanctions.status === "SANCTIONED") return true;
    if (
      payload.sanctions.status === "NONE" ||
      payload.sanctions.status === "UNSANCTIONED"
    ) {
      return false;
    }
    throw new Error(
      `Unexpected sanctions API status: ${String(payload.sanctions.status)}`,
    );
  } finally {
    clearTimeout(timer);
  }
}

export function useIsAccountChainalysisSanctioned() {
  const multiProvider = useMultiProvider();
  const evmAddress =
    useEthereumAccount(multiProvider).addresses[0]?.address ?? "";
  const validAddress = isAddress(evmAddress);

  const sanctioned = useQuery<boolean>({
    queryKey: ["useIsAccountChainalysisSanctioned", evmAddress],
    queryFn: () => fetchSanctionsStatus(evmAddress),
    enabled: validAddress,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  return !!sanctioned.data;
}
