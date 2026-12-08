import { Redirect } from 'expo-router'

import { useAuth } from '@/features/auth/auth-context'

/** Explicit kapu — elkerüli a (app) → sign-in bounce flash-t. */
export default function Index() {
  const { session, current, loading } = useAuth()

  if (loading) return null
  if (session && current) return <Redirect href="/(app)/(kezdolap)" />
  return <Redirect href="/sign-in" />
}
