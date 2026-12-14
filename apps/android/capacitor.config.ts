import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.subhanmammadli.murakebe',
  appName: 'murakebe',
  webDir: '../web/dist',
  backgroundColor: '#0b0f14',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b0f14',
      overlaysWebView: false,
    },
  },
};

export default config;
