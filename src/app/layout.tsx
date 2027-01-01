import './globals.css';
import './pastel.css';
import './product-editor.css';
import './product-tools.css';
import './inventory.css';
import './resource-editor.css';
import './sales-workspaces.css';
import './accessibility.css';
import './figma-admin.css';
import './admin-detail-modals.css';
import type { Metadata } from 'next';
import {AuthProvider} from '@/components/AuthProvider';
import {ToastProvider} from '@/components/Toast';
import {ConfirmProvider} from '@/components/ConfirmProvider';
export const metadata: Metadata = {
  title: 'Carnix Admin',
  description: 'پنل مدیریت یکپارچه Carnix',
  icons: { icon: '/carnix-login-mark.png' },
  robots: { index: false, follow: false, noarchive: true },
};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="fa" dir="rtl"><body><ToastProvider><ConfirmProvider><AuthProvider>{children}</AuthProvider></ConfirmProvider></ToastProvider></body></html>}
// Test
