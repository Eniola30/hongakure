import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.hongakure.reader',
  appName: 'Hongakure',
  webDir: 'dist',
  plugins: {
    CapacitorUpdater: {
      // Free self-hosted manual mode via private GitHub Releases (no Capgo Cloud)
      autoUpdate: false,
      statsUrl: '',
      resetWhenUpdate: true,
    },
    SocialLogin: {
      providers: {
        google: true,
        facebook: false,
        apple: false,
        twitter: false,
      },
    },
  },
}

export default config
