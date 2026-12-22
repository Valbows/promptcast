import "@devin/ds-kit/styles.css";
import "@fontsource-variable/inter";
import "./style.css";
export const metadata = {
  title: "Promptcast · System Prompt",
  description: "Plan and present System Prompt episodes.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  // DS Kit applies the browser theme to both root elements before hydration.
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
