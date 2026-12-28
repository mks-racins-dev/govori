// The app only schedules local notifications, which need no push capability. expo-notifications adds the
// aps-environment entitlement anyway, and the App Store provisioning profile has no Push Notifications, so the
// build fails to sign. This removes the entitlement; it must come before expo-notifications in app.json,
// because config mods run in reverse order of the plugins list.
const { withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withoutPush(config) {
  return withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    return c;
  });
};
