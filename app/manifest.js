import { APP_NAME, BACKGROUND_COLOR, THEME_COLOR } from '../lib/brand';

export default function manifest() {
  return {
    name: `${APP_NAME} — สะสมแต้ม`,
    short_name: 'สะสมแต้ม',
    description: `ระบบสะสมแต้ม ${APP_NAME} สำหรับพนักงานหน้าร้าน`,
    start_url: '/loyalty',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: BACKGROUND_COLOR,
    theme_color: THEME_COLOR,
    lang: 'th',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
