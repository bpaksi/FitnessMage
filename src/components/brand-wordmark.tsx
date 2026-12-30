import Image from 'next/image'

export function BrandWordmark({ width, className }: { width: number; className?: string }) {
  // Height follows the 455x72 viewBox of wordmark.svg.
  return (
    <Image
      src="/brand/wordmark.svg"
      alt="Fitness Mage"
      width={width}
      height={Math.round((width * 72) / 455)}
      className={className}
      priority
    />
  )
}
