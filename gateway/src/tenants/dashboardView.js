/**
 * The dashboard layout a business prefers, stored as businesses.dashboard_view so it follows the
 * login across devices. "simple" is plain wording for non-technical owners; "detailed" shows the
 * technical settings. It changes nothing about retrieval or answers. A record without the field is
 * treated as "detailed" by the dashboard. Callers: routes/auth.js (signup), routes/tenants.js (PUT).
 */
const DASHBOARD_VIEWS = ["simple", "detailed"];

const DASHBOARD_VIEW_ERROR = 'dashboard_view must be "simple" or "detailed".';

function isDashboardView(value) {
    return DASHBOARD_VIEWS.includes(value);
}

module.exports = { DASHBOARD_VIEWS, DASHBOARD_VIEW_ERROR, isDashboardView };
