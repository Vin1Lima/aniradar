// App de Android (Capacitor): as mesmas telas do site, com o ajudante de torrent e o player nativos.
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.vin1lima.vistream',
  appName: 'ViStream',
  webDir: 'dist',
  server: {
    // a página fica em https://localhost: o ajudante nativo só aceita pedidos desta origem
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0d1821',
  },
  plugins: {
    // barras do sistema com ícones claros, sobre o fundo escuro do app
    SystemBars: { style: 'DARK' },
    // os pedidos da página saem pelo fetch normal; feeds RSS passam pelo ajudante nativo
    CapacitorHttp: { enabled: false },
  },
}

export default config
