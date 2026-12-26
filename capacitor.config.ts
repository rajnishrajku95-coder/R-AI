import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rajnish.rai',
  appName: 'NEXAI',
  webDir: 'dist',
  server: {
    url: 'https://r-ai-7pnx.onrender.com',
    cleartext: true
  }
};

export default config;