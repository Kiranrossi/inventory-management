import { BrandMark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-8 px-4 py-12">
      <BrandMark />
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
