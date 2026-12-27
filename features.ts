// Shared flags also used by the Node serverless runtime.
import { NUTRITION_ENABLED as nutritionEnabled, WEEKLY_PLANNER_ENABLED as weeklyPlannerEnabled } from './featureFlags.mjs';

// Temporarily disabled. Set to true in featureFlags.mjs to restore nutrition UI and calculations.
export const NUTRITION_ENABLED: boolean = nutritionEnabled;

// Approved weekly planner design remains available in code; hide it from the live site.
export const WEEKLY_PLANNER_ENABLED: boolean = weeklyPlannerEnabled;
