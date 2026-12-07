// Test stand-in for ethers: EVM verification is not exercised by the unit tests that import walletSignature.ts.
export const ethers = { verifyMessage: () => { throw new Error('ethers is stubbed in unit tests'); } };
