// Pure logic for a single-writer wallet registry (one actor instance per wallet). NOT wired into any function: see
// docs/multichain/DATA_INTEGRITY_ARCHITECTURE.md §6. Only what the Base44 actors documentation states is assumed:
// one live instance per room id, a room is single-threaded, `this.storage` persists across wakes. The documentation does NOT
// state that storage operations are transactional across awaits, nor how overlapping instances behave during deploys or
// failover, so the registry must be treated as a strong hint that narrows the race, backed by the fail-closed checks.
export type RegistryStorage = { get(key: string): Promise<any>; put(key: string, value: any): Promise<void> };
export type ClaimResult = { owner: string; created: boolean };

/** First claim wins; the same player re-claiming is idempotent; anyone else gets the existing owner and must fail closed. */
export async function claimWallet(storage: RegistryStorage, playerId: string): Promise<ClaimResult> {
  const existing: string | undefined = await storage.get('owner');
  if (existing) return { owner: existing, created: false };
  await storage.put('owner', playerId);
  // Read back: if the platform ever interleaved two claims, the stored value is the arbiter, not our local variable.
  const stored: string = (await storage.get('owner')) || playerId;
  return { owner: stored, created: stored === playerId };
}

/** Admin-only reset after a human has resolved a conflict. */
export async function releaseWallet(storage: RegistryStorage, expectedOwner: string): Promise<boolean> {
  if ((await storage.get('owner')) !== expectedOwner) return false;
  await storage.put('owner', '');
  return true;
}
