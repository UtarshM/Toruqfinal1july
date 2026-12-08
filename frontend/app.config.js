const appJson = require('./app.json');

module.exports = ({ config }) => {
  const isStaging = process.env.APP_VARIANT === 'staging';
  const base = appJson.expo;

  return {
    ...config,
    ...base,
    name: isStaging ? 'Torque Test' : base.name,
    scheme: isStaging ? 'torque-test' : base.scheme,
    ios: {
      ...base.ios,
      bundleIdentifier: isStaging ? 'com.torqueautoadvisor.staging' : base.ios.bundleIdentifier,
    },
    android: {
      ...base.android,
      package: isStaging ? 'com.torqueautoadvisor.staging' : base.android.package,
    },
    extra: {
      ...base.extra,
      isStaging,
      apiUrl: isStaging
        ? process.env.EXPO_PUBLIC_API_URL || 'https://torque-staging.vercel.app'
        : 'https://admin-panel-delta-steel.vercel.app',
      supabaseUrl: isStaging
        ? process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://pcopqancvickxrbzgttz.supabase.co'
        : 'https://ugwklaxdyibldmgdadyc.supabase.co',
      supabaseAnonKey: isStaging
        ? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable__7pcfvx7lDo_Avoje-K8fA_RjPw3MqA'
        : 'sb_publishable_QBy9auAMk-DbrD-K8ygYyA_Jv6_-3B3',
    },
  };
};
