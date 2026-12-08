// Stand-in for src/preview/install.js in every build that is NOT the private demo build.
// vite.config.js aliases the real installer to this file, so the simulated backend, its generated
// bundle, its fixtures and its mock identities are never resolved, built or shipped in production.
// If this ever runs, a production build was started with VITE_PREVIEW_DEMO=true semantics but without
// the demo plugin: fail loudly instead of silently serving fake data.
export async function installDemoBackend() {
  throw new Error('Demo backend is not included in this build. Refusing to continue with simulated data.');
}
