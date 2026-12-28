import type { Metadata } from 'next';
import GlobalLoadingOverlay from '@/components/GlobalLoadingOverlay';
import './globals.css';

export const metadata: Metadata = {
  title: 'EstateScope — 不動産クローラー閲覧・投資評価コンソール',
  description:
    'realestate_crawler の Cloud SQL 物件データと機械学習・DCF投資評価を閲覧・分析する、許可Googleアカウント限定のNext.jsコンソール。',
  openGraph: {
    title: 'EstateScope — 不動産クローラー閲覧・投資評価コンソール',
    description:
      'realestate_crawler の Cloud SQL 物件データと機械学習・DCF投資評価を閲覧・分析する、許可Googleアカウント限定のNext.jsコンソール。',
    type: 'website',
  },
};

const DEV_HMR_GUARD_SCRIPT = `
(function(){
  try {
    if (typeof window === 'undefined' || typeof window.WebSocket !== 'function') return;
    var NativeWS = window.WebSocket;
    function PatchedWS(url, protocols) {
      var s = String(url || '');
      if (s.indexOf('/_next/hmr') !== -1 || s.indexOf('/_next/webpack-hmr') !== -1) {
        return {
          url: s,
          readyState: 1,
          CONNECTING: 0,
          OPEN: 1,
          CLOSING: 2,
          CLOSED: 3,
          binaryType: 'arraybuffer',
          bufferedAmount: 0,
          extensions: '',
          protocol: '',
          onopen: null,
          onerror: null,
          onclose: null,
          onmessage: null,
          send: function(){},
          close: function(){},
          addEventListener: function(){},
          removeEventListener: function(){},
          dispatchEvent: function(){ return false; }
        };
      }
      return protocols !== undefined ? new NativeWS(url, protocols) : new NativeWS(url);
    }
    PatchedWS.prototype = NativeWS.prototype;
    PatchedWS.CONNECTING = NativeWS.CONNECTING;
    PatchedWS.OPEN = NativeWS.OPEN;
    PatchedWS.CLOSING = NativeWS.CLOSING;
    PatchedWS.CLOSED = NativeWS.CLOSED;
    window.WebSocket = PatchedWS;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <head>
        {process.env.NODE_ENV !== 'production' && (
          <script dangerouslySetInnerHTML={{ __html: DEV_HMR_GUARD_SCRIPT }} />
        )}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&family=Noto+Sans+Mono:wght@400;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#f2f2f2] text-[#1a1a1a] antialiased">
        {children}
        <GlobalLoadingOverlay />
      </body>
    </html>
  );
}
