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
        : 'https://qzxresquqptqxajuffsd.supabase.co',
      supabaseAnonKey: isStaging
        ? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable__7pcfvx7lDo_Avoje-K8fA_RjPw3MqA'
        : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF6eHJlc3F1cXB0cXhhanVmZnNkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkyMDc1MzEsImV4cCI6MjEwNDc4MzUzMX0.tRftNSoyB-kL1cB5kJgKTxfoNtLtFs0wFIg1L47KI9A',
    },
  };
};
