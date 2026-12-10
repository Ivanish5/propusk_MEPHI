import './globals.css';

export const metadata = {
  title: 'Электронный пропуск МИФИ',
  description: 'Информационная система учёта пропусков НИЯУ МИФИ',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
