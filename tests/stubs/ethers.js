// Stand-in for ethers in the offline preview backend bundle only (scripts/build-preview-backend.mjs). The unit tests use
// the real ethers 6.13.4 (the version the Base44 functions import). EVM sign-in is not available in the preview build.
export const ethers = {
  verifyMessage: () => { throw new Error('EVM verification is not available in the preview build'); },
  getAddress: () => { throw new Error('EVM addresses are not available in the preview build'); },
};
