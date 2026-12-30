import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background px-4">
      <span className="mb-4 text-6xl font-light text-muted-foreground">404</span>
      <h2 className="mb-2 text-lg font-medium text-foreground">Page not found</h2>
      <p className="mb-6 text-center text-sm text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist.
      </p>
      <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/90">
        <Link href="/">Go Home</Link>
      </Button>
    </div>
  )
}
