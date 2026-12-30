import { BrandWordmark } from '@/components/brand-wordmark'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center bg-background px-4 py-12">
      {/* Logo */}
      <div className="mb-8">
        <BrandWordmark width={240} />
      </div>

      <div className="w-full max-w-sm">{children}</div>
    </div>
  )
}
