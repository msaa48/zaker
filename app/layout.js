import './globals.css';

export const metadata = {
  title: 'ذاكر',
  description: 'منصة تساعد الطلاب على المذاكرة وتلخيص ملفات PDF',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
