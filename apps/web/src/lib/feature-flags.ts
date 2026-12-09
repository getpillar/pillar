/**
 * Runtime feature flags for optional or progressive-rollout capabilities in `@pillar/web`.
 */
export const featureFlags = {
  /**
   * Controls whether the Three.js WebGL BIM Viewer is exposed in navigation and routes.
   * Enabled by default; set `VITE_BIM_VIEWER_ENABLED=false` to disable in production builds.
   */
  get bimViewerEnabled(): boolean {
    const raw = import.meta.env.VITE_BIM_VIEWER_ENABLED;
    if (typeof raw !== "string") {
      return true;
    }
    return raw.trim().toLowerCase() !== "false";
  },
};
