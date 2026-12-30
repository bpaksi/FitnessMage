import Link from 'next/link'
import { BrandHero } from '@/components/brand-hero'
import { BrandWordmark } from '@/components/brand-wordmark'
import { Button } from '@/components/ui/button'

export default function LandingPage() {
  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-background px-6 py-12">
      {/* Content */}
      <div className="relative z-10 flex w-full flex-col items-center text-center">
        <h1>
          <BrandWordmark width={320} className="h-auto max-w-full" />
        </h1>

        <div className="mt-8 flex w-full justify-center">
          <BrandHero />
        </div>

        <p className="mt-4 max-w-xs text-[15px] leading-relaxed tracking-wide text-muted-foreground">
          Track your food, water and macros
        </p>

        <div className="mt-12 flex flex-col gap-3 sm:flex-row sm:gap-4">
          <Button
            asChild
            size="lg"
            className="min-w-[160px] rounded-full bg-primary px-8 text-[13px] font-medium tracking-wide text-primary-foreground transition-all hover:bg-primary/90"
          >
            <Link href="/signup">Get Started</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="min-w-[160px] rounded-full border-border bg-transparent px-8 text-[13px] font-medium tracking-wide text-muted-foreground transition-all hover:border-input hover:bg-card hover:text-foreground"
          >
            <Link href="/login">Sign In</Link>
          </Button>
        </div>
      </div>

    </main>
  )
}
