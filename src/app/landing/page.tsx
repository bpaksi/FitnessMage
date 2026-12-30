import Link from 'next/link'
import { BrandHero } from '@/components/brand-hero'
import { BrandWordmark } from '@/components/brand-wordmark'
import { Button } from '@/components/ui/button'

export default function LandingPage() {
  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-[#0b1424] px-6 py-12">
      {/* Content */}
      <div className="relative z-10 flex w-full flex-col items-center text-center">
        <h1>
          <BrandWordmark width={320} className="h-auto max-w-full" />
        </h1>

        <div className="mt-8 flex w-full justify-center">
          <BrandHero />
        </div>

        <p className="mt-4 max-w-xs text-[15px] leading-relaxed tracking-wide text-[#a9b7cf]">
          Track your food, water and macros
        </p>

        <div className="mt-12 flex flex-col gap-3 sm:flex-row sm:gap-4">
          <Button
            asChild
            size="lg"
            className="min-w-[160px] rounded-full bg-[#f0c46c] px-8 text-[13px] font-medium tracking-wide text-[#0b1424] transition-all hover:bg-[#f5d28c]"
          >
            <Link href="/signup">Get Started</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="min-w-[160px] rounded-full border-[#2b3a5c] bg-transparent px-8 text-[13px] font-medium tracking-wide text-[#a9b7cf] transition-all hover:border-[#a9b7cf] hover:bg-[#131f37] hover:text-[#f4ecd9]"
          >
            <Link href="/login">Sign In</Link>
          </Button>
        </div>
      </div>

    </main>
  )
}
