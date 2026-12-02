import { HomeGlanceSkeleton } from '@/components/home/home-glance-section'

export default function HomeLoading() {
  return (
    <div>
      <h1 className="sr-only">Kezdőlap</h1>
      <div className="mb-5 h-10 animate-pulse rounded-md bg-subtle" />
      <HomeGlanceSkeleton />
    </div>
  )
}
