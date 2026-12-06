import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Duty Roster Management System',
  description: 'Rule-driven automated employee duty roster management system',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
