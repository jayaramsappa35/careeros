import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.careeros.mobile',
  appName: 'CareerOS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: false,
      launchFadeOutDuration: 250,
      backgroundColor: '#0B0D0C',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B0D0C',
      overlaysWebView: false,
    },
    LocalNotifications: {
      iconColor: '#B9FF62',
    },
  },
};

export default config;
