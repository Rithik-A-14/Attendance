import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Attendance — Classroom QR & Geofence Check-In",
  description: "Rotating QR, GPS geofence, and live selfie attendance for classrooms.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
