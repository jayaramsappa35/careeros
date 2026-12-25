export interface CapacitorAndroidConfig {
  appId: string;
  appName: string;
  webDir: string;
  bundledWebRuntime?: boolean;
  server: {
    androidScheme: string;
    cleartext: boolean;
  };
  plugins: {
    SplashScreen: {
      launchShowDuration: number;
      backgroundColor: string;
      showSpinner: boolean;
    };
    StatusBar: {
      style: string;
      backgroundColor: string;
    };
    PushNotifications: {
      presentationOptions: string[];
    };
  };
}

const config: CapacitorAndroidConfig = {
  appId: 'app.careeros.mobile',
  appName: 'CareerOS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#0B0D0C',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0B0D0C',
    },
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
