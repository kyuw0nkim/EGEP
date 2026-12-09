import type { Metadata, Viewport } from "next";
import { FeedbackProvider } from "@/components/Feedback";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "History Lab", template: "%s · History Lab" },
  description: "멀티 에이전트 기반 역사 탐구 수업",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
