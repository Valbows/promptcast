import "@devin/ds-kit/styles.css";
import "@fontsource-variable/inter";
import "./style.css";
export const metadata = {
  title: "Promptcast · System Prompt",
  description: "Plan and present System Prompt episodes.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
