import Image from 'next/image'

// Decorative only, so it is the first thing to go on short screens.
export function BrandHero() {
  return (
    <Image
      src="/brand/hero.svg"
      alt=""
      width={390}
      height={200}
      className="h-auto w-full max-w-xs [@media(max-height:600px)]:hidden"
      priority
    />
  )
}
