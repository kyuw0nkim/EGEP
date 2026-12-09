import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "History Lab",
  description: "멀티 에이전트 기반 역사 탐구 수업",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
