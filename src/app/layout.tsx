import type { Metadata } from 'next';
import './globals.css';
import { VoiceEngineProvider } from '@/context/VoiceEngineContext';
import { AuthProvider } from '@/context/AuthContext';

export const metadata: Metadata = {
  title: 'InterviewLoop | Evidence-Grounded AI Mock Interviews',
  description: 'Practice realistic voice interviews and get feedback backed by verbatim transcript evidence.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-[#4b4b4b] antialiased flex flex-col selection:bg-[#d7ffb8] selection:text-[#042c60]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-[12px] focus:bg-[#58cc02] focus:px-4 focus:py-2 focus:font-bold focus:text-white"
        >
          Skip to main content
        </a>
        <AuthProvider>
          <VoiceEngineProvider>
            {children}
          </VoiceEngineProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
