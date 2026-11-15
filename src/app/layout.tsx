import type { Metadata } from "next";
import "./globals.css";
import { IdeaBackendProvider } from "@/components/idea-backend-provider";
export const metadata: Metadata = {
  title: "Proof — 좋은 아이디어의 다음 단계",
  description:
    "아이디어를 함께 검증하고, 가능성 있는 프로젝트의 시작에 참여하세요.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body><IdeaBackendProvider>{children}</IdeaBackendProvider></body>
    </html>
  );
}
